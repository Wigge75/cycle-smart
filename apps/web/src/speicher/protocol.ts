// Protokoll der App: Verbindungen, Abbrüche, Fehler. Die laufende Fahrt schreibt mit.
import type { LogEntry } from '@cycling/core';

const KEEP = 300;
const entries: LogEntry[] = [];
const listeners = new Set<(entry: LogEntry) => void>();

export function log(text: string) {
  const entry = { at: Date.now(), text };
  entries.push(entry);
  if (entries.length > KEEP) entries.shift();
  listeners.forEach((l) => l(entry));
}
/** Einträge seit einer Uhrzeit, damit die Fahrt auch das Verbinden davor enthält. */
export const logSince = (at: number) => entries.filter((e) => e.at >= at);
export function onLog(listener: (entry: LogEntry) => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
