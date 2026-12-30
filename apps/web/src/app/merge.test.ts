import assert from 'node:assert/strict';
import test from 'node:test';
import type { RideSummary } from '@cycling/core';
import { addProfile, addRides, takeProfile } from './merge.ts';
import type { Profile } from './profiles.ts';

const profile = (id: string, ftp: number, changedAt?: number): Profile => ({ id, name: id, ftp, maxHeartRate: 180, weight: 70, maxWatts: 400, pulseStarts: null, upload: false, theme: 'geraet', ...(changedAt && { changedAt }) });
test('Neueres Profil von einem anderen Gerät gilt, außer hier gab es inzwischen eine Änderung', () => {
  const all = [profile('a', 200, 5), profile('b', 150)];
  assert.deepEqual(takeProfile(all, { id: 'a', changedAt: 5 }, profile('a', 220, 9)).map((p) => p.ftp), [220, 150]);
  assert.equal(takeProfile(all, { id: 'a', changedAt: 4 }, profile('a', 220, 9)), all); assert.equal(takeProfile(all, { id: 'c' }, profile('c', 1)), all);
  assert.equal(takeProfile(all, { id: 'b' }, profile('b', 160, 3))[1]!.ftp, 160, 'Profil aus einer älteren Version ohne Uhrzeit');
});
test('Profil holen, das schon hier ist: Die neuere Fassung gilt', () => {
  const all = [profile('a', 200, 5)];
  assert.deepEqual([addProfile(all, profile('a', 220, 9)), addProfile(all, profile('a', 180, 2)), addProfile(all, profile('b', 1))].map((l) => l.map((p) => p.ftp)), [[220], [200], [200, 1]]);
});
test('Fahrten kommen nur einmal in die Liste, neueste zuerst', () => {
  const ride = (id: string, startedAt: number) => ({ id, startedAt }) as RideSummary;
  assert.deepEqual(addRides([ride('b', 2)], [ride('a', 1), ride('b', 2), ride('c', 3)]).map((r) => r.id), ['c', 'b', 'a']);
});
