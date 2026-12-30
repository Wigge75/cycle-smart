// Selbst geladene Trainings auf dem Gerät, eine Datei je Training: trainings/<Kennung>.json.
// Jedes merkt sich, zu welchen Profilen es gehört. So bekommt ein weiteres Profil auf demselben Mac nicht die Bibliothek der anderen.
import { fileTitle, mrcId, parseMrc } from '@cycling/core';
import type { FileStore } from './store.ts';

export const OWN = 'Eigene';
/** Ein Training, wie es zwischen Geräten wandert. `title` `null`: Der Dateiname ist der Titel, nicht die DESCRIPTION. Dort steht oft der Aufbau. */
export interface SyncedWorkout { id: string; fileName: string; text: string; title: string | null; tags: string[]; changedAt: number }
export interface StoredWorkout extends SyncedWorkout { profiles: string[] }
/** Eine gewählte Datei. `path`: Ordner innerhalb der Auswahl, daraus werden Schlagworte. */
export interface ChosenFile { name: string; path: string; text: () => Promise<string> }
export interface ImportResult {
  added: string[];
  known: number;
  failed: { name: string; why: string }[];
  /** Schon vorhandene Trainings, deren Datei jetzt einen anderen Titel trägt. */
  renamed: { id: string; fileName: string; text: string }[];
}

const FOLDER = 'trainings', TEXT_LIMIT = 500_000, TAG_LIMIT = 20;
export const parseStored = (w: Pick<StoredWorkout, 'id' | 'fileName' | 'text' | 'title'>) => { const workout = parseMrc(w.text, { id: w.id, fileName: w.fileName, type: OWN }); return { ...workout, name: w.title ?? (fileTitle(w.fileName) || workout.name) }; };
export const cleanTags = (tags: string[]) => {
  const seen = new Map<string, string>();
  for (const t of tags) { const tag = t.trim().replace(/\s+/g, ' ').slice(0, 60); if (tag && !seen.has(tag.toLowerCase())) seen.set(tag.toLowerCase(), tag); }
  return [...seen.values()].slice(0, TAG_LIMIT);
};
const SP = /_SP\d+(?=(?:_\d+)?\.mrc$)/i;

export class WorkoutStore {
  private readonly store: FileStore;
  private readonly now: () => number;
  private readonly all = new Map<string, StoredWorkout>();
  private readonly listeners = new Set<() => void>();
  /** Steigt mit jeder Änderung. */
  version = 0;
  /** Kommt vor dem Löschen, mit der Uhrzeit für jedes Training. Ein Abgleich merkt sich hier, was er weitergeben muss. */
  beforeRemove: ((profileId: string, removed: { id: string; changedAt: number }[]) => Promise<void>) | null = null;
  constructor(store: FileStore, now = Date.now) { this.store = store; this.now = now; }

  subscribe = (l: () => void) => { this.listeners.add(l); return () => { this.listeners.delete(l); }; };
  private changed() { this.version++; this.listeners.forEach((l) => l()); }
  get(id: string) { return this.all.get(id) ?? null; }
  of(profileId: string) { return [...this.all.values()].filter((w) => w.profiles.includes(profileId)); }

  /** `profileIds`: Trainings ohne Angabe gehören allen Profilen, die es jetzt gibt. Unlesbare Dateien bleiben liegen. */
  async load(profileIds: string[]) {
    for (const { name, text } of await this.store.readAll(FOLDER, '.json')) {
      try {
        const id = name.slice(0, -5), old = JSON.parse(text) as Partial<StoredWorkout> & { fileName: string; text: string };
        parseStored({ id, fileName: old.fileName, text: old.text, title: null });
        const w = { id, fileName: old.fileName, text: old.text, title: old.title ?? null, tags: old.tags ?? [], changedAt: old.changedAt ?? 1, profiles: old.profiles ?? profileIds };
        this.all.set(id, w);
        if (!old.profiles && profileIds.length) await this.write(w);
      } catch { /* nicht lesbar */ }
    }
    this.changed();
  }
  private async write(w: StoredWorkout) {
    const { id, ...rest } = w;
    await this.store.write(`${FOLDER}/${id}.json`, JSON.stringify({ version: 1, ...rest }));
    this.all.set(id, w);
  }

