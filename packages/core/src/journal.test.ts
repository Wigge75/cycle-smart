import assert from 'node:assert/strict';
import test from 'node:test';
import { NewerVersionError, readJournal, summarize, writeLine, type RideHead } from './journal.ts';
import type { RidePoint } from './ride.ts';

const head: RideHead = { version: 1, id: 'f1', startedAt: 1000, utcOffset: 60, app: 'test', rider: { id: 'p', name: 'P', ftp: 200, maxHeartRate: 180, weight: 75, maxWatts: 400, pulseStarts: null }, workout: null, trainer: 'KICKR', heartRateMonitor: null };
const point = (t: number, power = 200): RidePoint => ({ t, at: 1000 + t * 1000, power, cadence: 90, heartRate: 140, target: 200, powerSpeed: 9, trainerSpeed: 10 });

test('Schreiben und Lesen ergibt dieselbe Fahrt', () => {
  const j = readJournal([writeLine({ type: 'head', ...head }), writeLine({ type: 'point', ...point(1) }), writeLine({ type: 'log', at: 5, text: 'Zeile\nmit „Umbruch“' }), writeLine({ type: 'point', ...point(2) }), writeLine({ type: 'end', at: 9 })].join(''))!;
  assert.deepEqual(j.head, head); assert.deepEqual(j.points, [point(1), point(2)]); assert.equal(j.log[0]!.text, 'Zeile\nmit „Umbruch“'); assert.equal(j.endedAt, 9);
});
test('Meldungen des Gurts stehen neben den Sekunden und ändern sie nicht', () => {
  const belt = { at: 1500, bpm: 0, contact: false, rr: [612, 598] };
  const j = readJournal(writeLine({ type: 'head', ...head }) + writeLine({ type: 'point', ...point(1) }) + writeLine({ type: 'belt', ...belt }))!;
  assert.deepEqual(j.belt, [belt]); assert.deepEqual(j.points, [point(1)]);
});
test('Abgerissene Zeile, doppelte und fehlende Sekunden', () => {
  const cut = writeLine({ type: 'point', ...point(2, 111) }).slice(0, 30);
  const j = readJournal(writeLine({ type: 'head', ...head }) + writeLine({ type: 'point', ...point(1, 100) }) + `${cut}\n` + writeLine({ type: 'point', ...point(1, 150) }) + writeLine({ type: 'point', ...point(4) }) + cut)!;
  assert.deepEqual(j.points.map((p) => [p.t, p.power, p.at]), [[1, 150, 2000], [2, null, 3000], [3, null, 4000], [4, 200, 5000]]);
});
test('Ohne Kopf keine Fahrt, neuere Version wird nicht angefasst', () => {
  assert.equal(readJournal(''), null);
  assert.throws(() => readJournal(writeLine({ type: 'head', ...head, version: 2 })), NewerVersionError);
});
test('Kurzfassung: Kilometer aus den Watt, nicht vom KICKR', () => {
  const s = summarize({ head, points: [point(1), point(2, 100)], state: null, log: [], belt: [], endedAt: 9 });
  assert.equal(s.meters, 18); assert.equal(s.power, 150); assert.equal(s.seconds, 2); assert.equal(s.name, 'Freies Fahren');
});
