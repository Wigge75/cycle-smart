// Führt zusammen, was von einem anderen Gerät kommt. Im Zweifel gilt, was hier steht.
import type { RideSummary } from '@cycling/core';
import type { Profile } from './profiles.ts';

/** Ein neueres Profil gilt, außer es wurde hier inzwischen geändert. Unverändert kommt dieselbe Liste zurück. */
export function takeProfile(all: Profile[], sent: Pick<Profile, 'id' | 'changedAt'>, next: Profile) {
  return all.some((p) => p.id === sent.id && p.changedAt === sent.changedAt) ? all.map((p) => (p.id === sent.id ? next : p)) : all;
}
/** Neues Profil. Ist es schon da, gilt die neuere Fassung. */
export function addProfile(all: Profile[], p: Profile) {
  const here = all.find((x) => x.id === p.id);
  return !here ? [...all, p] : all.map((x) => (x === here && (p.changedAt ?? 0) > (x.changedAt ?? 0) ? p : x));
}
/** Neueste zuerst, jede nur einmal. */
export function addRides(all: RideSummary[], rides: RideSummary[]) {
  const known = new Set(all.map((r) => r.id));
  return [...rides.filter((r) => !known.has(r.id)), ...all].sort((x, y) => y.startedAt - x.startedAt);
}
