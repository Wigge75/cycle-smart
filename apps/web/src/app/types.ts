// Ordnet jedes Training einem Typ zu. Beispiele tragen ihn als Ordner, eigene Dateien als Kürzel am Anfang des Namens
// (THR_…) oder als Schlagwort. Gespeichert wird davon nichts: Dateien und Schlagworte bleiben, wie sie sind.
import { locale } from './i18n.ts';

/** Gespeichert und gefiltert wird mit den deutschen Namen, `label` übersetzt sie erst für die Anzeige. */
export const TYPES = ['Erholung', 'Grundlage', 'Tempo', 'Sweet Spot', 'Schwelle', 'VO2max', 'Anaerob', 'Sprint'];
const CODES: Record<string, string> = { REC: 'Erholung', END: 'Grundlage', TMP: 'Tempo', SST: 'Sweet Spot', THR: 'Schwelle', VO2: 'VO2max', ANA: 'Anaerob', SPR: 'Sprint' };
const NAMES = new Map([...TYPES.map((t) => [t, t] as const), ['Recovery', 'Erholung'], ['Endurance', 'Grundlage'], ['Threshold', 'Schwelle'], ['VO2 Max', 'VO2max'], ['Anaerobic', 'Anaerob'], ['Sprinting', 'Sprint']].map(([a, b]) => [a!.toLowerCase(), b!]));

export interface Sorted { types: string[]; collections: string[] }
/** `types` zuerst das Kürzel, dann passende Schlagworte. `collections`: alle übrigen Schlagworte, etwa „Climbing“. */
export function sortTags(folder: string, fileName: string, tags: readonly string[]): Sorted {
  const code = CODES[/^([a-z0-9]{3})_/i.exec(fileName)?.[1]?.toUpperCase() ?? ''], named = [folder, ...tags].flatMap((t) => NAMES.get(t.toLowerCase()) ?? []);
  return { types: [...new Set([...(code ? [code] : []), ...named])], collections: tags.filter((t) => !NAMES.has(t.toLowerCase())) };
}
/** Einträge für das Menü mit Anzahl, nie einer ohne Training. */
export function typeOptions(all: readonly Sorted[]) {
  const count = (key: keyof Sorted) => { const n = new Map<string, number>(); for (const s of all) for (const t of s[key]) n.set(t, (n.get(t) ?? 0) + 1); return n; };
  const types = count('types');
  return { types: TYPES.flatMap((t): [string, number][] => (types.has(t) ? [[t, types.get(t)!]] : [])), collections: [...count('collections')].sort(([a], [b]) => a.localeCompare(b, locale, { numeric: true })) };
}
