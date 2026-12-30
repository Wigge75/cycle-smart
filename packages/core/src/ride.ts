// Ablauf einer Fahrt. Rechnet nur mit übergebenen Uhrzeiten (Millisekunden), nie mit eigenen Takten:
// Ein gebremster Tab oder ein Zeitraffer ändern das Ergebnis deshalb nicht.
import { BIKE_KG, kcalFromJoules, speedFromPower } from './metrics.ts';
import { describeSteps, powerAt, stepAt, workoutSeconds, type Step, type StepInfo, type Workout } from './workout.ts';

export interface Measurement {
  /** Uhrzeit der Messung in ms. */
  at: number;
  power?: number;
  cadence?: number;
  /** Tempo laut Trainer in m/s. */
  speed?: number;
}

/** Ein Datenpunkt je gefahrener Sekunde; Grundlage für Verlauf, Zusammenfassung und später die FIT-Datei. */
export interface RidePoint {
  /** Gefahrene Sekunden, ohne Pausen. */
  t: number;
  /** Uhrzeit in ms. */
  at: number;
  power: number | null;
  cadence: number | null;
  heartRate: number | null;
  target: number;
  /** Tempo in m/s, aus den Watt gerechnet. Daraus entstehen Anzeige und Kilometer. */
  powerSpeed: number;
  /** Vom KICKR gemeldetes Tempo in m/s, nur zum Vergleich aufgezeichnet. `null`, wenn er keines gemeldet hat. */
  trainerSpeed: number | null;
}

/**
 * Gründe, aus denen die Trainingszeit steht. Sie gelten unabhängig voneinander:
 * Wer pausiert und dabei die Verbindung verliert, ist nach dem Verbinden weiter pausiert.
 * `away`: Die Seite ist nicht zu sehen und bekommt am iPad keine Werte.
 */
export type Hold = 'ready' | 'user' | 'auto' | 'lost' | 'asking' | 'away' | 'done';

export interface RideOptions {
  /** `null` heißt freies Fahren. */
  workout: Workout | null;
  ftp: number;
  /** Sicherheitsgrenze aus dem Profil. */
  maxWatts: number;
  /** Zielwatt zu Beginn des freien Fahrens. */
  freeWatts?: number;
  /** Gewicht für das Tempo aus den Watt. */
  riderKg?: number;
  /**
   * So lange ohne neue Werte vom Trainer, bis die Fahrt von selbst pausiert. Schützt mit echten Geräten davor,
   * dass ein schlafender Mac Fahrzeit ohne Messwerte aufschreibt. Ohne Angabe aus, der Zeitraffer braucht große Sprünge.
   */
  silenceMs?: number;
}

/** Was neben den Datenpunkten nötig ist, um eine Fahrt fortzusetzen. */
export interface RideState {
  intensity: number;
  freeWatts: number;
  extended: boolean;
  steps: RideStep[];
}
export interface SavedRide { startedAt: number; points: RidePoint[]; state: RideState | null }

export interface RideStep extends Step {
  /** Intensität, mit der der Schritt gefahren wurde oder wird. */
  intensity: number;
}

export interface RideTotals {
  seconds: number;
  meters: number;
  /** Durchschnitt über die gefahrene Zeit, m/s. */
  speed: number;
  kcal: number;
  power: number | null;
  heartRate: number | null;
}

export const INTENSITY = { min: 0.5, max: 1.3 } as const;
export const MIN_WATTS = 50;
/** So lange ohne Tritt, bis die Fahrt von selbst pausiert. */
export const AUTO_PAUSE_MS = 3000;
/**
 * Ab hier gilt es als Treten, eines von beiden genügt. Der KICKR meldet auch im Stand kurz Trittfrequenz 1 bei 0 W.
 * Beim Anfahren hinkt seine Trittfrequenz den Watt hinterher, deshalb zählt sie nicht allein.
 */
const PEDALLING = { cadence: 20, watts: 20 } as const;
/** Nach Pause oder Abbruch steigt das Ziel in dieser Zeit vom halben auf den vollen Wert. */
export const EASE_SECONDS = 10;
/** Ältere Messwerte zählen nicht mehr als aktuell. */
const FRESH_MS = 3000;

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

