// Echter Trainer, echter Pulsgurt und echter Klicker hinter der gemeinsamen Schnittstelle.
import { CLICK, GREETING, parseBattery, parseKeys, RESTART } from './click.ts';
import { Emitter } from './emitter.ts';
import { CHARACTERISTIC as C, COMMAND, CONTROL_LOST, parseBeltDetails, parseBikeData, parseHeartRate, parsePowerRange, parseReply, RESULT, RESULT_TEXT, SERVICE as S } from './ftms.ts';
import type { Gatt, GattConnection, KnownDevice } from './gatt.ts';
import { Link, OccupiedError, UnusableError } from './link.ts';
import type { BeltData, HeartRateData, HeartRateMonitor, Remote, Trainer, TrainerData } from './types.ts';

const REPLY_MS = 4000;

abstract class RealDevice {
  protected readonly link: Link;
  private readonly fallbackName: string;
  constructor(name: string, gatt: Gatt, log: (text: string) => void, patient = false) {
    this.fallbackName = name;
    this.link = new Link({ label: name, gatt, log, patient, setup: (c) => this.setup(c) });
  }
  get name() { return this.link.known?.name ?? this.fallbackName; }
  get state() { return this.link.state; }
  get problem() { return this.link.problem; }
  get known() { return this.link.known; }
  /** Legt das Gerät fest, mit dem `connect` verbindet. */
  async choose(device: KnownDevice | null) {
    if (device?.id !== this.link.known?.id) await this.disconnect();
    this.link.known = device;
  }
  onState(listener: Parameters<Link['onState']>[0]) { return this.link.onState(listener); }
  connect() { return this.link.connect(); }
  disconnect() { return this.link.disconnect(); }
  protected abstract setup(connection: GattConnection): Promise<void>;
}

class CommandError extends Error {
  readonly result: number;
  constructor(label: string, result: number) { super(`${label}: ${RESULT_TEXT[result] ?? `Ergebnis ${result}`}`); this.result = result; }
}
class NoReplyError extends Error {}

export class FtmsTrainer extends RealDevice implements Trainer {
  private readonly data = new Emitter<TrainerData>();
  private readonly log: (text: string) => void;
  private connection: GattConnection | null = null;
  private range: [number, number] | null = null;
  private reply: ((command: number, result: number) => void) | null = null;
  /** Gewünschtes Ziel und das, was der Trainer zuletzt bestätigt hat. `undefined`: unbekannt, neu senden. */
  private wanted: number | null = null;
  private applied: number | null | undefined;
  private control = false;
  private started = false;
  private working: Promise<void> | null = null;
  private silentCommands = 0;

  constructor(gatt: Gatt, log: (text: string) => void) {
    super('Smart-Trainer', gatt, log);
    this.log = log;
    this.link.onState((state) => {
      if (state !== 'connected') { this.connection = null; this.wanted = null; this.working = null; return; }
      // Die Fahrt setzt ihr Ziel in derselben Runde. Ohne Fahrt löst das hier einen Rest-Widerstand.
      queueMicrotask(() => { if (this.connection && this.applied === undefined) this.sync().catch(() => {}); });
    });
  }

  onData(listener: (data: TrainerData) => void) { return this.data.on(listener); }

  setTargetPower(watts: number) {
    const [min, max] = this.range ?? [0, 2000];
    this.wanted = Math.min(max, Math.max(min, Math.round(watts)));
    return this.sync();
  }
  release() { this.wanted = null; return this.sync(); }

