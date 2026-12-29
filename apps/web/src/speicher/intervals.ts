// Geplante Trainings aus intervals.icu holen und Fahrten dorthin hochladen (Ablauf: uploads.ts). Der Schlüssel liegt in einer eigenen Datei auf diesem Gerät.
// Er geht nur als Anmeldung an intervals.icu, nie in Meldungen, ins Protokoll oder in den Export.
import type { PlannedEvent } from './calendar.ts';
import { log } from './protocol.ts';
import { readDocument, type FileStore } from './store.ts';

/** `path` beginnt hinter der festen Adresse von intervals.icu. Mit `file` wird die FIT-Datei hochgeladen. Ohne Verbindung wirft der Aufruf. */
export type IntervalsCall = (path: string, key: string, file?: Uint8Array) => Promise<{ status: number; text: string }>;
export interface CalendarState {
  /** Name des Kontos bei intervals.icu. */
  name: string;
  problem: 'key' | 'offline' | null;
  /** Letzter Abruf, der geklappt hat. */
  fetchedAt: number | null;
  events: PlannedEvent[];
}

const KEYS = 'schluessel.json', CALENDAR = 'kalender.json';
/** So viele Tage ab heute. Ein Tag davor und danach fängt andere Zeitzonen ab. */
const DAYS = 14, DAY = 86_400_000, TEXT_LIMIT = 500_000, MOST = 100;
/** Lauf, Kraft und anderes bleiben draußen. */
const RIDES = new Set(['Ride', 'VirtualRide', 'GravelRide', 'MountainBikeRide', 'EBikeRide', 'EMountainBikeRide', 'TrackRide', 'Cyclocross', 'Velomobile', 'Handcycle']);

