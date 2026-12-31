// Fahrten auf dem Gerät: eine Datei je Fahrt, in die jede Sekunde angehängt wird, und eine Kurzfassung nach dem Ende.
//   fahrten/<id>.jsonl  alles, was gefahren wurde (maßgeblich)
//   fahrten/<id>.json   Kurzfassung für die Liste, fehlt bei offenen Fahrten
import { NewerVersionError, readJournal, summarize, writeLine, type BeltEntry, type Journal, type JournalLine, type LogEntry, type Ride, type RideHead, type RideSummary } from '@cycling/core';
import type { FileStore } from './store.ts';

const FOLDER = 'fahrten';
const journalName = (id: string) => `${FOLDER}/${id}.jsonl`;
const summaryName = (id: string) => `${FOLDER}/${id}.json`;

export interface ArchiveContent {
  /** Beendete Fahrten, neueste zuerst. */
  finished: RideSummary[];
  /** Nicht beendete Fahrten, neueste zuerst. */
  open: Journal[];
  /** Dateien, die sich nicht lesen ließen. Sie bleiben unverändert liegen. */
  unreadable: string[];
}

export class RideArchive {
  private readonly store: FileStore;
  constructor(store: FileStore) { this.store = store; }

  async load(): Promise<ArchiveContent> {
    const finished: RideSummary[] = [], open: Journal[] = [], unreadable: string[] = [];
    const journals = new Set((await this.store.names(FOLDER)).filter((n) => n.endsWith('.jsonl')).map((n) => n.slice(0, -6)));
    for (const { text } of await this.store.readAll(FOLDER, '.json')) {
      try { const s = JSON.parse(text) as RideSummary; if (s.id && typeof s.meters === 'number') { finished.push(s); journals.delete(s.id); } } catch { /* wird unten aus der Fahrt neu erzeugt */ }
    }
    for (const id of journals) {
      try {
        const journal = readJournal((await this.store.read(journalName(id))) ?? '');
        if (!journal) { unreadable.push(id); continue; }
        if (journal.endedAt === null) open.push(journal);
        else finished.push(await this.writeSummary(journal)); // beendet, aber vor der Kurzfassung unterbrochen
      } catch (e) { if (!(e instanceof NewerVersionError)) throw e; unreadable.push(id); }
    }
    finished.sort((a, b) => b.startedAt - a.startedAt);
    open.sort((a, b) => b.head.startedAt - a.head.startedAt);
    return { finished, open: open.filter((j) => j.points.length), unreadable };
  }

  async read(id: string) { return readJournal((await this.store.read(journalName(id))) ?? ''); }
  record(head: () => RideHead, before: LogEntry[] = []) { return new RideRecorder(this.store, head, before, null); }
  resume(journal: Journal, before: LogEntry[] = []) { return new RideRecorder(this.store, () => journal.head, before, journal); }

  /** Beendet eine offene Fahrt, ohne sie fortzusetzen. */
  async finishOpen(journal: Journal, now: number): Promise<Journal> {
    await this.store.append(journalName(journal.head.id), writeLine({ type: 'end', at: now }));
    const finished = { ...journal, endedAt: now };
    await this.writeSummary(finished);
    return finished;
  }
  /** Liegt die Fahrt schon hier, auch offen oder unlesbar? */
  async has(id: string) { return (await this.store.names(FOLDER)).includes(`${id}.jsonl`); }
  /** Legt eine Fahrt von einem anderen Gerät ab, unverändert. Eine vorhandene wird nie überschrieben, dann ist die Antwort `null`. */
  async receive(id: string, riderId: string, text: string): Promise<RideSummary | null> {
    const journal = readJournal(text);
    // Ohne die letzte Zeile ist sie abgeschnitten: Weitergegeben werden nur beendete Fahrten
    if (!journal || journal.endedAt === null || journal.head.id !== id || journal.head.rider.id !== riderId) throw new Error('Die Fahrt kam nicht vollständig an');
    if (await this.has(id)) return null;
    await this.store.write(journalName(id), text);
    return this.writeSummary(journal);
  }
  async discard(id: string) { await this.store.remove(journalName(id)); }
  /** Löscht eine beendete Fahrt. Die Kurzfassung zuerst: Bricht es dazwischen ab, ist die Fahrt beim nächsten Start wieder ganz da. */
  async remove(id: string) { await this.store.remove(summaryName(id)); await this.store.remove(journalName(id)); }

  private async writeSummary(journal: Journal) {
    const summary = summarize(journal);
    await this.store.write(summaryName(summary.id), JSON.stringify(summary));
    return summary;
  }
}

