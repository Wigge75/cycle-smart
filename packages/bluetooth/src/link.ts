// Verbindung zu einem Gerät, die sich nach einem Abbruch selbst wieder aufbaut. Unabhängig von der Art des Geräts.
import { Emitter } from './emitter.ts';
import type { Gatt, GattConnection, KnownDevice } from './gatt.ts';
import type { ConnectionState } from './types.ts';

/** So lange darf ein Versuch dauern. */
const ATTEMPT_MS = 15_000;
const FIRST_PAUSE_MS = 500;
const LONGEST_PAUSE_MS = 5_000;
/** Ein schlafendes Gerät ist nach dem Wecken nur kurz da, deshalb hier kaum Pausen. */
const PATIENT_PAUSE_MS = 1_000;
/** Kommen so lange keine Werte, obwohl vorher welche kamen, gilt die Verbindung als verloren. */
export const SILENCE_MS = 10_000;
/** Kommt der Sekundentakt so viel zu spät, hat das Gerät mit der App geschlafen. */
const ASLEEP_MS = 5_000;
/** Beim ersten Verbinden kann der KICKR noch von der vorigen Verbindung belegt sein. */
const OCCUPIED_TRIES = 3;

/** Bricht ein geduldiges Gerät so oft hintereinander so bald nach dem Verbinden ab, hört die App auf. Sonst liefe das endlos, etwa mit dem linken Klicker. */
const SHORT_MS = 5_000, SHORT_TRIES = 3;
export const UNSTEADY = 'trennt sich immer wieder sofort';
/** Die Verbindung steht, aber das Einrichten scheitert so oft hintereinander. */
export const NOT_READY = 'lässt sich nicht einrichten';
const TORN = 'Verbindung beim Aufbau abgerissen';

/** Eine andere App hält das Gerät. */
export class OccupiedError extends Error {}
/** Das Gerät passt nicht, weitere Versuche helfen nicht. */
export class UnusableError extends Error {}

