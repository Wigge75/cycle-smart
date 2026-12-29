// Liest FIT-Dateien zurück, nur für die Tests. Folgt den Feldbeschreibungen in der Datei und prüft beide Prüfsummen.
import { FIT_MESSAGES, fitChecksum } from './fitwriter.ts';

export type FitMessages = Record<keyof typeof FIT_MESSAGES, Record<string, number | undefined>[]>;

export function readFit(file: Uint8Array): FitMessages {
  const view = new DataView(file.buffer, file.byteOffset, file.length), size = view.getUint32(4, true);
  if (file[0] !== 14 || String.fromCharCode(...file.slice(8, 12)) !== '.FIT') throw new Error('Keine FIT-Datei');
  if (file.length !== 14 + size + 2) throw new Error('Falsche Länge');
  if (fitChecksum(file, 0, 14) || fitChecksum(file)) throw new Error('Falsche Prüfsumme');
  const out = Object.fromEntries(Object.keys(FIT_MESSAGES).map((k) => [k, []])) as unknown as FitMessages;
  const kinds = new Map<number, { kind: keyof FitMessages; fields: [number: number, size: number][] }>();
  for (let at = 14; at < 14 + size;) {
    const head = file[at++]!, local = head & 15;
    if (head & 0x40) {
      const number = view.getUint16(at + 2, true), count = file[at + 4]!, kind = (Object.keys(FIT_MESSAGES) as (keyof FitMessages)[]).find((k) => FIT_MESSAGES[k].number === number);
      if (!kind) throw new Error(`Unbekannte Nachricht ${number}`);
      at += 5;
      kinds.set(local, { kind, fields: Array.from({ length: count }, (_, i) => [file[at + i * 3]!, file[at + i * 3 + 1]!]) });
      at += count * 3;
      continue;
    }
    const { kind, fields } = kinds.get(local)!, message: Record<string, number | undefined> = {};
    for (const [number, length] of fields) {
      const [name, [, [, , missing], scale = 1]] = Object.entries(FIT_MESSAGES[kind].fields as Record<string, readonly [number, readonly [number, number, number], number?]>).find(([, f]) => f[0] === number)!;
      const raw = length === 1 ? view.getUint8(at) : length === 2 ? view.getUint16(at, true) : view.getUint32(at, true);
      message[name] = raw === missing ? undefined : raw / scale;
      at += length;
    }
    out[kind].push(message);
  }
  return out;
}
