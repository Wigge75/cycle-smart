import assert from 'node:assert/strict';
import test from 'node:test';
import { kcalFromJoules, normalizedPower, POWER_ZONE_LIMITS, powerZone, PULSE_ZONE_LIMITS, pulseZone, speedFromPower, zoneRanges, zoneStarts } from './metrics.ts';

test('Leistungszonen an den Grenzen', () => {
  assert.deepEqual([0.54, 0.55, 0.75, 0.9, 1.05, 1.2].map(powerZone), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(zoneRanges(zoneStarts(265, POWER_ZONE_LIMITS)), [[null, 145], [146, 198], [199, 238], [239, 278], [279, 317], [318, null]]);
});
test('Pulszonen aus dem Maximalpuls und selbst eingetragen', () => {
  const auto = zoneStarts(184, PULSE_ZONE_LIMITS);
  assert.deepEqual(auto, [111, 129, 148, 166]);
  assert.deepEqual([110, 111, 165, 166].map((h) => pulseZone(h, auto)), [1, 2, 4, 5]);
  assert.equal(pulseZone(150, [118, 137, 152, 168]), 3);
});
test('Tempo: Luft- und Rollwiderstand verbrauchen genau die Watt', () => {
  assert.deepEqual([speedFromPower(-5), speedFromPower(0)], [0, 0]);
  for (const w of [1, 115, 250, 900]) { const v = speedFromPower(w); assert.ok(Math.abs((0.192 * v ** 3 + 0.005 * 9.81 * 85 * v) / 0.97 - w) < 0.001); }
  assert.ok(Math.abs(speedFromPower(115) * 3.6 - 26.9) < 0.1);
});
test('kcal: 200 W über eine Stunde', () => assert.equal(Math.round(kcalFromJoules(200 * 3600)), 717));
test('Gewichtete Leistung: gleichmäßig wie der Schnitt, wechselnd darüber', () => {
  assert.ok(Math.abs(normalizedPower(Array(600).fill(200)) - 200) < 1e-9);
  assert.ok(normalizedPower(Array.from({ length: 1200 }, (_, i) => (i % 120 < 60 ? 300 : 100))) > 215);
  assert.equal(normalizedPower([]), 0);
});