/** Schreibt eine laufende Fahrt mit. Vor dem ersten Datenpunkt entsteht keine Datei. */
export class RideRecorder {
  /** Grund, falls gerade nicht gespeichert werden kann. Die Zeilen bleiben im Speicher und werden nachgeholt. */
  problem: string | null = null;
  /** So viele Sekunden sind sicher auf der Festplatte. */
  savedSeconds: number;
  private readonly store: FileStore;
  private readonly makeHead: () => RideHead;
  private head: RideHead | null;
  private lines: JournalLine[] = [];
  private written: number;
  private stateKey = '';
  private status = '';
  private writing: Promise<void> | null = null;
  private closed = false;

  constructor(store: FileStore, head: () => RideHead, before: LogEntry[], resumed: Journal | null) {
    this.store = store; this.makeHead = head;
    this.head = resumed?.head ?? null;
    this.written = this.savedSeconds = resumed?.points.length ?? 0;
    this.lines = before.map((e) => ({ type: 'log', ...e }));
  }

  log(entry: LogEntry) {
    if (this.closed) return;
    this.lines.push({ type: 'log', ...entry });
    if (this.head) void this.flush(); // während eines Abbruchs kommen keine neuen Sekunden
  }

  /** Meldung des Brustgurts. Sie geht mit der nächsten Sekunde auf die Festplatte, in Pausen mit dem nächsten `update`. */
  belt(entry: BeltEntry) { if (!this.closed && this.head) this.lines.push({ type: 'belt', ...entry }); }

  /** Nach jeder Änderung der Fahrt aufrufen. Schreibt, sobald eine neue Sekunde fertig ist. */
  update(ride: Ride) {
    if (this.closed) return;
    const status = ride.running ? 'läuft' : ride.has('away') ? 'hält an, App im Hintergrund' : ride.has('lost') ? 'hält an, Trainer getrennt' : ride.has('user') ? 'Pause' : ride.has('auto') ? 'automatische Pause' : ride.done ? 'Training geschafft' : '';
    if (status && status !== this.status) { this.status = status; this.log({ at: Date.now(), text: `Fahrt: ${status}` }); }
    const { points } = ride;
    if (!points.length) return;
    if (!this.head) { this.head = this.makeHead(); this.lines.unshift({ type: 'head', ...this.head }); }
    const { state } = ride, key = [state.intensity, state.freeWatts, state.extended, state.steps.length].join();
    const fresh = points.length > this.written;
    for (; this.written < points.length; this.written++) this.lines.push({ type: 'point', ...points[this.written]! });
    if (key !== this.stateKey) { this.stateKey = key; this.lines.push({ type: 'state', ...structuredClone(state) }); }
    else if (!fresh && (ride.running || !this.lines.length)) return;
    void this.flush();
  }

  /** Alles schreiben, was noch aussteht. Scheitert es, bleiben die Zeilen stehen und kommen beim nächsten Mal mit. */
  flush(): Promise<void> {
    return (this.writing ??= this.write().finally(() => { this.writing = null; }));
  }
  private async write() {
    // Was während des Schreibens dazukommt, folgt sofort in der nächsten Runde
    while (this.head && this.lines.length) {
      const batch = this.lines.splice(0);
      try {
        await this.store.append(journalName(this.head.id), batch.map(writeLine).join(''));
        this.problem = null;
        for (const l of batch) if (l.type === 'point') this.savedSeconds = l.t;
      } catch (e) {
        this.lines.unshift(...batch);
        this.problem = e instanceof Error ? e.message : String(e);
        return;
      }
    }
  }
  private async flushAll() {
    await this.writing;
    await this.flush();
    if (this.problem) throw new Error(this.problem);
  }

  /** Beendet und speichert die Fahrt. Wirft, wenn das Schreiben scheitert; dann geht nichts verloren. */
  async finish(ride: Ride, now: number): Promise<Journal> {
    this.update(ride);
    await this.flushAll();
    const journal = readJournal((await this.store.read(journalName(this.head!.id))) ?? '');
    if (!journal || journal.points.length < ride.points.length) throw new Error('Die gespeicherte Fahrt ist unvollständig');
    const finished = await new RideArchive(this.store).finishOpen(journal, now);
    this.closed = true;
    return finished;
  }
  async discard() {
    this.closed = true; // sonst legt eine späte Protokollzeile die Datei neu an
    await this.writing;
    try { if (this.head) await this.store.remove(journalName(this.head.id)); } catch (e) { this.closed = false; throw e; }
  }
}
