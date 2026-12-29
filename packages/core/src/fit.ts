// FIT-Datei einer gespeicherten Fahrt für Garmin Connect, Aufbau der Datei: fitwriter.ts.
// Dieselbe Fahrt ergibt immer dieselbe Datei, damit Garmin einen zweiten Import als doppelt erkennt.
import { FitWriter } from './fitwriter.ts';
import { FREE_RIDE, type Journal } from './journal.ts';
import { kcalFromJoules, normalizedPower } from './metrics.ts';
import type { RidePoint } from './ride.ts';
import { describeSteps, type StepKind } from './workout.ts';

/** Sekunden zwischen 1970 und dem Beginn der FIT-Zeitrechnung (31.12.1989 UTC). */
const FIT_EPOCH = 631_065_600;
/** Ab so viel Stillstand zwischen zwei Datenpunkten gilt es als Pause. */
const PAUSE_MS = 1000;
// Festgelegte Zahlen des FIT-Formats
const INTENSITY: Record<StepKind, number> = { work: 0, recovery: 1, warmup: 2, cooldown: 3 };
const EVENT = { timer: 0, session: 8, lap: 9, activity: 26 }, EVENT_TYPE = { start: 0, stop: 1, stopAll: 4 };
/** „development“: für Programme ohne eigene Nummer bei Garmin. */
const MAKER = { manufacturer: 255, product: 1, serialNumber: 1 };
const ACTIVITY_FILE = 4, CREATOR = 0, LOCAL = 5, CYCLING = 2, INDOOR_CYCLING = 6, BY_HAND = 0, SESSION_END = 7, ACTIVITY_END = 0;

const known = (values: (number | null)[]) => values.filter((v) => v !== null);
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
/** Durchschnitt und Höchstwert, gerundet. Ohne Messwerte bleiben die Felder leer. */
function range(values: number[]) {
  if (!values.length) return { avg: undefined, max: undefined };
  return { avg: Math.round(sum(values) / values.length), max: Math.round(Math.max(...values)) };
}
const whole = (v: number | null) => (v === null ? undefined : Math.round(v));

/** Belastung nach Coggan: eine Stunde an der Schwelle sind 100 TSS. */
export function trainingLoad(points: readonly RidePoint[], ftp: number) {
  const np = normalizedPower(points.map((p) => p.power ?? 0)), intensity = np / ftp;
  return { np, intensity, tss: (points.length * intensity ** 2) / 36 };
}

/** Abschnitte als Runden: beim Training je Schritt eine, freies Fahren und Weiterfahren zusammen eine. */
function lapsOf({ head, points }: Journal) {
  const laps: { from: number; to: number; intensity: number }[] = [];
  let from = 0;
  if (head.workout) {
    const info = describeSteps(head.workout.steps);
    let end = 0;
    head.workout.steps.forEach((s, i) => {
      end += s.seconds;
      const to = Math.min(points.length, Math.round(end));
      if (to > from) { laps.push({ from, to, intensity: INTENSITY[info[i]!.kind] }); from = to; }
    });
  }
  if (from < points.length) laps.push({ from, to: points.length, intensity: INTENSITY.work });
  return laps;
}

