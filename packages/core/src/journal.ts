// Speicherformat einer Fahrt: eine Zeile JSON je Ereignis, nur angehängt, nie umgeschrieben.
// Ein Absturz kostet so höchstens die letzte Zeile. Aufbau: docs/speicherformat.md
import { kcalFromJoules } from './metrics.ts';
import type { RidePoint, RideState } from './ride.ts';
import type { Workout } from './workout.ts';

export const JOURNAL_VERSION = 1;

/** Werte des Fahrers zu Beginn der Fahrt. Spätere Änderungen am Profil ändern alte Fahrten nicht. */
export interface Rider {
  id: string;
  name: string;
  ftp: number;
  maxHeartRate: number;
  /** Fahrergewicht in kg, mit dem das Tempo gerechnet wird; `BIKE_KG` kommt dazu. */
  weight: number;
  maxWatts: number;
  pulseStarts: number[] | null;
}
export interface RideHead {
  version: number;
  id: string;
  /** Uhrzeit des ersten Tritts in ms. */
  startedAt: number;
  /** Abstand zu UTC in Minuten, etwa 60 im deutschen Winter. */
  utcOffset: number;
  /** Stand der App, die die Fahrt begonnen hat. */
  app: string;
  rider: Rider;
  workout: Workout | null;
  /** Namen der Geräte. */
  trainer: string;
  heartRateMonitor: string | null;
}
export interface LogEntry { at: number; text: string }
/** Eine Meldung des Brustgurts im Original, auch in Pausen. Nur zum Nachforschen, die Fahrt selbst nutzt `heartRate` in den Datenpunkten. */
export interface BeltEntry { at: number; bpm: number; contact: boolean | null; rr: number[] }

export type JournalLine =
  | ({ type: 'head' } & RideHead)
  | ({ type: 'point' } & RidePoint)
  | ({ type: 'state' } & RideState)
  | ({ type: 'log' } & LogEntry)
  | ({ type: 'belt' } & BeltEntry)
  | { type: 'end'; at: number };

export interface Journal {
  head: RideHead;
  points: RidePoint[];
  state: RideState | null;
  log: LogEntry[];
  /** Leer bei Fahrten ohne Gurt und aus älteren Versionen. */
  belt: BeltEntry[];
  /** Uhrzeit, zu der die Fahrt beendet und gespeichert wurde. */
  endedAt: number | null;
}

export class NewerVersionError extends Error {}

/** Name einer Fahrt ohne Training, so gespeichert. Die Oberfläche übersetzt ihn. */
export const FREE_RIDE = 'Freies Fahren';
export const writeLine = (line: JournalLine) => `${JSON.stringify(line, (_, v: unknown) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v))}\n`;

/** Liest eine Fahrt. Unlesbare Zeilen, etwa nach einem Absturz, werden übersprungen. `null` ohne brauchbaren Kopf. */
export function readJournal(text: string): Journal | null {
  let head: RideHead | null = null, state: RideState | null = null, endedAt: number | null = null;
  const log: LogEntry[] = [], belt: BeltEntry[] = [], byTime = new Map<number, RidePoint>();
  for (const raw of text.split('\n')) {
    if (!raw) continue;
    let line: JournalLine;
    try { line = JSON.parse(raw) as JournalLine; } catch { continue; }
    const { type, ...rest } = line;
    if (type === 'head') {
      if ((rest as RideHead).version > JOURNAL_VERSION) throw new NewerVersionError('Die Fahrt stammt aus einer neueren Version der App');
      head ??= rest as RideHead;
    } else if (type === 'point') byTime.set((rest as RidePoint).t, rest as RidePoint); // doppelt geschrieben: der letzte Wert gilt
    else if (type === 'state') state = rest as RideState;
    else if (type === 'log') log.push(rest as LogEntry);
    else if (type === 'belt') belt.push(rest as BeltEntry);
    else if (type === 'end') endedAt = (rest as { at: number }).at;
  }
  if (!head) return null;
  const points: RidePoint[] = [];
  for (const p of [...byTime.values()].sort((a, b) => a.t - b.t)) {
    // Fehlt eine Sekunde, bleibt sie als Lücke stehen, damit die Zeiten stimmen
    while (points.length + 1 < p.t) points.push({ t: points.length + 1, at: p.at - (p.t - points.length - 1) * 1000, power: null, cadence: null, heartRate: null, target: p.target, powerSpeed: 0, trainerSpeed: null });
    points.push(p);
  }
  return { head, points, state, log, belt, endedAt };
}

/** Kurzfassung für die Liste, damit nicht jede Fahrt ganz gelesen werden muss. Lässt sich jederzeit neu erzeugen. */
export interface RideSummary {
  version: number;
  id: string;
  riderId: string;
  name: string;
  startedAt: number;
  endedAt: number;
  seconds: number;
  /** Aus den Watt gerechnet. */
  meters: number;
  kcal: number;
  power: number | null;
  heartRate: number | null;
}

const mean = (values: (number | null)[]) => {
  const known = values.filter((v) => v !== null);
  return known.length ? known.reduce((a, b) => a + b, 0) / known.length : null;
};
export function summarize({ head, points, endedAt }: Journal): RideSummary {
  return {
    version: JOURNAL_VERSION, id: head.id, riderId: head.rider.id, name: head.workout?.name ?? FREE_RIDE,
    startedAt: head.startedAt, endedAt: endedAt ?? points.at(-1)?.at ?? head.startedAt, seconds: points.length,
    meters: points.reduce((a, p) => a + p.powerSpeed, 0),
    kcal: kcalFromJoules(points.reduce((a, p) => a + (p.power ?? 0), 0)), power: mean(points.map((p) => p.power)), heartRate: mean(points.map((p) => p.heartRate)),
  };
}
