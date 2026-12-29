// Dateien der App. In der Mac-App liegen sie in ~/Library/Application Support/Cycle Smart,
// im Demo-Modus nur im Arbeitsspeicher. Im Browser: web.ts.

export interface FileStore {
  read(name: string): Promise<string | null>;
  /** Ersetzt die Datei in einem Schritt: Entweder steht der alte oder der neue Inhalt da. */
  write(name: string, text: string): Promise<void>;
  /** Hängt ganze Zeilen an und ist erst fertig, wenn sie auf der Festplatte sind. */
  append(name: string, text: string): Promise<void>;
  remove(name: string): Promise<void>;
  names(folder: string): Promise<string[]>;
  /** Alle Dateien eines Ordners mit dieser Endung. */
  readAll(folder: string, ending: string): Promise<{ name: string; text: string }[]>;
}

export class MemoryStore implements FileStore {
  readonly files = new Map<string, string>();
  async read(name: string) { return this.files.get(name) ?? null; }
  async write(name: string, text: string) { this.files.set(name, text); }
  async append(name: string, text: string) {
    const old = this.files.get(name) ?? '';
    this.files.set(name, old + (old && !old.endsWith('\n') ? '\n' : '') + text);
  }
  async remove(name: string) { this.files.delete(name); }
  async names(folder: string) { return [...this.files.keys()].filter((n) => n.startsWith(`${folder}/`)).map((n) => n.slice(folder.length + 1)); }
  async readAll(folder: string, ending: string) {
    return (await this.names(folder)).filter((n) => n.endsWith(ending)).map((name) => ({ name, text: this.files.get(`${folder}/${name}`)! }));
  }
}

export class NativeStore implements FileStore {
  private readonly call: (op: string, args: Record<string, unknown>) => Promise<unknown>;
  constructor(call: (op: string, args: Record<string, unknown>) => Promise<unknown>) { this.call = call; }
  async read(name: string) { return ((await this.call('fileRead', { name })) as { text: string | null }).text ?? null; }
  async write(name: string, text: string) { await this.call('fileWrite', { name, text }); }
  async append(name: string, text: string) { await this.call('fileAppend', { name, text }); }
  async remove(name: string) { await this.call('fileRemove', { name }); }
  async names(folder: string) { return (await this.call('fileNames', { name: folder })) as string[]; }
  async readAll(folder: string, ending: string) { return (await this.call('fileReadAll', { name: folder, ending })) as { name: string; text: string }[]; }
}

/** Liest ein JSON-Dokument. Ist es beschädigt, wird es beiseitegelegt statt überschrieben. */
export async function readDocument<T>(store: FileStore, name: string): Promise<T | null> {
  const text = await store.read(name);
  if (text === null) return null;
  try { return JSON.parse(text) as T; } catch { await store.write(`${name}.defekt`, text); return null; }
}
