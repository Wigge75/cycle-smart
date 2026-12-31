// Profile. Im Demo-Modus zwei erfundene Personen, in der Mac-App eigene in profile.json.
import { PULSE_ZONE_LIMITS, zoneStarts, type Rider } from '@cycling/core';
import { log } from '../speicher/protocol.ts';
import { readDocument } from '../speicher/store.ts';
import { demo, store } from './platform.ts';
import { zusatz } from './zusatz.ts';

export type Theme = 'hell' | 'dunkel' | 'geraet';
export interface Profile {
  id: string;
  name: string;
  ftp: number;
  maxHeartRate: number;
  weight: number;
  maxWatts: number;
  /** Selbst eingetragene Startwerte für Z2 bis Z5, `null` heißt automatisch. */
  pulseStarts: number[] | null;
  upload: boolean;
  theme: Theme;
  /** Sprachsteuerung. Fehlt in älteren Profilen, das heißt aus. */
  voice?: boolean;
  /** Kennungen der Trainings mit Stern, auch der Beispiele. Fehlt in älteren Profilen. Gelöschte Trainings bleiben stehen. */
  favorites?: string[];
  /** Uhrzeit der letzten Änderung. Fehlt in älteren Profilen. */
  changedAt?: number;
}

export const toggleFavorite = (favorites: string[] = [], id: string) => (favorites.includes(id) ? favorites.filter((x) => x !== id) : [...favorites, id]);
export const pulseStarts = (p: Pick<Profile, 'pulseStarts' | 'maxHeartRate'>) => p.pulseStarts ?? zoneStarts(p.maxHeartRate, PULSE_ZONE_LIMITS);

const EXAMPLES: Profile[] = [
  { id: 'jonas', name: 'Jonas Beispiel', ftp: 265, maxHeartRate: 184, weight: 74.5, maxWatts: 400, pulseStarts: null, upload: false, theme: 'geraet' },
  { id: 'mia', name: 'Mia Beispiel', ftp: 190, maxHeartRate: 189, weight: 62, maxWatts: 300, pulseStarts: null, upload: true, theme: 'geraet' },
];

const KEY = `${zusatz.prefix}-prototyp-profile`;

const FILE = 'profile.json';
interface ProfileFile { version: 1; profiles: Profile[] }

export async function loadProfiles(): Promise<Profile[]> {
  if (!demo) return (await readDocument<ProfileFile>(store, FILE))?.profiles ?? [];
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '[]') as Partial<Profile>[];
    return EXAMPLES.map((p) => ({ ...p, ...saved.find((s) => s.id === p.id) }));
  } catch { return EXAMPLES; }
}
export function saveProfiles(profiles: Profile[]) {
  if (!demo) { store.write(FILE, JSON.stringify({ version: 1, profiles } satisfies ProfileFile)).catch((e: unknown) => log(`Profil nicht gespeichert: ${String(e)}`)); return; }
  try { localStorage.setItem(KEY, JSON.stringify(profiles)); } catch { /* privates Fenster: gilt dann nur bis zum Neuladen */ }
}

export const newProfile = (p: Pick<Profile, 'name' | 'ftp' | 'maxHeartRate' | 'weight' | 'maxWatts'>): Profile => ({ ...p, changedAt: Date.now(), id: `p${Date.now().toString(36)}`, pulseStarts: null, upload: false, theme: 'geraet' });
/** Werte, die mit der Fahrt gespeichert werden. */
export const riderOf = ({ id, name, ftp, maxHeartRate, weight, maxWatts, pulseStarts: starts }: Profile): Rider => ({ id, name, ftp, maxHeartRate, weight, maxWatts, pulseStarts: starts });

const CURRENT = `${zusatz.prefix}-${demo ? 'prototyp-' : ''}aktuell`;
/** Gewähltes Profil, gemerkt für diesen Tab. */
export function rememberedProfile(): string | null {
  try { return sessionStorage.getItem(CURRENT); } catch { return null; }
}
export function rememberProfile(id: string | null) {
  try { if (id) sessionStorage.setItem(CURRENT, id); else sessionStorage.removeItem(CURRENT); } catch { /* dann fragt die App nach dem Neuladen wieder */ }
}
