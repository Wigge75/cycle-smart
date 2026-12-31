// Simulierter KICKR, Brustgurt und Klicker samt Fahrer. Rechnet nach Uhr in festen Schritten:
// `advanceTo` holt beliebig lange Lücken nach und läuft deshalb auch im Zeitraffer richtig.
import { Emitter } from './emitter.ts';
import type { BeltData, ConnectionState, HeartRateData, HeartRateMonitor, Remote, Trainer, TrainerData } from './types.ts';

const STEP_MS = 500;
const CONNECT_MS = 1500;

export interface SimulatorOptions {
  /** Aktuelle Uhrzeit in ganzen ms. */
  now: () => number;
  ftp?: number;
  maxHeartRate?: number;
}

class SimulatedDevice {
  readonly name: string;
  state: ConnectionState = 'disconnected';
  /** Eine andere App hält das Gerät: Verbinden schlägt fehl. */
  occupied = false;
  private readonly stateChanges = new Emitter<ConnectionState>();
  private readonly now: () => number;
  private readyAt = Infinity;
  private waiting: { done: () => void; fail: (e: Error) => void }[] = [];

  constructor(name: string, now: () => number) { this.name = name; this.now = now; }

  onState(listener: (state: ConnectionState) => void) { return this.stateChanges.on(listener); }
  connect() {
    if (this.state === 'connected') return Promise.resolve();
    this.readyAt = Math.min(this.readyAt, this.now() + CONNECT_MS);
    if (this.state !== 'reconnecting') this.set('connecting');
    return new Promise<void>((done, fail) => this.waiting.push({ done, fail }));
  }
  async disconnect() {
    this.readyAt = Infinity;
    this.set('disconnected');
    this.waiting.splice(0).forEach((w) => w.fail(new Error('Verbinden abgebrochen')));
  }
  /** Ungewollter Abbruch: nach `ms` klappt das Neuverbinden von selbst. */
  drop(ms: number) {
    if (this.state !== 'connected') return;
    this.readyAt = this.now() + ms;
    this.set('reconnecting');
  }
  step(at: number) {
    if (at < this.readyAt) return;
    this.readyAt = Infinity;
    this.set(this.occupied ? 'occupied' : 'connected');
    this.waiting.splice(0).forEach((w) => (this.occupied ? w.fail(new Error('Von einer anderen App belegt')) : w.done()));
  }
  protected set(state: ConnectionState) {
    if (state === this.state) return;
    this.state = state;
    this.stateChanges.emit(state);
  }
}

class SimulatedTrainer extends SimulatedDevice implements Trainer {
  target: number | null = null;
  readonly data = new Emitter<TrainerData>();
  onData(listener: (data: TrainerData) => void) { return this.data.on(listener); }
  async setTargetPower(watts: number) {
    if (this.state !== 'connected') throw new Error('Smart-Trainer ist nicht verbunden');
    this.target = watts;
  }
  async release() { this.target = null; }
  protected override set(state: ConnectionState) {
    if (state !== 'connected') this.target = null;
    super.set(state);
  }
}

class SimulatedHeartRateMonitor extends SimulatedDevice implements HeartRateMonitor {
  readonly data = new Emitter<HeartRateData>();
  readonly raw = new Emitter<BeltData>();
  onData(listener: (data: HeartRateData) => void) { return this.data.on(listener); }
  onRaw(listener: (data: BeltData) => void) { return this.raw.on(listener); }
}

class SimulatedRemote extends SimulatedDevice implements Remote {
  readonly presses = new Emitter<string>();
  readonly restarting = false;
  readonly battery = 80;
  onPress(listener: (key: string) => void) { return this.presses.on(listener); }
  keepAwake() {}
}