export class Ride {
  readonly workout: Workout | null;
  readonly ftp: number;
  readonly maxWatts: number;
  steps: RideStep[];
  readonly info: StepInfo[];
  readonly points: RidePoint[] = [];
  intensity = 1;
  freeWatts: number;
  startedAt: number | null = null;
  /** Wird nach dem Training frei weitergefahren? */
  extended = false;
  /** Läuft das Ziel gerade sanft hoch, stehen hier Grund und Beginn (gefahrene Sekunden). */
  ease: { reason: 'pause' | 'lost'; from: number } | null = null;

  /** In ms, damit sich beim Aufaddieren keine Rundungsfehler sammeln. */
  private elapsedMs = 0;
  private now: number;
  private holds = new Map<Hold, number>();
  private readonly riderKg: number;
  private readonly silenceMs: number;
  /** Letzter Wert vom Trainer, während die Zeit läuft. */
  private lastData = 0;
  private recent: { at: number; power: number }[] = [];
  private bucket: number[] = [];
  private cadence: { at: number; value: number } | null = null;
  private trainerSpeed: { at: number; value: number } | null = null;
  private pulse: { at: number; value: number } | null = null;
  private idleSince: number | null = null;
  private afterLost = false;
  private joules = 0;
  private meters = 0;

  /** `now` und alle weiteren Uhrzeiten sind ganze Millisekunden. */
  constructor(options: RideOptions, now: number) {
    this.workout = options.workout;
    this.ftp = options.ftp;
    this.maxWatts = options.maxWatts;
    this.riderKg = options.riderKg ?? 75;
    this.silenceMs = options.silenceMs ?? Infinity;
    this.freeWatts = this.clampWatts(options.freeWatts ?? 150);
    this.steps = this.workout ? this.workout.steps.map((s) => ({ ...s, intensity: 1 })) : [this.freeStep()];
    this.info = this.workout ? describeSteps(this.workout.steps) : [];
    this.now = now;
    this.holds.set('ready', now);
  }

  /** Setzt eine gespeicherte Fahrt fort. Sie steht, bis wieder getreten wird, danach steigt das Ziel sanft. */
  static restore(options: RideOptions, saved: SavedRide, now: number) {
    const ride = new Ride(options, now), { state } = saved;
    if (state) {
      ride.intensity = clamp(state.intensity, INTENSITY.min, INTENSITY.max);
      ride.freeWatts = ride.clampWatts(state.freeWatts);
      ride.extended = state.extended;
      ride.steps = state.steps.map((s) => ({ ...s }));
    }
    for (const p of saved.points) ride.add(p);
    ride.elapsedMs = saved.points.length * 1000;
    ride.startedAt = saved.startedAt;
    if (ride.free) { const c = ride.current; c.step.seconds = Math.max(0, ride.elapsed - c.start); }
    ride.holds.clear();
    ride.holds.set(!ride.free && ride.elapsed >= ride.planned! ? 'done' : 'auto', now);
    return ride;
  }
  get state(): RideState { return { intensity: this.intensity, freeWatts: this.freeWatts, extended: this.extended, steps: this.steps }; }

  /** Gefahrene Sekunden mit Bruchteilen, ohne Pausen. */
  get elapsed() { return this.elapsedMs / 1000; }
  /** Geplante Dauer, `null` ohne Training. */
  get planned() { return this.workout ? workoutSeconds(this.workout) : null; }
  /** Zielwatt frei wählbar: ohne Training oder beim Weiterfahren danach. */
  get free() { return !this.workout || this.extended; }
  /** Das Training ist geschafft und wartet auf die Wahl zwischen Beenden und Weiterfahren. */
  get done() { return this.holds.has('done'); }
  get running() { return this.holds.size === 0; }
  has(hold: Hold) { return this.holds.has(hold); }
  /** Sekunden seit Beginn eines Haltegrunds. */
  heldFor(hold: Hold) { const at = this.holds.get(hold); return at === undefined ? 0 : Math.max(0, (this.now - at) / 1000); }

  /** Aktueller Schritt. Beim freien Fahren je Zielwert ein Schritt. */
  get current() {
    if (this.free) {
      const index = this.steps.length - 1;
      return { step: this.steps[index]!, index, start: this.steps.slice(0, -1).reduce((a, s) => a + s.seconds, 0) };
    }
    const c = stepAt(this.steps, this.elapsed);
    return { ...c, step: this.steps[c.index]! };
  }

