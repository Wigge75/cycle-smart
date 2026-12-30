// Fahrten zu intervals.icu hochladen. Der Stand je Fahrt liegt in uploads.json, was noch wartet, holt die App nach.
// Doppelt schicken schadet nicht: intervals.icu erkennt dieselbe Datei, und dieselbe Fahrt ergibt immer dieselbe Datei.
import { fitFile, FREE_RIDE, type Journal } from '@cycling/core';
import { IntervalsError, type Intervals } from './intervals.ts';
import { log } from './protocol.ts';
import { readDocument, type FileStore } from './store.ts';

export interface Upload {
  profileId: string;
  /** `waiting`: wird von selbst weiter versucht. `failed`: nur noch auf Knopfdruck. */
  state: 'waiting' | 'failed' | 'done';
  /** Grund, falls es zuletzt nicht geklappt hat. */
  why: string | null;
  /** Hochgeladen, aber ohne das geplante Training, etwa weil es dort gelöscht wurde. */
  unpaired: boolean;
}
const FILE = 'uploads.json';
/** Nummer des geplanten Trainings, wenn die Fahrt aus dem Kalender kommt. */
export const plannedEvent = ({ head }: Pick<Journal, 'head'>) => /^intervals-(\d{1,10})$/.exec(head.workout?.id ?? '')?.[1] ?? null;

export class Uploads {
  private readonly store: FileStore;
  private readonly intervals: Pick<Intervals, 'of' | 'upload'>;
  private readonly read: (id: string) => Promise<Journal | null>;
  private readonly nameOf: (name: string) => string;
  private all: Record<string, Upload> = {};
  private current: string | null = null;
  private flushing = false;
  private readonly tried = new Set<string>();
  /** Gelöschte Fahrten. Ein Versuch, der gerade läuft, trägt sie nicht wieder ein. */
  private readonly removed = new Set<string>();
  private readonly listeners = new Set<() => void>();
  constructor(store: FileStore, intervals: Pick<Intervals, 'of' | 'upload'>, read: (id: string) => Promise<Journal | null>, nameOf = (name: string) => name) {
    this.store = store; this.intervals = intervals; this.read = read; this.nameOf = nameOf;
  }

  subscribe = (l: () => void) => { this.listeners.add(l); return () => { this.listeners.delete(l); }; };
  private changed() { this.listeners.forEach((l) => l()); }
  of(rideId: string): Upload | null { return this.all[rideId] ?? null; }
  busy(rideId: string) { return this.current === rideId; }

  async load() { this.all = (await readDocument<{ rides: Record<string, Upload> }>(this.store, FILE))?.rides ?? {}; }
  private async save(all: Record<string, Upload>) {
    this.all = all; this.changed();
    await this.store.write(FILE, JSON.stringify({ version: 1, rides: all }));
  }

  /** Merkt die Fahrt vor und versucht es gleich. */
  async send(rideId: string, profileId: string) {
    this.tried.delete(rideId); this.removed.delete(rideId);
    await this.save({ ...this.all, [rideId]: { profileId, state: 'waiting', why: null, unpaired: false } });
    await this.flush();
  }
  /** Vergisst, was für dieses Profil noch wartet. */
  async forget(profileId: string) {
    const kept = Object.entries(this.all).filter(([, u]) => u.profileId !== profileId || u.state === 'done');
    if (kept.length < Object.keys(this.all).length) await this.save(Object.fromEntries(kept));
  }
  /** Vergisst eine gelöschte Fahrt. Was schon angekommen ist, bleibt bei intervals.icu. */
  async remove(rideId: string) {
    this.removed.add(rideId);
    if (!this.all[rideId]) return;
    const { [rideId]: _, ...rest } = this.all;
    await this.save(rest);
  }
  /** Versucht alles Wartende einmal, der Reihe nach. */
  async flush() {
    if (this.flushing) return; // die laufende Runde nimmt neue Fahrten mit
    this.flushing = true; this.tried.clear();
    try {
      for (;;) {
        const next = Object.entries(this.all).find(([id, u]) => u.state === 'waiting' && !this.tried.has(id) && this.intervals.of(u.profileId));
        if (!next) break;
        this.tried.add(next[0]);
        await this.one(...next);
      }
    } finally { this.flushing = false; }
  }
  private async one(id: string, { profileId }: Upload) {
    let result: Upload;
    this.current = id; this.changed();
    try {
      const journal = await this.read(id);
      if (!journal) throw new Error('Die Datei ist leer oder beschädigt');
      const { unpaired } = await this.intervals.upload(profileId, fitFile(journal), { id, name: this.nameOf(journal.head.workout?.name ?? FREE_RIDE), event: plannedEvent(journal) });
      result = { profileId, state: 'done', why: null, unpaired };
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      log(`Hochladen: ${why}`);
      // Netz und Schlüssel können sich bessern, eine abgelehnte oder unlesbare Fahrt nicht
      result = { profileId, state: e instanceof IntervalsError && e.problem !== 'rejected' ? 'waiting' : 'failed', why, unpaired: false };
    } finally { this.current = null; this.changed(); }
    if (this.removed.has(id)) return;
    // Wurde der Upload inzwischen abgeschaltet, zählt nur noch, was schon angekommen ist
    if (result.state === 'done' || this.all[id]) await this.save({ ...this.all, [id]: result });
  }
}
