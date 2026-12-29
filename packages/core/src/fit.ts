// FIT-Datei einer gespeicherten Fahrt für Garmin Connect, geschrieben mit dem SDK von Garmin.
// Dieselbe Fahrt ergibt immer dieselbe Datei, damit Garmin einen zweiten Import als doppelt erkennt.
import { Encoder, Profile, type ActivityMesg, type DeviceInfoMesg, type EventMesg, type FileIdMesg, type LapMesg, type Mesg, type RecordMesg, type SessionMesg } from '@garmin/fitsdk';
import type { Journal } from './journal.ts';
import { kcalFromJoules, normalizedPower } from './metrics.ts';
import type { RidePoint } from './ride.ts';
import { describeSteps, type StepKind } from './workout.ts';

/** Sekunden zwischen 1970 und dem Beginn der FIT-Zeitrechnung (31.12.1989 UTC). */
const FIT_EPOCH = 631_065_600;
/** Ab so viel Stillstand zwischen zwei Datenpunkten gilt es als Pause. */
const PAUSE_MS = 1000;
const INTENSITY: Record<StepKind, 'warmup' | 'active' | 'rest' | 'cooldown'> = { warmup: 'warmup', work: 'active', recovery: 'rest', cooldown: 'cooldown' };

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
  const laps: { from: number; to: number; intensity: 'warmup' | 'active' | 'rest' | 'cooldown' }[] = [];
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
  if (from < points.length) laps.push({ from, to: points.length, intensity: 'active' });
  return laps;
}

export function fitFile(journal: Journal): Uint8Array {
  const { head, points } = journal, { MesgNum } = Profile;
  if (!points.length) throw new Error('Die Fahrt hat keine Werte');
  const encoder = new Encoder(), date = (seconds: number) => new Date(seconds * 1000);
  // Mit Typ aufrufen: Falsch geschriebene Felder lässt das SDK sonst still weg
  const write = <T extends Mesg>(kind: number | undefined, message: T) => { encoder.onMesg(kind!, message); };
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

  write<FileIdMesg>(MesgNum.FILE_ID, { type: 'activity', manufacturer: 'development', product: 1, serialNumber: 1, timeCreated: date(start) });
  write<DeviceInfoMesg>(MesgNum.DEVICE_INFO, { timestamp: date(start), deviceIndex: 'creator', manufacturer: 'development', product: 1, serialNumber: 1, sourceType: 'local' });
  const timer = (at: number, eventType: 'start' | 'stop' | 'stopAll') => write<EventMesg>(MesgNum.EVENT, { timestamp: date(at), event: 'timer', eventType });
  timer(start, 'start');
  points.forEach((p, i) => {
    if (i && p.at - points[i - 1]!.at >= 1000 + PAUSE_MS && times[i]! - times[i - 1]! > 1) { timer(times[i - 1]!, 'stop'); timer(begin(i), 'start'); }
    write<RecordMesg>(MesgNum.RECORD, {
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
      startTime: date(begin(from)), timestamp: date(times[to - 1]!), sport: 'cycling', subSport: 'indoorCycling',
      totalTimerTime: part.length, totalElapsedTime: times[to - 1]! - begin(from), totalDistance: distance,
      enhancedAvgSpeed: distance / part.length, enhancedMaxSpeed: Math.max(...part.map((p) => p.powerSpeed)),
      avgPower: power.avg, maxPower: power.max, avgHeartRate: pulse.avg, maxHeartRate: pulse.max, avgCadence: cadence.avg, maxCadence: cadence.max,
      totalWork: Math.round(joules), totalCalories: Math.round(kcalFromJoules(joules)),
      normalizedPower: Math.round(normalizedPower(part.map((p) => p.power ?? 0))),
    } as const;
  };
  const laps = lapsOf(journal);
  laps.forEach((l, i) => write<LapMesg>(MesgNum.LAP, {
    messageIndex: i, ...totals(l.from, l.to), event: 'lap', eventType: 'stop', intensity: l.intensity, lapTrigger: i === laps.length - 1 ? 'sessionEnd' : 'manual',
  }));
  const load = trainingLoad(points, head.rider.ftp);
  write<SessionMesg>(MesgNum.SESSION, {
    messageIndex: 0, ...totals(0, points.length), event: 'session', eventType: 'stop', trigger: 'activityEnd', firstLapIndex: 0, numLaps: laps.length,
    thresholdPower: head.rider.ftp, trainingStressScore: load.tss, intensityFactor: load.intensity,
  });
  write<ActivityMesg>(MesgNum.ACTIVITY, {
    timestamp: date(end), localTimestamp: end - FIT_EPOCH + head.utcOffset * 60, totalTimerTime: points.length, numSessions: 1, type: 'manual', event: 'activity', eventType: 'stop',
  });
  return encoder.close();
}

/** Etwa „2026-12-28 09-07 Kurztest 6 min.fit“, in der Ortszeit der Fahrt und ohne Zeichen, die Dateisysteme stören. */
export function fitName({ head }: Pick<Journal, 'head'>) {
  const [day, time] = new Date(head.startedAt + head.utcOffset * 60_000).toISOString().split('T') as [string, string];
  const name = (head.workout?.name ?? 'Freies Fahren').normalize('NFC').replace(/[^\p{L}\p{N} .,+-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  return `${day} ${time.slice(0, 5).replace(':', '-')} ${name || 'Fahrt'}.fit`;
}