/** `rejected`: intervals.icu will genau diese Anfrage nicht, Wiederholen hilft nicht. */
export class IntervalsError extends Error {
  readonly problem: 'key' | 'offline' | 'rejected';
  constructor(problem: IntervalsError['problem'], message: string) { super(message); this.problem = problem; }
}
/** Nur Zeichen, die der Swift-Teil in Adressen erlaubt. */
const encode = (text: string) => encodeURIComponent(text.replace(/\p{Surrogate}/gu, '')).replace(/[!'()*~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const decode = (base64: string) => { try { return new TextDecoder().decode(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))); } catch { return null; } };

export class Intervals {
  private readonly store: FileStore;
  private readonly call: IntervalsCall;
  private readonly now: () => number;
  private keys: Record<string, string> = {};
  private states: Record<string, CalendarState> = {};
  private readonly running = new Set<string>();
  private readonly listeners = new Set<() => void>();
  constructor(store: FileStore, call: IntervalsCall, now = Date.now) { this.store = store; this.call = call; this.now = now; }

  subscribe = (l: () => void) => { this.listeners.add(l); return () => { this.listeners.delete(l); }; };
  private changed() { this.listeners.forEach((l) => l()); }
  /** `null`: Dieses Profil ist nicht mit intervals.icu verbunden. */
  of(profileId: string): CalendarState | null { return this.states[profileId] ?? null; }
  busy(profileId: string) { return this.running.has(profileId); }

  async load() {
    this.keys = (await readDocument<{ keys: Record<string, string> }>(this.store, KEYS))?.keys ?? {};
    // Der Kalender lässt sich jederzeit neu holen, eine unlesbare Datei hält die App nicht auf
    const saved = await readDocument<{ profiles: Record<string, CalendarState> }>(this.store, CALENDAR).catch(() => null);
    this.states = Object.fromEntries(Object.keys(this.keys).map((id) => [id, saved?.profiles?.[id] ?? { name: '', problem: null, fetchedAt: null, events: [] }]));
  }
  private saveKeys(keys: Record<string, string>) { return this.store.write(KEYS, JSON.stringify({ version: 1, keys })); }
  private async set(profileId: string, next: CalendarState | null) {
    const { [profileId]: _, ...rest } = this.states;
    this.states = next ? { ...rest, [profileId]: next } : rest;
    this.changed();
    await this.store.write(CALENDAR, JSON.stringify({ version: 1, profiles: this.states }));
  }

  /** Prüft den Schlüssel, bevor er gespeichert wird, und holt gleich den Kalender. */
  async connect(profileId: string, key: string) {
    const account = await this.get(key, '/athlete/0') as { name?: unknown } | null, name = typeof account?.name === 'string' ? account.name.trim().slice(0, 100) : '';
    const keys = { ...this.keys, [profileId]: key };
    await this.saveKeys(keys);
    this.keys = keys;
    await this.set(profileId, { name, problem: null, fetchedAt: null, events: [] }); // der bisherige Kalender kann zu einem anderen Konto gehören
    await this.refresh(profileId);
  }
  async disconnect(profileId: string) {
    const { [profileId]: _, ...rest } = this.keys;
    await this.saveKeys(rest);
    this.keys = rest;
    await this.set(profileId, null);
  }
  /** Holt den Kalender. Bei einer Störung bleibt der letzte Stand sichtbar. */
  async refresh(profileId: string) {
    const key = this.keys[profileId];
    if (!key || this.running.has(profileId)) return;
    this.running.add(profileId); this.changed();
    let next: Partial<CalendarState>;
    try { next = { problem: null, fetchedAt: this.now(), events: await this.planned(key) }; } catch (e) {
      if (!(e instanceof IntervalsError)) throw e;
      log(`Kalender: ${e.message}`); next = { problem: e.problem === 'key' ? 'key' : 'offline' };
    } finally { this.running.delete(profileId); this.changed(); }
    const old = this.of(profileId);
    // Wurde der Schlüssel inzwischen ersetzt oder gelöscht, gilt die Antwort nicht mehr
    if (old && this.keys[profileId] === key) await this.set(profileId, { ...old, ...next });
    else if (this.keys[profileId]) await this.refresh(profileId);
  }

  /** Lädt eine Fahrt hoch. `event`: geplantes Training, das damit erledigt ist. */
  async upload(profileId: string, file: Uint8Array, { id, name, event }: { id: string; name: string; event: string | null }): Promise<{ unpaired: boolean }> {
    const key = this.keys[profileId];
    if (!key) throw new IntervalsError('key', 'intervals.icu nimmt den Schlüssel nicht an');
    const path = `/athlete/0/activities?external_id=${encode(id)}&name=${encode(name)}`;
    if (event) {
      try { await this.get(key, `${path}&paired_event_id=${event}`, file); return { unpaired: false }; } catch (e) {
        if (!(e instanceof IntervalsError) || e.problem !== 'rejected') throw e;
      } // vielleicht gibt es das geplante Training dort nicht mehr, die Fahrt soll trotzdem ankommen
    }
    await this.get(key, path, file);
    return { unpaired: event !== null };
  }

  private async get(key: string, path: string, file?: Uint8Array): Promise<unknown> {
    let reply: Awaited<ReturnType<IntervalsCall>>;
    try { reply = await this.call(path, key, file); } catch { throw new IntervalsError('offline', 'intervals.icu ist nicht erreichbar'); }
    const { status, text } = reply;
    // Der Schutz vor der Seite sperrt ebenfalls mit 403. Das sagt nichts über den Schlüssel
    if (status === 401 || (status === 403 && !text.startsWith('error code'))) throw new IntervalsError('key', 'intervals.icu nimmt den Schlüssel nicht an');
    if (status !== 200 && status !== 201) throw new IntervalsError(status >= 400 && status < 500 && status !== 408 && status !== 429 ? 'rejected' : 'offline', `intervals.icu antwortet mit ${status}`);
    try { return JSON.parse(text); } catch { throw new IntervalsError('offline', 'Die Antwort von intervals.icu ist nicht lesbar'); }
  }
  private async planned(key: string): Promise<PlannedEvent[]> {
    const day = (n: number) => new Date(this.now() + n * DAY).toISOString().slice(0, 10);
    const list = await this.get(key, `/athlete/0/events?category=WORKOUT&oldest=${day(-1)}&newest=${day(DAYS + 1)}&ext=mrc`);
    if (!Array.isArray(list)) throw new IntervalsError('offline', 'Die Antwort von intervals.icu ist nicht lesbar');
    return list.flatMap((e: Record<string, unknown> | null) => {
      if (!e || typeof e !== 'object' || !RIDES.has(String(e.type)) || (typeof e.id !== 'number' && typeof e.id !== 'string') || !/^\d{4}-\d\d-\d\d/.test(String(e.start_date_local))) return [];
      const file = typeof e.workout_file_base64 === 'string' && /\.mrc$/i.test(String(e.workout_filename)) ? decode(e.workout_file_base64) : null;
      return [{ id: String(e.id).slice(0, 40), date: String(e.start_date_local).slice(0, 10), name: (typeof e.name === 'string' && e.name.trim().slice(0, 200)) || 'Training', text: file && file.length <= TEXT_LIMIT ? file : null }];
    }).sort((a, b) => a.date.localeCompare(b.date)).slice(0, MOST);
  }
}

const ADDRESS = 'https://intervals.icu/api/v1';
/** Im Browser direkt, am Mac geht die Anfrage über den Swift-Teil. */
export const webIntervals: IntervalsCall = async (path, key, file) => {
  const body = file && new FormData();
  body?.append('file', new Blob([file as Uint8Array<ArrayBuffer>]), 'ride.fit');
  const reply = await fetch(ADDRESS + path, { method: body ? 'POST' : 'GET', body, credentials: 'omit', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(file ? 60_000 : 20_000), headers: { authorization: `Basic ${btoa(`API_KEY:${key}`)}` } });
  return { status: reply.status, text: await reply.text() };
};
