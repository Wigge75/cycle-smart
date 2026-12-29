// Trainings: mitgelieferte Beispiele und selbst geladene MRC-Dateien.
import { useMemo, useSyncExternalStore } from 'react';
import { parseMrc, plannedTss, type Workout } from '@cycling/core';
import { parseStored, type StoredWorkout } from '../speicher/workouts.ts';
import { upcoming, type Planned } from '../speicher/calendar.ts';
import { label, locale } from './i18n.ts';
import { demo, intervals, ownWorkouts } from './platform.ts';
import { sortTags } from './types.ts';

const files = import.meta.glob<string>('../beispiele/**/*.mrc', { query: '?raw', import: 'default', eager: true });

const EXAMPLES: Workout[] = Object.entries(files)
  .map(([path, text]) => {
    const [folder, fileName] = path.split('/').slice(-2) as [string, string];
    const workout = parseMrc(text, { id: fileName.replace(/_SP\d+\.mrc$/, '').toLowerCase(), fileName, type: folder });
    return { ...workout, name: label(workout.name) };
  });
const length = (w: Workout) => w.steps.reduce((a, s) => a + s.seconds, 0);
const sorted = (all: Workout[]) => [...all].sort((a, b) => length(a) - length(b) || a.name.localeCompare(b.name, locale, { numeric: true }));

let cache: { profileId: string; version: number; all: Workout[] } | null = null;
const parsed = new WeakMap<StoredWorkout, Workout>();
/** Beispiele und die Trainings dieses Profils. */
function libraryOf(profileId: string) {
  if (cache?.profileId === profileId && cache.version === ownWorkouts.version) return cache.all;
  const own = ownWorkouts.of(profileId).map((w) => { let p = parsed.get(w); if (!p) parsed.set(w, p = parseStored(w)); return p; });
  cache = { profileId, version: ownWorkouts.version, all: sorted([...EXAMPLES, ...own]) };
  return cache.all;
}
export const useLibrary = (profileId: string) => useSyncExternalStore(ownWorkouts.subscribe, () => libraryOf(profileId));
/** Schlagworte eines eigenen Trainings, aus den Ordnern beim Laden oder von Hand. */
export const tagsOf = (w: Workout) => ownWorkouts.get(w.id)?.tags ?? [];
/** Typen und übrige Schlagworte für Filter und Vorschau. */
export const sortedTags = (w: Workout) => sortTags(w.type, ownWorkouts.get(w.id)?.fileName ?? '', tagsOf(w));
export const isOwn = (w: Workout) => !!ownWorkouts.get(w.id);

/** SP-Wert aus dem Dateinamen, sonst aus dem Plan geschätzt. */
export const load = (w: Workout) => w.sp ?? plannedTss(w);

export async function importFiles(chosen: File[], profileId: string) {
  // Andere Dateien im Ordner sind normal und keinen Hinweis wert, einzeln gewählte schon
  const files = chosen.filter((f) => !f.webkitRelativePath || /\.mrc$/i.test(f.name)).sort((a, b) => a.webkitRelativePath.localeCompare(b.webkitRelativePath, locale));
  return ownWorkouts.import(files.map((f) => ({ name: f.name, path: f.webkitRelativePath || f.name, text: () => f.text() })), profileId);
}

// Tage ab heute für den Demo-Modus. Das zweite Profil hat heute nichts geplant, damit auch dieser Zustand zu sehen ist.
const PLANS: Record<string, [number, string][]> = {
  jonas: [[0, 'schwelle-6x4'], [2, 'wellen-75'], [4, 'vo2max-5x3'], [5, 'sweetspot-3x12']],
  mia: [[1, 'tempo-3x10'], [3, 'locker-45'], [6, 'vo2max-rampen-6x2']],
};
const demoPlan = (profileId: string, now: Date): Planned[] => (PLANS[profileId] ?? []).flatMap(([days, id]) => {
  const workout = EXAMPLES.find((w) => w.id === id);
  return workout ? [{ id, date: new Date(now.getFullYear(), now.getMonth(), now.getDate() + days), today: !days, name: workout.name, workout }] : [];
});

const never = () => () => {};
/** Geplante Trainings ab heute. `state` `null`: nicht mit intervals.icu verbunden. */
export function usePlan(profileId: string) {
  const state = useSyncExternalStore(intervals?.subscribe ?? never, () => intervals?.of(profileId) ?? null), today = new Date().toDateString();
  const plan = useMemo(() => (demo ? demoPlan(profileId, new Date(today)) : upcoming(state?.events ?? [], new Date(today))), [profileId, state?.events, today]);
  return { plan, state };
}