  /** Löst erst den Widerstand, trennt dann. */
  override async disconnect() {
    if (this.state === 'connected') await Promise.race([this.release().catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
    await super.disconnect();
  }

  protected async setup(c: GattConnection) {
    this.connection = c; this.applied = undefined; this.wanted = null; this.working = null;
    this.control = this.started = false; this.silentCommands = 0;
    const onReply = (v: DataView) => { const r = parseReply(v); if (r) this.reply?.(r.command, r.result); };
    try { await c.subscribe(S.fitnessMachine, C.controlPoint, onReply); } catch (e) {
      if (/fehlt/.test(String(e))) throw new UnusableError('lässt sich nicht über FTMS steuern. Firmware in der App des Herstellers prüfen');
      throw e;
    }
    await c.subscribe(S.fitnessMachine, C.bikeData, (v) => {
      this.link.received();
      this.data.emit({ at: Date.now(), ...parseBikeData(v) });
    });
    // Status und Wattbereich sind Zugaben, ohne sie geht es auch
    await c.subscribe(S.fitnessMachine, C.status, (v) => this.onStatus(v)).catch(() => {});
    this.range = await c.read(S.fitnessMachine, C.powerRange).then(parsePowerRange).catch(() => null);
    if (this.range && this.range[1] <= this.range[0]) this.range = null;
    try { await this.requestControl(); } catch (e) {
      throw e instanceof CommandError ? new OccupiedError('gibt die Steuerung nicht frei, vermutlich hält ihn eine andere App') : e;
    }
    await c.onExit?.(S.fitnessMachine, C.controlPoint, [COMMAND.stop, COMMAND.reset].map((b) => Uint8Array.from(b)));
  }

  private onStatus(v: DataView) {
    if (v.getUint8(0) !== CONTROL_LOST) return;
    this.control = this.started = false;
    // Nach dem eigenen Zurücksetzen kommt diese Meldung auch. Dann gibt es kein Ziel und nichts zu tun.
    if (this.wanted === null || this.working) return;
    this.log('Smart-Trainer: Kontrolle verloren, wird neu angefordert');
    this.applied = undefined;
    this.sync().catch(() => {});
  }

  /** Bringt den Trainer auf das zuletzt gewünschte Ziel. Zwischenwerte, die schon überholt sind, entfallen. */
  private sync(): Promise<void> {
    if (!this.connection) return Promise.reject(new Error('Smart-Trainer ist nicht verbunden'));
    if (this.working) return this.working;
    if (this.applied === this.wanted) return Promise.resolve();
    return (this.working = this.work());
  }
  private async work() {
    const connection = this.connection;
    await null; // damit `working` gesetzt ist, bevor diese Funktion enden kann
    try {
      while (this.connection && this.connection === connection && this.applied !== this.wanted) {
        const goal = this.wanted;
        if (goal === null) await this.stopErg(); else await this.applyTarget(goal);
        this.applied = goal;
      }
      if (this.connection !== connection) throw new Error('Verbindung getrennt');
    } catch (e) {
      if (this.connection !== connection) throw e;
      this.applied = undefined;
      const why = e instanceof Error ? e.message : String(e);
      this.log(why.startsWith('Smart-Trainer') ? why : `Smart-Trainer: Befehl nicht angekommen (${why})`); // Fehler vom Funk nennen das Gerät nicht
      if (e instanceof CommandError && e.result === RESULT.notPermitted) this.control = this.started = false;
      if (e instanceof NoReplyError && ++this.silentCommands >= 2) this.link.drop('beantwortet keine Befehle, verbinde neu');
      throw e;
    } finally { if (this.connection === connection) this.working = null; }
  }
  private async applyTarget(watts: number) {
    if (!this.control) await this.requestControl();
    if (!this.started) { await this.command(COMMAND.start, 'Start'); this.started = true; }
    await this.command(COMMAND.targetPower(watts), `Ziel ${watts} W`);
  }
  /** Stopp und Zurücksetzen lösen den Widerstand, danach holen wir uns die Kontrolle zurück. */
  private async stopErg() {
    const optional = (e: unknown) => { if (!(e instanceof CommandError)) throw e; };
    if (!this.control) await this.requestControl();
    await this.command(COMMAND.stop, 'Stopp').catch(optional); // lehnt ab, wer gar nicht läuft
    await this.command(COMMAND.reset, 'Zurücksetzen').catch(optional);
    this.control = this.started = false;
    await this.requestControl();
  }
  private async requestControl() { await this.command(COMMAND.requestControl, 'Kontrolle anfordern'); this.control = true; }

  private async command(bytes: readonly number[], label: string) {
    const c = this.connection;
    if (!c) throw new Error('Verbindung getrennt');
    let timer: ReturnType<typeof setTimeout> | undefined;
    const answer = new Promise<void>((done, fail) => {
      timer = setTimeout(() => fail(new NoReplyError(`Smart-Trainer: keine Antwort auf „${label}“`)), REPLY_MS);
      this.reply = (command, result) => { if (command === bytes[0]) { if (result === RESULT.ok) done(); else fail(new CommandError(`Smart-Trainer, ${label}`, result)); } };
    });
    answer.catch(() => {}); // scheitert schon das Schreiben, wartet niemand mehr auf die Antwort
    try { await c.write(S.fitnessMachine, C.controlPoint, Uint8Array.from(bytes)); await answer; this.silentCommands = 0; }
    finally { clearTimeout(timer); }
  }
}

export class BleHeartRateMonitor extends RealDevice implements HeartRateMonitor {
  private readonly data = new Emitter<HeartRateData>();
  private readonly raw = new Emitter<BeltData>();
  constructor(gatt: Gatt, log: (text: string) => void) { super('Brustgurt', gatt, log); }
  onData(listener: (data: HeartRateData) => void) { return this.data.on(listener); }
  onRaw(listener: (data: BeltData) => void) { return this.raw.on(listener); }
  protected async setup(c: GattConnection) {
    try {
      await c.subscribe(S.heartRate, C.heartRate, (v) => {
        this.link.received();
        const at = Date.now(), bpm = parseHeartRate(v);
        if (bpm > 0) this.data.emit({ at, bpm });
        this.raw.emit({ at, bpm, ...parseBeltDetails(v) });
      });
    } catch (e) { throw /fehlt/.test(String(e)) ? new UnusableError('sendet keinen Puls über Bluetooth') : e; }
  }
}

/** So lange nach dem letzten Druck startet der Klicker neu, bevor er nach rund 60 s einschläft. */
const RESTART_AFTER_MS = 45_000;
/** Reagiert er so lange nicht auf den Befehl, wird nichts weiter erwartet. */
const RESTART_REPLY_MS = 5_000;
/** Ist er so lange nach dem Neustart nicht zurück, gilt er als eingeschlafen. */
const RESTART_BACK_MS = 20_000;

/** Zwift Click v2, der rechte. Er schläft rund eine Minute nach dem letzten Druck ein, regelmäßige Neustarts verhindern das. */
export class ZwiftClick extends RealDevice implements Remote {
  restarting = false;
  battery: number | null = null;
  private readonly presses = new Emitter<string>();
  private readonly log: (text: string) => void;
  private down = new Set<string>();
  private connection: GattConnection | null = null;
  private awake = false;
  private activeAt = 0;
  private droppedAt = 0;
  private gaps: number[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(gatt: Gatt, log: (text: string) => void) {
    super('Klicker', gatt, log, true);
    this.log = log;
    this.link.onState((state) => {
      if (state === 'connected') {
        if (this.restarting && this.droppedAt) { this.gaps.push((Date.now() - this.droppedAt) / 1000); this.endRestart(); this.plan(); }
        return;
      }
      this.connection = null;
      if (state === 'disconnected' || state === 'occupied') this.endRestart();
      else if (state === 'reconnecting' && this.restarting && !this.droppedAt) {
        this.droppedAt = Date.now();
        this.later(RESTART_BACK_MS, () => { this.log('Klicker: kam nach dem Neustart nicht zurück'); this.endRestart(); this.link.announce(); });
      } else if (!this.restarting) clearTimeout(this.timer);
    });
  }

  onPress(listener: (key: string) => void) { return this.presses.on(listener); }

  keepAwake(on: boolean) {
    if (on === this.awake) return;
    this.awake = on;
    if (!on && this.gaps.length) {
      const text = (s: number) => s.toFixed(1).replace('.', ',');
      this.log(`Klicker: ${this.gaps.length}-mal zum Wachhalten neu gestartet, im Mittel ${text(this.gaps.reduce((a, b) => a + b, 0) / this.gaps.length)} s weg, höchstens ${text(Math.max(...this.gaps))} s`);
      this.gaps = [];
    }
    this.plan();
  }

  protected async setup(c: GattConnection) {
    // Ohne `received()`: Der Klicker darf schweigen, das heißt nicht, dass die Verbindung fehlt
    this.down = new Set();
    try { await c.subscribe(CLICK.service, CLICK.keys, (v) => this.onMessage(v)); } catch (e) {
      throw /fehlt/.test(String(e)) ? new UnusableError('ist kein Zwift Click v2') : e;
    }
    await c.subscribe(CLICK.service, CLICK.reply, (v) => this.onMessage(v)).catch(() => {});
    await c.write(CLICK.service, CLICK.command, GREETING);
    this.connection = c;
    this.active();
  }

  /** Eine beim Verbinden noch gehaltene Taste zählt mit: So wirkt auch der Druck, der ihn weckt. */
  private onMessage(v: DataView) {
    const battery = parseBattery(v), keys = parseKeys(v);
    if (battery !== null && battery !== this.battery) { this.battery = battery; this.link.announce(); }
    if (!keys) return;
    const fresh = [...keys].filter((k) => !this.down.has(k));
    this.down = keys;
    this.active();
    for (const k of fresh) this.presses.emit(k);
  }

  private active() { this.activeAt = Date.now(); this.plan(); }
  private later(ms: number, f: () => void) { clearTimeout(this.timer); this.timer = setTimeout(f, ms); }
  /** Plant den nächsten Neustart, oder keinen. */
  private plan() {
    if (this.restarting) return; // die Rückkehr plant neu
    clearTimeout(this.timer);
    if (this.awake && this.connection) this.later(Math.max(0, this.activeAt + RESTART_AFTER_MS - Date.now()), () => this.restart());
  }
  private restart() {
    if (!this.connection) return;
    if (this.down.size) return this.active(); // nicht mitten im Halten
    this.restarting = this.link.quiet = true; this.droppedAt = 0;
    this.later(RESTART_REPLY_MS, () => { this.log('Klicker: reagiert nicht auf den Neustart'); this.endRestart(); });
    // Beim Neustart kann die Bestätigung ausbleiben, es zählt nur der Abbruch
    this.connection.write(CLICK.service, CLICK.command, RESTART).catch(() => {});
  }
  private endRestart() { clearTimeout(this.timer); this.restarting = this.link.quiet = false; this.droppedAt = 0; }
}
