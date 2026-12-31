import assert from 'node:assert/strict';
import test from 'node:test';
import { fitFile, fitName, trainingLoad } from './fit.ts';
import { readFit } from './fitreader.ts';
import { fitChecksum } from './fitwriter.ts';
import { summarize, type Journal } from './journal.ts';
import { speedFromPower } from './metrics.ts';
import type { RidePoint } from './ride.ts';
import type { Workout } from './workout.ts';

const START = Date.UTC(2026, 11, 28, 8, 7, 56, 164);
const plan: Workout = { id: 'w', name: 'Kurz: 3/2 „Test“', type: '', sp: null, steps: [{ seconds: 60, from: 0.5, to: 0.7 }, { seconds: 120, from: 1, to: 1 }, { seconds: 60, from: 0.5, to: 0.5 }, { seconds: 120, from: 1, to: 1 }] };
/** Fahrt mit gleichmäßiger Leistung; `pauses`: Sekunde → Länge der Pause davor in ms. */
function journal(seconds: number, { workout = plan as Workout | null, pauses = {} as Record<number, number>, change = (p: RidePoint) => p } = {}): Journal {
  let at = START;
  const points = Array.from({ length: seconds }, (_, i) => {
    at += 1000 + (pauses[i + 1] ?? 0);
    return change({ t: i + 1, at, power: 200.4, cadence: 88.5, heartRate: 140, target: 200, powerSpeed: speedFromPower(200.4), trainerSpeed: 3 });
  });
  return { head: { version: 1, id: 'f', startedAt: START, utcOffset: 60, app: 't', rider: { id: 'p', name: 'P', ftp: 250, maxHeartRate: 185, weight: 75, maxWatts: 400, pulseStarts: null }, workout, trainer: 'KICKR', heartRateMonitor: null }, points, state: null, log: [], belt: [], endedAt: at };
}
function decode(j: Journal) {
  const m = readFit(fitFile(j));
  return { id: m.fileId[0]!, records: m.record, laps: m.lap, session: m.session[0]!, activity: m.activity[0]!, events: m.event };
}
/** Uhrzeit in ms aus der FIT-Zeit. */
const ms = (t: number | undefined) => (t! + 631_065_600) * 1000;
const near = (a: unknown, b: number, by: number) => assert.ok(typeof a === 'number' && Math.abs(a - b) <= by, `${String(a)} statt ${b}`);

test('FIT: Dauer, Kilometer, Tempo und Mittelwerte stimmen mit der Zusammenfassung überein', () => {
  const j = journal(360), f = decode(j), s = summarize(j);
  assert.equal(f.id.type, 4); assert.equal(f.session.sport, 2); assert.equal(f.session.subSport, 6);
  assert.equal(f.records.length, 360); assert.equal(f.session.totalTimerTime, 360); assert.equal(f.session.totalElapsedTime, 360);
  near(f.session.totalDistance, s.meters, 0.01); near(f.records.at(-1)!.distance, s.meters, 0.01);
  near(f.session.enhancedAvgSpeed, s.meters / 360, 0.001); near(f.records[5]!.enhancedSpeed, speedFromPower(200.4), 0.001);
  assert.equal(f.session.avgPower, 200); assert.equal(f.session.avgHeartRate, 140); assert.equal(f.session.avgCadence, 89); assert.equal(f.session.totalCalories, Math.round(s.kcal));
  assert.equal(f.records[0]!.power, 200); assert.equal(f.records[0]!.cadence, 89); assert.equal(f.records[0]!.heartRate, 140);
  assert.equal(ms(f.session.startTime), Math.floor(START / 1000) * 1000);
  near(f.activity.localTimestamp, Math.floor(START / 1000) + 360 - 631_065_600 + 3600, 0);
});
test('FIT: eine Stunde an der Schwelle sind 100 TSS', () => {
  const j = journal(3600, { workout: null, change: (p) => ({ ...p, power: 250 }) }), { session } = decode(j);
  near(trainingLoad(j.points, 250).tss, 100, 1e-6); near(session.trainingStressScore, 100, 0.05); near(session.intensityFactor, 1, 0.001); assert.equal(session.thresholdPower, 250); assert.equal(session.normalizedPower, 250);
});
test('FIT: Runden folgen den Abschnitten, Weiterfahren ist eine eigene', () => {
  const f = decode(journal(400)); assert.deepEqual(f.laps.map((l) => [l.totalTimerTime, l.intensity]), [[60, 2], [120, 0], [60, 1], [120, 0], [40, 0]]);
  assert.equal(f.session.numLaps, 5); near(f.laps.reduce((a, l) => a + (l.totalDistance as number), 0), f.session.totalDistance as number, 0.05);
  assert.deepEqual(decode(journal(90)).laps.map((l) => l.totalTimerTime), [60, 30]); // vorzeitig beendet
  assert.equal(decode(journal(90, { workout: null })).laps.length, 1);
});
test('FIT: Pausen zählen nicht als Fahrzeit und halten die Uhr an', () => {
  const f = decode(journal(120, { pauses: { 61: 600_000 } }));
  assert.equal(f.session.totalTimerTime, 120); assert.equal(f.session.totalElapsedTime, 720);
  assert.deepEqual(f.events.map((e) => e.eventType), [0, 1, 0, 4]);
  assert.equal(ms(f.events[2]!.timestamp) - ms(f.events[1]!.timestamp), 600_000);
});
test('FIT: fehlende Werte bleiben leer, zurückgestellte Uhr ergibt keine doppelten Zeiten', () => {
  const j = journal(20, { change: (p) => (p.t < 4 ? { ...p, power: null, cadence: null, heartRate: null, powerSpeed: 0 } : p.t > 10 ? { ...p, at: p.at - 5000 } : p) }), f = decode(j);
  assert.equal(f.records[0]!.power, undefined); assert.equal(f.records[0]!.heartRate, undefined); assert.equal(f.session.avgPower, 200);
  const times = f.records.map((r) => ms(r.timestamp)); assert.ok(times.every((t, i) => !i || t > times[i - 1]!));
  const none = decode(journal(20, { change: (p) => ({ ...p, heartRate: null }) })); assert.equal(none.session.avgHeartRate, undefined);
  assert.throws(() => fitFile(journal(0)));
});
test('FIT: dieselbe Fahrt ergibt dieselbe Datei, der Name ist überall erlaubt', () => {
  assert.deepEqual(fitFile(journal(30)), fitFile(journal(30)));
  assert.equal(fitName(journal(1)), '2026-12-28 09-07 Kurz 3 2 Test.fit');
  assert.equal(fitName(journal(1, { workout: null })), '2026-12-28 09-07 Freies Fahren.fit');
});
test('FIT: feste Bytes, damit eine Änderung am Format auffällt. Beschädigte Dateien erkennt die Prüfsumme', () => {
  const file = fitFile(journal(5)); assert.deepEqual([...file.slice(0, 4)], [14, 0x20, 0x34, 0x08]);
  assert.deepEqual([...file.slice(14, 35)], [0x40, 0, 0, 0, 0, 5, 0, 1, 0x00, 1, 2, 0x84, 2, 2, 0x84, 3, 4, 0x8c, 4, 4, 0x86]);
  file[60]! ^= 1; assert.throws(() => readFit(file), /Prüfsumme/);
  assert.equal(fitChecksum([...'123456789'].map((c) => c.charCodeAt(0))), 0xbb3d);
});