export class Simulator {
  readonly trainer: Trainer;
  readonly heartRate: HeartRateMonitor;
  readonly remote: Remote;
  /** Tritt der simulierte Fahrer? */
  pedalling = true;
  private readonly kickr: SimulatedTrainer;
  private readonly belt: SimulatedHeartRateMonitor;
  private readonly clicker: SimulatedRemote;
  private ftp: number;
  private maxHeartRate: number;
  private at: number;
  private power = 0;
  private cadence = 0;
  private bpm = 72;

  constructor({ now, ftp = 250, maxHeartRate = 185 }: SimulatorOptions) {
    this.at = now();
    this.ftp = ftp;
    this.maxHeartRate = maxHeartRate;
    this.trainer = this.kickr = new SimulatedTrainer('Smart-Trainer', now);
    this.heartRate = this.belt = new SimulatedHeartRateMonitor('Brustgurt', now);
    this.remote = this.clicker = new SimulatedRemote('Klicker', now);
  }

  /** Bricht die Verbindung zum KICKR ab. Sie kommt nach `reconnectAfterMs` von selbst zurück. */
  dropTrainer(reconnectAfterMs: number) { this.kickr.drop(reconnectAfterMs); }
  /** Der Klicker schläft ein, bis jemand eine Taste drückt. */
  sleepRemote() { this.clicker.drop(Infinity); }
  /** Drückt eine Taste am Klicker. Schläft er, wacht er auf und meldet sie nach dem Verbinden. */
  press(key: string) {
    if (this.clicker.state === 'connected') return this.clicker.presses.emit(key);
    if (this.clicker.state !== 'reconnecting') return;
    const stop = this.clicker.onState((state) => { stop(); if (state === 'connected') this.clicker.presses.emit(key); });
    void this.clicker.connect().catch(() => {});
  }
  /** Stellt nach, dass eine andere App den Trainer belegt. */
  get occupied() { return this.kickr.occupied; }
  set occupied(value: boolean) { this.kickr.occupied = value; }
  setRider(ftp: number, maxHeartRate: number) { this.ftp = ftp; this.maxHeartRate = maxHeartRate; }

  advanceTo(now: number) {
    for (; this.at + STEP_MS <= now;) { this.at += STEP_MS; this.step(this.at); }
  }

  private step(at: number) {
    const s = STEP_MS / 1000, t = at / 1000, towards = (value: number, goal: number, seconds: number) => value + (goal - value) * (1 - Math.exp(-s / seconds));
    this.kickr.step(at);
    this.belt.step(at);
    this.clicker.step(at);
    // Ohne Ziel tritt der Fahrer locker; mit Ziel folgt die Leistung verzögert wie im ERG-Modus
    this.cadence = towards(this.cadence, this.pedalling ? 90 : 0, this.pedalling ? 0.8 : 0.5);
    if (this.cadence < 15 && !this.pedalling) this.cadence = 0;
    const goal = this.pedalling ? this.kickr.target ?? this.ftp * 0.35 : 0;
    this.power = towards(this.power, goal, this.pedalling ? 1.8 : 0.5);
    const effort = Math.min(1.25, this.power / this.ftp);
    this.bpm = towards(this.bpm, this.maxHeartRate * (0.42 + 0.46 * effort), 45);

    if (this.kickr.state === 'connected') {
      const noise = 3 * Math.sin(t * 1.7) + 2.5 * Math.sin(t * 0.61) + 1.5 * Math.sin(t * 3.1);
      const turning = this.cadence > 0;
      this.kickr.data.emit({
        at,
        power: turning ? Math.max(0, Math.round(this.power + noise)) : 0,
        cadence: turning ? Math.round(this.cadence + 2 * Math.sin(t * 0.4) + 1.5 * Math.sin(t * 1.3)) : 0,
      });
    }
    if (this.belt.state === 'connected' && at % 1000 < STEP_MS) {
      const bpm = Math.round(this.bpm);
      this.belt.data.emit({ at, bpm });
      this.belt.raw.emit({ at, bpm, contact: true, rr: [Math.round(60_000 / this.bpm)] });
    }
  }
}