  /** Volles Ziel in Watt, ohne sanften Anstieg. */
  get fullTarget() {
    return this.free ? this.freeWatts : this.wattsFor(powerAt(this.steps, this.elapsed));
  }
  /** Ziel in Watt, wie es der Trainer gerade bekommen soll. */
  get target() {
    const full = this.fullTarget;
    if (!this.ease) return full;
    return Math.round(full * (0.5 + 0.5 * clamp((this.elapsed - this.ease.from) / EASE_SECONDS, 0, 1)));
  }
  /** Watt für einen Anteil vom FTP, mit Intensität und Sicherheitsgrenze. */
  wattsFor(share: number) { return Math.min(this.maxWatts, Math.round(share * this.ftp * this.intensity)); }

  /** Watt im 3-Sekunden-Mittel. */
  get power() {
    const values = this.recent.filter((s) => s.at > this.now - FRESH_MS);
    return values.length ? Math.round(values.reduce((a, s) => a + s.power, 0) / values.length) : null;
  }
  /** Momentanes Tempo in m/s, aus dem 3-Sekunden-Mittel der Watt. Steht die Fahrt, ist es 0; ohne aktuelle Werte `null`. */
  get speed() {
    if (!this.running) return 0;
    const power = this.power;
    return power === null ? null : speedFromPower(power, this.riderKg + BIKE_KG);
  }
  get currentCadence() { return this.fresh(this.cadence); }
  get heartRate() { return this.fresh(this.pulse); }

  get totals(): RideTotals {
    const mean = (values: (number | null)[]) => {
      const known = values.filter((v) => v !== null);
      return known.length ? known.reduce((a, b) => a + b, 0) / known.length : null;
    };
    const seconds = this.points.length;
    return {
      seconds,
      meters: this.meters,
      speed: seconds ? this.meters / seconds : 0,
      kcal: kcalFromJoules(this.joules),
      power: mean(this.points.map((p) => p.power)),
      heartRate: mean(this.points.map((p) => p.heartRate)),
    };
  }

  /** Stellt die Fahrt auf eine Uhrzeit vor und schreibt für jede volle Sekunde einen Datenpunkt. */
  advance(now: number) {
    if (now <= this.now) return;
    const from = this.now;
    // Ohne Tritt endet die Trainingszeit genau nach der Frist, auch wenn der Aufruf später kommt
    const pauseAt = this.running ? Math.min(this.idleSince === null ? Infinity : this.idleSince + AUTO_PAUSE_MS, this.lastData + this.silenceMs) : Infinity;
    if (this.running) this.ride(from, Math.min(now, Math.max(from, pauseAt)));
    this.now = now;
    if (now >= pauseAt && this.running) this.holds.set('auto', pauseAt);
  }

  measure(m: Measurement) {
    this.advance(m.at);
    if (m.power !== undefined) {
      this.recent = this.recent.filter((s) => s.at > m.at - FRESH_MS);
      this.recent.push({ at: m.at, power: m.power });
      this.bucket.push(m.power);
    }
    if (m.speed !== undefined) this.trainerSpeed = { at: m.at, value: m.speed };
    if (m.cadence !== undefined) this.cadence = { at: m.at, value: m.cadence };
    const cadence = this.fresh(this.cadence);
    if (m.cadence === undefined && m.power === undefined) return;
    this.lastData = m.at;
    const power = m.power ?? 0, pedalling = cadence === null ? power > 5 : cadence >= PEDALLING.cadence || power >= PEDALLING.watts;
    if (!pedalling) { this.idleSince ??= m.at; return; }
    this.idleSince = null;
    if (this.holds.has('ready')) { this.startedAt = m.at; this.release('ready'); }
    if (this.holds.has('auto')) this.release('auto');
  }

  measureHeartRate(at: number, bpm: number) {
    this.advance(at);
    this.pulse = { at, value: bpm };
  }

