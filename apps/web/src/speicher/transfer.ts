// Alle Daten in einer Datei: Profile, eigene Trainings und beendete Fahrten. Gepackte Textdatei, je Zeile eine Datei der App.
// Die letzte Zeile nennt die Anzahl, daran erkennt der Import eine abgeschnittene Datei.
// Nicht enthalten: Schlüssel für intervals.icu und bekannte Geräte, denn deren Kennungen gelten nur auf einem Mac.
import { mrcId, NewerVersionError, readJournal } from '@cycling/core';
import type { Profile } from '../app/profiles.ts';
import { zusatz } from '../app/zusatz.ts';
import { readDocument, type FileStore } from './store.ts';
import { parseStored } from './workouts.ts';

const FORMAT = 'cycle-smart', VERSION = 1;
const RIDE = /^fahrten\/[A-Za-z0-9_-]+\.jsonl$/, WORKOUT = /^trainings\/eigen-[0-9a-f]{16}\.json$/, PROFILES = 'profile.json';
interface Line { name: string; text: string }
interface ProfileFile { version: 1; profiles: Profile[] }

export interface ExportResult { bytes: Uint8Array; rides: number; workouts: number; skipped: number }
export interface ImportResult { profiles: number; rides: number; workouts: number; known: number; failed: number }

const through = async (parts: Iterable<string> | AsyncIterable<string> | Uint8Array, stream: CompressionStream | DecompressionStream) => {
  const writer = stream.writable.getWriter(), result = new Response(stream.readable).arrayBuffer();
  const feed = async () => {
    if (parts instanceof Uint8Array) await writer.write(parts as Uint8Array<ArrayBuffer>);
    else { const encoder = new TextEncoder(); for await (const p of parts) await writer.write(encoder.encode(p)); }
    await writer.close();
  };
  const [bytes] = await Promise.all([result, feed()]);
  return new Uint8Array(bytes);
};
const readable = (text: string, id?: string) => {
  try { const j = readJournal(text); return j && j.endedAt !== null && j.points.length && (!id || j.head.id === id) ? j : null; } catch (e) { if (e instanceof NewerVersionError) return null; throw e; }
};
const idOf = (name: string) => name.slice(name.indexOf('/') + 1).replace(/\.jsonl?$/, '');

export async function exportAll(store: FileStore, now = Date.now()): Promise<ExportResult> {
  let rides = 0, workouts = 0, skipped = 0;
  async function* lines() {
    yield `${JSON.stringify({ format: FORMAT, version: VERSION, createdAt: now })}\n`;
    let count = 0;
    const line = (l: Line) => { count++; return `${JSON.stringify(l)}\n`; };
    const profiles = await store.read(PROFILES);
    if (profiles) yield line({ name: PROFILES, text: profiles });
    for (const file of (await store.names('trainings')).sort()) {
      const name = `trainings/${file}`, text = WORKOUT.test(name) ? await store.read(name) : null;
      if (text) { workouts++; yield line({ name, text }); }
    }
    for (const file of (await store.names('fahrten')).filter((n) => n.endsWith('.jsonl')).sort()) {
      const name = `fahrten/${file}`, text = await store.read(name);
      if (text && RIDE.test(name) && readable(text)) { rides++; yield line({ name, text }); } else skipped++;
    }
    yield `${JSON.stringify({ end: count })}\n`;
  }
  const bytes = await through(lines(), new CompressionStream('gzip'));
  return { bytes, rides, workouts, skipped };
}
export const exportName = (now = new Date()) => `${zusatz.name} ${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}.json.gz`;

