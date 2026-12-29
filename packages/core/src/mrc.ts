// Liest MRC-Dateien: Zeit in Minuten, Leistung in Prozent vom FTP.
import type { Step, Workout } from './workout.ts';

export class MrcError extends Error {}

export interface MrcSource {
  id: string;
  /** Dateiname mit Endung; `_SP81` am Ende liefert den SP-Wert, auch mit Zähler dahinter (`_SP81_2`). */
  fileName: string;
  type?: string;
}

const SP = /_SP(\d+)(?:_(\d+))?$/i;
const baseName = (fileName: string) => fileName.replace(/^.*\//, '').replace(/\.mrc$/i, '');
/** Titel aus dem Dateinamen, ohne SP-Wert: `SST_3x10min_60m_SP63.mrc` heißt „SST 3x10min 60m“, mit Zähler „… 60m (2)“. */
export const fileTitle = (fileName: string) => baseName(fileName).replace(SP, (_, _sp, n?: string) => (n ? ` (${n})` : '')).replaceAll('_', ' ').trim();

const round = (x: number) => Math.round(x * 1e6) / 1e6;

export function parseMrc(text: string, source: MrcSource): Workout {
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/).map((l) => l.trim());
  const find = (tag: string) => lines.findIndex((l) => l.toUpperCase() === `[${tag}]`);
  const head = find('COURSE HEADER'), headEnd = find('END COURSE HEADER'), data = find('COURSE DATA'), dataEnd = find('END COURSE DATA');
  if (data < 0) throw new MrcError('Der Abschnitt [COURSE DATA] fehlt');
  if (dataEnd < data) throw new MrcError('Der Abschnitt [COURSE DATA] ist nicht abgeschlossen');

  const header = head >= 0 && headEnd > head ? lines.slice(head + 1, headEnd) : [];
  if (header.some((l) => /^MINUTES\s+WATTS$/i.test(l))) throw new MrcError('Nur Dateien mit Prozentwerten werden gelesen, diese enthält Watt');
  const field = (name: string) => header.find((l) => new RegExp(`^${name}\\s*=`, 'i').test(l))?.replace(/^[^=]*=/, '').trim();

  const points: { at: number; power: number }[] = [];
  lines.slice(data + 1, dataEnd).forEach((line, i) => {
    if (!line || line.startsWith(';')) return;
    const m = /^(\d+(?:\.\d+)?)[\s,;]+(\d+(?:\.\d+)?)$/.exec(line);
    if (!m) throw new MrcError(`Zeile ${data + i + 2} ist nicht lesbar: „${line}“`);
    const point = { at: Math.round(Number(m[1]) * 60), power: round(Number(m[2]) / 100) };
    if (points.length && point.at < points.at(-1)!.at) throw new MrcError(`Zeile ${data + i + 2}: Die Zeit springt zurück`);
    points.push(point);
  });

  const steps: Step[] = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!, seconds = b.at - a.at;
    if (!seconds) continue; // Sprung auf eine neue Leistung zur selben Zeit
    const prev = steps.at(-1);
    if (prev && prev.from === prev.to && a.power === b.power && prev.to === a.power) prev.seconds += seconds;
    else steps.push({ seconds, from: a.power, to: b.power });
  }
  if (!steps.length) throw new MrcError('Die Datei enthält kein Training');

  const sp = SP.exec(baseName(source.fileName));
  return {
    id: source.id,
    name: field('DESCRIPTION') || fileTitle(source.fileName),
    type: source.type ?? '',
    steps,
    sp: sp ? Number(sp[1]) : null,
  };
}

/** Kennung aus dem Inhalt: Dieselbe Datei unter anderem Namen wird nur einmal geladen. */
export function mrcId(text: string) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  const body = text.replace(/^\s*(FILE NAME|DESCRIPTION)\s*=.*$/gim, '').replace(/\s+/g, ' ');
  for (let i = 0; i < body.length; i++) { const c = body.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  return `eigen-${(a >>> 0).toString(16).padStart(8, '0')}${(b >>> 0).toString(16).padStart(8, '0')}`;
}