export interface LinkOptions {
  /** Name im Protokoll und in Meldungen. */
  label: string;
  gatt: Gatt;
  setup: (connection: GattConnection) => Promise<void>;
  log: (text: string) => void;
  /** Das Gerät schläft zwischendurch: Der Funk wartet ohne Zeitgrenze, bis es sich meldet. Nur das Einrichten ist begrenzt. */
  patient?: boolean;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export class Link {
  state: ConnectionState = 'disconnected';
  problem: string | null = null;
  known: KnownDevice | null = null;
  /** Erwartete Abbrüche nicht ins Protokoll schreiben. */
  quiet = false;
  private readonly o: LinkOptions;
  private readonly changes = new Emitter<ConnectionState>();
  /** Zählt jeden Aufbau und jedes Trennen; ältere Abläufe erkennen daran, dass sie überholt sind. */
  private generation = 0;
  private wakeUp: (() => void) | null = null;
  private waiting: { done: () => void; fail: (e: Error) => void }[] = [];
  private lastData: number | null = null;
  private watchdog: ReturnType<typeof setInterval> | undefined;
  private lostAt: number | null = null;
  private connectedAt = 0;
  /** Der Funk stand im laufenden Versuch schon. */
  private opened = false;
  /** Kurze Verbindungen hintereinander, nur bei geduldigen Geräten. */
  private short = 0;

  constructor(options: LinkOptions) { this.o = options; }

  onState(listener: (state: ConnectionState) => void) { return this.changes.on(listener); }

  connect(): Promise<void> {
    if (!this.known) return Promise.reject(new Error(`${this.o.label}: noch kein Gerät ausgewählt`));
    if (this.state === 'connected') return Promise.resolve();
    const result = new Promise<void>((done, fail) => this.waiting.push({ done, fail }));
    if (this.state === 'connecting' || this.state === 'reconnecting') this.wakeUp?.();
    else { this.short = 0; this.set('connecting'); void this.run(++this.generation, true); }
    return result;
  }

  async disconnect() {
    if (this.state === 'disconnected') return;
    const wasLive = this.state === 'connected';
    this.stop();
    this.set('disconnected');
    this.o.log(`${this.o.label}: ${wasLive ? 'getrennt' : 'Verbinden abgebrochen'}`);
    this.settle(new Error('Verbinden abgebrochen'));
  }

  /** Meldet denselben Zustand noch einmal, wenn sich am Gerät etwas anderes geändert hat. */
  announce() { this.changes.emit(this.state); }

  /** Aufrufen, wenn Werte ankommen. */
  received() { this.lastData = Date.now(); }

  /** Die Verbindung taugt nicht mehr: trennen und neu aufbauen. */
  drop(reason: string) {
    if (this.state !== 'connected' || !this.known) return;
    this.o.gatt.cancel(this.known.id);
    this.lost(reason);
  }

  private stop() {
    this.generation++;
    clearInterval(this.watchdog);
    this.problem = null; this.lostAt = null;
    this.wakeUp?.();
    if (this.known) this.o.gatt.cancel(this.known.id);
  }

  private lost(reason: string) {
    clearInterval(this.watchdog);
    this.lostAt = Date.now();
    if (this.lostAt - this.connectedAt >= SHORT_MS) this.short = 0;
    if (!this.quiet) this.o.log(`${this.o.label}: ${reason}`);
    if (this.unsteady()) return;
    this.set('reconnecting');
    void this.run(++this.generation, false);
  }

  /** Zählt eine kurze Verbindung. `true`: Es waren zu viele, die App versucht es nicht weiter. */
  private unsteady(why = UNSTEADY) {
    if (!this.o.patient || this.quiet || (this.state === 'connected' && Date.now() - this.connectedAt >= SHORT_MS) || ++this.short < SHORT_TRIES) return false;
    this.stop();
    this.problem = why;
    this.o.log(`${this.o.label}: ${why}, keine weiteren Versuche`);
    this.set('disconnected');
    this.settle(new Error(why));
    return true;
  }

  private async run(generation: number, first: boolean) {
    const current = () => generation === this.generation, id = this.known!.id;
    let pause = FIRST_PAUSE_MS, lastProblem = '';
    // Nach einem Abbruch kurz warten: Das Gerät muss erst wieder bereit sein
    if (!first) { await this.sleep(pause); if (!current()) return; }
    for (let attempt = 1; ; attempt++) {
      try {
        await this.attempt(id, generation);
        if (!current()) return;
        if (!this.quiet) this.o.log(`${this.o.label}: ${this.lostAt === null ? `verbunden mit „${this.known!.name}“` : `nach ${((Date.now() - this.lostAt) / 1000).toFixed(1).replace('.', ',')} s wieder verbunden`}`);
        this.lostAt = null; this.problem = null; this.lastData = null;
        this.connectedAt = Date.now();
        this.watch();
        this.set('connected');
        this.settle();
        return;
      } catch (e) {
        if (!current()) return;
        this.o.gatt.cancel(id);
        const text = message(e);
        if (text !== lastProblem) this.o.log(`${this.o.label}: Versuch ${attempt}, ${text}`);
        lastProblem = this.problem = text;
        const occupied = e instanceof OccupiedError;
        // Während einer Fahrt wird nie aufgegeben
        if (first && (e instanceof UnusableError || (occupied && attempt >= OCCUPIED_TRIES))) {
          this.generation++;
          this.set(occupied ? 'occupied' : 'disconnected');
          return this.settle(e as Error);
        }
        if (this.opened && this.unsteady(text === TORN ? UNSTEADY : NOT_READY)) return;
        this.changes.emit(this.state); // damit die Oberfläche den Grund zeigt
        await this.sleep(pause);
        if (!current()) return;
        pause = Math.min(this.o.patient ? PATIENT_PAUSE_MS : LONGEST_PAUSE_MS, pause * 2);
      }
    }
  }

  private async attempt(id: string, generation: number) {
    this.opened = false;
    let timer: ReturnType<typeof setTimeout> | undefined, open = true;
    const failed = new Promise<never>((_, fail) => {
      const limit = () => { timer = setTimeout(() => fail(new Error('antwortet nicht')), ATTEMPT_MS); };
      if (!this.o.patient) limit();
      const onLost = () => {
        if (generation !== this.generation) return;
        if (this.state === 'connected') { if (open) this.lost('Verbindung verloren'); }
        else fail(new Error(TORN));
        open = false;
      };
      void this.o.gatt.connect(id, onLost).then(async (c) => { if (generation !== this.generation || !open) return; this.opened = true; if (this.o.patient) limit(); await this.o.setup(c); ready(); }).catch(fail);
    });
    let ready!: () => void;
    const done = new Promise<void>((r) => { ready = r; });
    try { await Promise.race([done, failed]); } catch (e) { open = false; throw e; } finally { clearTimeout(timer); }
  }

  private watch() {
    clearInterval(this.watchdog);
    let last = Date.now();
    this.watchdog = setInterval(() => {
      // Stand die ganze Seite still, sagt die Pause nichts über das Gerät: iPad in einer anderen App, Mac im Ruhezustand
      const now = Date.now(), slept = now - last > ASLEEP_MS;
      last = now;
      if (slept && this.lastData !== null) this.lastData = now;
      if (this.lastData !== null && Date.now() - this.lastData > SILENCE_MS) this.drop(`${Math.round((Date.now() - this.lastData) / 1000)} s keine Werte, verbinde neu`);
    }, 1000);
  }
  /** Pause zwischen zwei Versuchen, `connect()` kürzt sie ab. */
  private sleep(ms: number) {
    return new Promise<void>((done) => {
      const end = () => { clearTimeout(timer); this.wakeUp = null; done(); }, timer = setTimeout(end, ms);
      this.wakeUp = end;
    });
  }
  private settle(error?: Error) { for (const w of this.waiting.splice(0)) if (error) w.fail(error); else w.done(); }
  private set(state: ConnectionState) { if (state === this.state) return; this.state = state; this.changes.emit(state); }
}