  pause(now: number) { this.hold('user', now); }
  resume(now: number) { this.advance(now); this.release('user'); this.release('auto'); }
  /** Rückfrage „Fahrt beenden?“. Solange sie offen ist, steht die Zeit, auch wenn die Verbindung zurückkommt. */
  ask(now: number) { this.hold('asking', now); }
  cancelAsk(now: number) { this.advance(now); this.release('asking'); }
  /** Die Seite verschwindet, etwa beim Wechsel in eine andere App. */
  leave(now: number) { this.hold('away', now); }
  /** Zurück auf der Seite geht es weiter, sobald wieder getreten wird. */
  comeBack(now: number) {
    this.advance(now);
    if (this.holds.size === 1 && this.holds.has('away')) this.holds.set('auto', now);
    this.release('away');
  }
  connectionLost(now: number) {
    this.hold('lost', now);
    this.recent = []; this.bucket = []; this.cadence = null; this.trainerSpeed = null;
  }
  connectionBack(now: number) { this.advance(now); this.release('lost'); }

  /** Nach dem Training frei weiterfahren. Dieselbe Fahrt läuft weiter, das Ziel beginnt beim letzten Wert. */
  continueFree(now: number) {
    if (!this.done) return;
    this.advance(now);
    this.freeWatts = this.clampWatts(Math.round(this.fullTarget / 5) * 5);
    this.extended = true;
    this.steps.push(this.freeStep());
    this.release('done');
  }

  setIntensity(value: number) {
    this.intensity = clamp(Math.round(value * 100) / 100, INTENSITY.min, INTENSITY.max);
    if (!this.free) for (let i = this.current.index; i < this.steps.length; i++) this.steps[i]!.intensity = this.intensity;
  }

  setFreeWatts(watts: number) {
    if (!this.free) return;
    this.freeWatts = this.clampWatts(watts);
    const last = this.steps.at(-1)!;
    // Kurz hintereinander getippte Schritte ergeben im Verlauf nur einen Abschnitt
    if (last.seconds > 5) this.steps.push(this.freeStep());
    else Object.assign(last, this.freeStep(), { seconds: last.seconds });
  }

  private freeStep(): RideStep { const share = this.freeWatts / this.ftp; return { seconds: 0, from: share, to: share, intensity: 1 }; }
  private clampWatts(w: number) { return clamp(Math.round(w), Math.min(MIN_WATTS, this.maxWatts), this.maxWatts); }
  private fresh(v: { at: number; value: number } | null) { return v && v.at > this.now - FRESH_MS ? v.value : null; }

  private hold(hold: Hold, now: number) {
    this.advance(now);
    if (!this.holds.has(hold)) this.holds.set(hold, this.now);
  }
  private release(hold: Hold) {
    if (!this.holds.delete(hold)) return;
    if (hold === 'lost') this.afterLost = true;
    if (this.holds.size) return;
    this.idleSince = null;
    this.lastData = this.now;
    if (this.elapsed > 0) this.ease = { reason: this.afterLost ? 'lost' : 'pause', from: this.elapsed };
    this.afterLost = false;
  }
  private ride(from: number, to: number) {
    const total = (this.free ? Infinity : this.planned!) * 1000;
    const start = this.elapsedMs, end = Math.min(total, start + to - from);
    for (let t = this.points.length + 1; t * 1000 <= end; t++) {
      this.elapsedMs = t * 1000;
      this.record(t, from + this.elapsedMs - start);
    }
    this.elapsedMs = end;
    if (this.free) { const c = this.current; c.step.seconds = this.elapsed - c.start; }
    if (this.ease && this.elapsed >= this.ease.from + EASE_SECONDS + 4) this.ease = null;
    if (this.elapsedMs >= total) this.holds.set('done', from + end - start);
  }

  private record(t: number, at: number) {
    const freshAt = <T>(v: { at: number; value: T } | null) => (v && v.at > at - FRESH_MS ? v.value : null);
    const last = this.recent.at(-1);
    let power: number | null = last && last.at > at - FRESH_MS ? last.power : null;
    if (this.bucket.length) power = this.bucket.reduce((a, b) => a + b, 0) / this.bucket.length;
    this.bucket = [];
    this.add({ t, at, power, cadence: freshAt(this.cadence), heartRate: freshAt(this.pulse), target: this.target, powerSpeed: speedFromPower(power ?? 0, this.riderKg + BIKE_KG), trainerSpeed: freshAt(this.trainerSpeed) });
  }
  private add(point: RidePoint) {
    this.joules += point.power ?? 0;
    this.meters += point.powerSpeed;
    this.points.push(point);
  }
}
