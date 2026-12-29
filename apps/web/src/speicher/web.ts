// Speichern im Browser. Am Mac macht das der Swift-Teil.
import type { FileStore } from './store.ts';

const STORE = 'stuecke';
/** Eine Datei besteht aus Stücken `[Name, Nummer]`. So schreibt das Anhängen nur die neuen Zeilen und nicht jede Sekunde die ganze Fahrt. */
type Key = [name: string, part: number];
/** Alle Stücke einer Datei: Eine Liste sortiert IndexedDB hinter jede Zahl. */
const pieces = (name: string) => IDBKeyRange.bound([name], [name, []]);
const inFolder = (folder: string) => IDBKeyRange.bound([`${folder}/`], [`${folder}/\uffff`]);
const result = <T>(request: IDBRequest<T>) => new Promise<T>((done, fail) => { request.onsuccess = () => done(request.result); request.onerror = () => fail(request.error ?? new Error('Speicher nicht lesbar')); });

export class WebStore implements FileStore {
  private readonly name: string;
  private db: Promise<IDBDatabase> | null = null;
  constructor(name = 'cycle-smart') { this.name = name; }

  private open() {
    return this.db ??= new Promise<IDBDatabase>((done, fail) => {
      const request = indexedDB.open(this.name, 1);
      request.onupgradeneeded = () => { request.result.createObjectStore(STORE); };
      request.onsuccess = () => {
        const db = request.result;
        db.onclose = () => { this.db = null; };
        db.onversionchange = () => { db.close(); this.db = null; };
        done(db);
      };
      request.onerror = () => { this.db = null; fail(request.error ?? new Error('Der Browser erlaubt kein Speichern')); };
    });
  }
  /** Fertig ist erst, wenn der Browser den ganzen Vorgang abgeschlossen hat. Bricht er ab, bleibt der alte Stand. */
  private async run<T>(mode: IDBTransactionMode, work: (files: IDBObjectStore) => Promise<T>): Promise<T> {
    const start = async () => (await this.open()).transaction(STORE, mode, { durability: 'strict' });
    // iOS trennt den Speicher gelegentlich, während die Seite im Hintergrund liegt. Dann ist noch nichts geschrieben
    const transaction = await start().catch(() => { this.db = null; return start(); });
    const finished = new Promise<void>((done, fail) => {
      const failed = () => fail(transaction.error ?? new Error('Speichern abgebrochen'));
      transaction.oncomplete = () => done(); transaction.onabort = failed; transaction.onerror = failed;
    });
    try {
      const [value] = await Promise.all([work(transaction.objectStore(STORE)), finished]);
      return value;
    } catch (e) {
      try { transaction.abort(); } catch { /* schon beendet */ }
      if (e instanceof DOMException && e.name === 'UnknownError') this.db = null;
      throw e;
    }
  }

  read(name: string) { return this.run('readonly', async (files) => { const all = await result<string[]>(files.getAll(pieces(name))); return all.length ? all.join('') : null; }); }
  write(name: string, text: string) { return this.run('readwrite', async (files) => { files.delete(pieces(name)); files.put(text, [name, 0]); }); }
  append(name: string, text: string) {
    return this.run('readwrite', async (files) => {
      const last = await result(files.openCursor(pieces(name), 'prev')), old = last?.value as string | undefined;
      files.put((old && !old.endsWith('\n') ? '\n' : '') + text, [name, last ? (last.key as Key)[1] + 1 : 0]);
    });
  }
  remove(name: string) { return this.run('readwrite', async (files) => { files.delete(pieces(name)); }); }
  names(folder: string) {
    return this.run('readonly', async (files) => [...new Set((await result(files.getAllKeys(inFolder(folder)))).map((k) => (k as Key)[0].slice(folder.length + 1)))]);
  }
  readAll(folder: string, ending: string) {
    return this.run('readonly', async (files) => {
      const [keys, texts] = await Promise.all([result(files.getAllKeys(inFolder(folder))), result<string[]>(files.getAll(inFolder(folder)))]), all = new Map<string, string>();
      keys.forEach((k, i) => { const name = (k as Key)[0].slice(folder.length + 1); if (name.endsWith(ending)) all.set(name, (all.get(name) ?? '') + texts[i]!); });
      return [...all].map(([name, text]) => ({ name, text }));
    });
  }
}

/** Name des Geräts für Texte. iPads geben sich seit iPadOS 13 als Mac aus, haben aber einen Touchscreen. */
export function browserDevice(agent: string, touchPoints: number) {
  if (/iPhone/.test(agent)) return 'iPhone';
  if (/iPad/.test(agent) || (/Macintosh/.test(agent) && touchPoints > 1)) return 'iPad';
  return /Android/.test(agent) ? 'Android-Gerät' : 'Browser';
}