/** Liest und prüft die ganze Datei, bevor sich etwas ändert. */
async function unpack(bytes: Uint8Array): Promise<Line[]> {
  let text: string;
  try { text = new TextDecoder().decode(await through(bytes, new DecompressionStream('gzip'))); } catch { throw new Error('Die Datei ist beschädigt oder kein Export von Cycle Smart'); }
  let all: unknown[];
  try { all = text.trimEnd().split('\n').map((l) => JSON.parse(l) as unknown); } catch { throw new Error('Die Datei ist beschädigt oder kein Export von Cycle Smart'); }
  const head = all.shift() as { format?: string; version?: number } | null, end = all.pop() as { end?: number } | undefined;
  if (head?.format !== FORMAT) throw new Error('Das ist kein Export von Cycle Smart');
  if (typeof head.version !== 'number' || head.version > VERSION) throw new Error('Die Datei stammt aus einer neueren Version von Cycle Smart');
  const lines = all as Line[];
  if (end?.end !== lines.length || !lines.every((l) => typeof l?.name === 'string' && typeof l.text === 'string')) throw new Error('Die Datei ist unvollständig');
  return lines;
}
const isProfile = (p: Partial<Profile> | null): p is Profile => !!p && typeof p.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(p.id) && typeof p.name === 'string' && !!p.name.trim()
  && [p.ftp, p.maxHeartRate, p.weight, p.maxWatts].every((n) => typeof n === 'number' && n > 0 && n <= 2000)
  && (p.pulseStarts === null || (Array.isArray(p.pulseStarts) && p.pulseStarts.length === 4 && p.pulseStarts.every((n) => typeof n === 'number')))
  && (p.favorites === undefined || (Array.isArray(p.favorites) && p.favorites.every((x) => typeof x === 'string')));

/** Ergänzt, was hier fehlt. Vorhandene Profile, Trainings und Fahrten bleiben, wie sie sind. */
export async function importAll(store: FileStore, bytes: Uint8Array): Promise<ImportResult> {
  const lines = await unpack(bytes), result: ImportResult = { profiles: 0, rides: 0, workouts: 0, known: 0, failed: 0 };
  const here = new Set([...(await store.names('fahrten')).map((n) => `fahrten/${n}`), ...(await store.names('trainings')).map((n) => `trainings/${n}`)]);
  for (const { name, text } of lines) {
    if (RIDE.test(name)) {
      if (here.has(name)) result.known++;
      else if (!readable(text, idOf(name))) result.failed++;
      else { await store.write(name, text); result.rides++; } // die Kurzfassung erzeugt die App beim Laden
    } else if (WORKOUT.test(name)) {
      let next: { fileName: string; text: string; profiles?: string[] };
      try { next = JSON.parse(text) as typeof next; parseStored({ id: idOf(name), fileName: next.fileName, text: next.text, title: null }); if (mrcId(next.text) !== idOf(name)) throw new Error('passt nicht'); } catch { result.failed++; continue; }
      const old = here.has(name) ? await readDocument<typeof next>(store, name) : null;
      if (!old) { await store.write(name, text); result.workouts++; continue; }
      result.known++;
      // Dasselbe Training kann hier zu einem anderen Profil gehören
      const profiles = [...new Set([...(old.profiles ?? []), ...(next.profiles ?? [])])];
      if (old.profiles && profiles.length > old.profiles.length) await store.write(name, JSON.stringify({ ...old, profiles }));
    } else if (name === PROFILES) {
      let sent: unknown[] = [];
      try { sent = (JSON.parse(text) as ProfileFile).profiles; } catch { /* zählt unten nicht */ }
      if (!Array.isArray(sent)) { result.failed++; continue; }
      const mine = (await readDocument<ProfileFile>(store, PROFILES))?.profiles ?? [], added: Profile[] = [];
      for (const p of sent as Partial<Profile>[]) {
        if (!isProfile(p)) result.failed++;
        else if ([...mine, ...added].some((m) => m.id === p.id)) result.known++;
        else added.push(p);
      }
      if (added.length) await store.write(PROFILES, JSON.stringify({ version: 1, profiles: [...mine, ...added] } satisfies ProfileFile));
      result.profiles += added.length;
    } else result.failed++;
  }
  return result;
}
