import assert from 'node:assert/strict';
import test from 'node:test';
import { describeSteps, groupSteps, hardness, plannedTss, powerAt, stepAt, type Step } from './workout.ts';

const s = (seconds: number, from: number, to = from): Step => ({ seconds, from, to });
const threshold = [s(600, 0.5, 0.75), ...Array.from({ length: 6 }, () => [s(240, 0.94), s(180, 0.53)]).flat(), s(480, 0.6, 0.4)];

test('Rampen laufen linear, auf der Grenze gilt der nächste Schritt', () => {
  assert.equal(powerAt(threshold, 0), 0.5);
  assert.equal(powerAt(threshold, 300), 0.625);
  assert.equal(powerAt(threshold, 600), 0.94);
  assert.equal(stepAt(threshold, 839.9).index, 1);
  assert.equal(stepAt(threshold, 840).index, 2);
  assert.equal(powerAt(threshold, 99999), 0.4);
});
test('Schritte bekommen Namen und Nummern', () => {
  const d = describeSteps(threshold);
  assert.deepEqual([d[0]!.kind, d[1]!.kind, d[2]!.kind, d.at(-1)!.kind], ['warmup', 'work', 'recovery', 'cooldown']);
  assert.deepEqual([d[5]!.interval, d[5]!.intervals], [3, 6]);
});
test('Direkt aufeinander folgende Belastungen sind ein Intervall', () => {
  const d = describeSteps([s(600, 0.5), s(45, 0.9), s(240, 1), s(300, 0.55), s(45, 0.9), s(240, 1), s(300, 0.5)]);
  assert.deepEqual(d.map((x) => x.kind[0]! + x.interval), ['w1', 'w1', 'w1', 'r1', 'w2', 'w2', 'c2']);
  assert.equal(d[0]!.kind, 'warmup');
});
test('Eine Dauerfahrt hat genau einen Hauptteil, Sweet Spot neben Sprints bleibt Belastung', () => {
  assert.deepEqual(describeSteps([s(600, 0.45, 0.65), s(2400, 0.65), s(300, 0.65, 0.4)]).map((x) => x.kind), ['warmup', 'work', 'cooldown']);
  assert.equal(describeSteps([s(60, 0.5), s(600, 0.9), s(60, 0.5), s(10, 2), s(60, 0.5)])[1]!.kind, 'work');
});
test('Wiederholungen werden zusammengefasst', () => {
  assert.deepEqual(groupSteps(threshold).map((b) => [b.repeat, b.steps.length]), [[1, 1], [6, 2], [1, 1]]);
});
test('TSS: eine Stunde am FTP ergibt 100', () => {
  assert.equal(plannedTss({ steps: [s(3600, 1)] }), 100);
  assert.deepEqual([45, 46, 70, 71].map(hardness), ['leicht', 'mittel', 'mittel', 'hart']);
});