export function fitFile(journal: Journal): Uint8Array {
  const { head, points } = journal;
  if (!points.length) throw new Error('Die Fahrt hat keine Werte');
  const file = new FitWriter(), date = (seconds: number) => seconds - FIT_EPOCH;
  const start = Math.floor(head.startedAt / 1000);
  // Ganze Sekunden, immer aufsteigend, auch wenn die Uhr des Macs unterwegs gestellt wurde
  const times: number[] = [], meters: number[] = [];
  points.forEach((p, i) => {
    times.push(Math.max((times[i - 1] ?? start) + 1, Math.floor(p.at / 1000)));
    meters.push((meters[i - 1] ?? 0) + p.powerSpeed);
  });
  const end = times.at(-1)!;
  /** Beginn des Abschnitts vor Datenpunkt `i`. Ein Punkt steht am Ende seiner Sekunde. */
  const begin = (i: number) => (i === 0 ? start : times[i]! - 1);

  file.write('fileId', { type: ACTIVITY_FILE, ...MAKER, timeCreated: date(start) });
  file.write('deviceInfo', { timestamp: date(start), deviceIndex: CREATOR, ...MAKER, sourceType: LOCAL });
  const timer = (at: number, type: keyof typeof EVENT_TYPE) => file.write('event', { timestamp: date(at), event: EVENT.timer, eventType: EVENT_TYPE[type] });
  timer(start, 'start');
  points.forEach((p, i) => {
    if (i && p.at - points[i - 1]!.at >= 1000 + PAUSE_MS && times[i]! - times[i - 1]! > 1) { timer(times[i - 1]!, 'stop'); timer(begin(i), 'start'); }
    file.write('record', {
      timestamp: date(times[i]!), distance: meters[i]!, enhancedSpeed: p.powerSpeed,
      power: whole(p.power), cadence: whole(p.cadence), heartRate: whole(p.heartRate),
    });
  });
  timer(end, 'stopAll');

  /** Werte eines Abschnitts von `from` bis vor `to`; für Runden und die ganze Fahrt gleich gerechnet. */
  const totals = (from: number, to: number) => {
    const part = points.slice(from, to), distance = meters[to - 1]! - (meters[from - 1] ?? 0);
    const power = range(known(part.map((p) => p.power))), pulse = range(known(part.map((p) => p.heartRate)));
    const cadence = range(known(part.map((p) => p.cadence)).filter((c) => c > 0)); // Rollen zählt wie bei Garmin nicht mit
    const joules = sum(known(part.map((p) => p.power)));
    return {
      startTime: date(begin(from)), timestamp: date(times[to - 1]!), sport: CYCLING, subSport: INDOOR_CYCLING,
      totalTimerTime: part.length, totalElapsedTime: times[to - 1]! - begin(from), totalDistance: distance,
      enhancedAvgSpeed: distance / part.length, enhancedMaxSpeed: Math.max(...part.map((p) => p.powerSpeed)),
      avgPower: power.avg, maxPower: power.max, avgHeartRate: pulse.avg, maxHeartRate: pulse.max, avgCadence: cadence.avg, maxCadence: cadence.max,
      totalWork: Math.round(joules), totalCalories: Math.round(kcalFromJoules(joules)),
      normalizedPower: Math.round(normalizedPower(part.map((p) => p.power ?? 0))),
    };
  };
  const laps = lapsOf(journal);
  laps.forEach((l, i) => file.write('lap', {
    messageIndex: i, ...totals(l.from, l.to), event: EVENT.lap, eventType: EVENT_TYPE.stop, intensity: l.intensity, lapTrigger: i === laps.length - 1 ? SESSION_END : BY_HAND,
  }));
  const load = trainingLoad(points, head.rider.ftp);
  file.write('session', {
    messageIndex: 0, ...totals(0, points.length), event: EVENT.session, eventType: EVENT_TYPE.stop, trigger: ACTIVITY_END, firstLapIndex: 0, numLaps: laps.length,
    thresholdPower: head.rider.ftp, trainingStressScore: load.tss, intensityFactor: load.intensity,
  });
  file.write('activity', {
    timestamp: date(end), localTimestamp: date(end) + head.utcOffset * 60, totalTimerTime: points.length, numSessions: 1, type: BY_HAND, event: EVENT.activity, eventType: EVENT_TYPE.stop,
  });
  return file.finish();
}

/** Etwa „2026-12-28 09-07 Kurztest 6 min.fit“, in der Ortszeit der Fahrt und ohne Zeichen, die Dateisysteme stören. */
export function fitName({ head }: Pick<Journal, 'head'>, title = head.workout?.name ?? FREE_RIDE) {
  const [day, time] = new Date(head.startedAt + head.utcOffset * 60_000).toISOString().split('T') as [string, string];
  const name = title.normalize('NFC').replace(/[^\p{L}\p{N} .,+-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  return `${day} ${time.slice(0, 5).replace(':', '-')} ${name || 'Cycle Smart'}.fit`;
}