  /** Lädt Dateien für ein Profil. Gleicher Inhalt entsteht nur einmal, neue Ordner kommen als Schlagworte dazu. */
  async import(files: ChosenFile[], profileId: string): Promise<ImportResult> {
    const result: ImportResult = { added: [], known: 0, failed: [], renamed: [] }, seen = new Set<string>();
    // Der gewählte Ordner selbst zählt nur, wenn es keine Unterordner gibt
    const depth = files.some((f) => f.path.split('/').length > 2) ? 1 : 0;
    try {
      for (const file of files) {
        try {
          if (!/\.mrc$/i.test(file.name)) throw new Error('Keine MRC-Datei');
          const text = await file.text();
          if (text.length > TEXT_LIMIT) throw new Error('Die Datei ist zu groß');
          const id = mrcId(text), name = parseStored({ id, fileName: file.name, text, title: null }).name;
          const old = this.all.get(id), mine = old?.profiles.includes(profileId), first = !seen.has(id);
          const tags = cleanTags([...(old?.tags ?? []), ...file.path.split('/').slice(depth, -1)]);
          seen.add(id);
          if (old && mine && first && !result.added.includes(id) && parseStored(old).name !== name) result.renamed.push({ id, fileName: file.name, text });
          if (old && mine) result.known++; else result.added.push(id);
          if (!old) await this.write({ id, fileName: file.name, text, title: null, tags, changedAt: this.now(), profiles: [profileId] });
          else if (!mine || tags.length !== old.tags.length) await this.write({ ...old, tags, changedAt: this.now(), profiles: mine ? old.profiles : [...old.profiles, profileId] });
        } catch (e) { result.failed.push({ name: file.name, why: e instanceof Error ? e.message : String(e) }); }
      }
    } finally { this.changed(); }
    return result;
  }
  /** Übernimmt die Titel neu geladener Dateien. Fehlt dort der SP-Wert, bleibt der bisherige, sonst stimmte die Intensität nicht mehr. */
  async applyNames(renamed: ImportResult['renamed']) {
    try {
      for (const { id, fileName, text } of renamed) {
        const old = this.all.get(id), sp = old && SP.exec(old.fileName)?.[0];
        if (old) await this.write({ ...old, text, title: null, fileName: sp && !SP.test(fileName) ? fileName.replace(/\.mrc$/i, `${sp}.mrc`) : fileName, changedAt: this.now() });
      }
    } finally { this.changed(); }
  }
  /** Titel und Schlagworte von Hand. Die Datei selbst bleibt, wie sie ist. */
  async edit(id: string, title: string, tags: string[]) {
    const old = this.all.get(id);
    if (!old) return;
    const name = title.trim().slice(0, 200), own = !name || name === parseStored({ ...old, title: null }).name ? null : name;
    await this.write({ ...old, title: own, tags: cleanTags(tags), changedAt: this.now() });
    this.changed();
  }
  /** Löscht Trainings für ein Profil. */
  async remove(ids: string[], profileId: string) {
    const mine = ids.map((id) => this.all.get(id)).filter((w) => w?.profiles.includes(profileId)) as StoredWorkout[];
    if (!mine.length) return;
    await this.beforeRemove?.(profileId, mine.map((w) => ({ id: w.id, changedAt: Math.max(this.now(), w.changedAt + 1) })));
    await this.drop(mine.map((w) => w.id), profileId);
  }
  /** Nimmt Trainings aus der Bibliothek eines Profils, ohne `beforeRemove`. Die Datei verschwindet erst, wenn kein anderes Profil sie hat. */
  async drop(ids: string[], profileId: string) {
    try {
      for (const id of ids) {
        const w = this.all.get(id);
        if (!w?.profiles.includes(profileId)) continue;
        const profiles = w.profiles.filter((p) => p !== profileId);
        if (profiles.length) await this.write({ ...w, profiles });
        else { await this.store.remove(`${FOLDER}/${id}.json`); this.all.delete(id); }
      }
    } finally { this.changed(); }
  }
  /** Trainings von einem anderen Gerät, die neuere Fassung gilt. Nur eine Kennung heißt: Der Inhalt ist schon hier und gehört jetzt auch zu diesem Profil. */
  async receive(profileId: string, list: (SyncedWorkout | string)[]) {
    if (!list.length) return;
    try {
      for (const item of list) {
        const id = typeof item === 'string' ? item : item.id, old = this.all.get(id), profiles = [...new Set([...(old?.profiles ?? []), profileId])];
        if (typeof item !== 'string' && (mrcId(item.text) !== id || !/^eigen-[0-9a-f]{16}$/.test(id))) continue;
        const base = typeof item === 'string' || (old && old.changedAt >= item.changedAt) ? old : item;
        if (base) await this.write({ id, fileName: base.fileName, text: base.text, title: base.title, tags: base.tags, changedAt: base.changedAt, profiles });
      }
    } finally { this.changed(); }
  }
  /** Die Gegenseite kürzt Uhrzeiten aus der Zukunft. Ohne diese Übernahme schickte die App dieselbe Änderung immer wieder. */
  async confirm(saved: { id: string; changedAt: number }[], sent: SyncedWorkout[]) {
    for (const { id, changedAt } of saved) {
      const w = this.all.get(id);
      if (w && changedAt < w.changedAt && w.changedAt === sent.find((s) => s.id === id)?.changedAt) await this.write({ ...w, changedAt });
    }
  }
}
