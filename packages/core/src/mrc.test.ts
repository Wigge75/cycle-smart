import assert from 'node:assert/strict';
import test from 'node:test';
import { fileTitle, MrcError, mrcId, parseMrc } from './mrc.ts';

const file = (data: string, head = 'VERSION = 2\nUNITS = ENGLISH\nDESCRIPTION = 2 × 4 min\nFILE NAME = x.mrc\nMINUTES PERCENT') =>
  `[COURSE HEADER]\n${head}\n[END COURSE HEADER]\n[COURSE DATA]\n${data}\n[END COURSE DATA]\n`;
const src = { id: 'a', fileName: 'Schwelle/2x4_SP31.mrc', type: 'Schwelle' };

test('Rampen, Sprünge, Name, Typ und SP-Wert', () => {
  assert.deepEqual(parseMrc(file('0.00\t50\n10.00\t75\n10.00\t95\n14.00\t95\n14.00\t50\n17.00\t50'), src), {
    id: 'a', name: '2 × 4 min', type: 'Schwelle', sp: 31,
    steps: [{ seconds: 600, from: 0.5, to: 0.75 }, { seconds: 240, from: 0.95, to: 0.95 }, { seconds: 180, from: 0.5, to: 0.5 }],
  });
});
test('Windows-Zeilenenden, BOM, Leerzeilen und Kommentare', () => {
  assert.equal(parseMrc('\uFEFF' + file('; Kommentar\n0 50\n\n5 50').replaceAll('\n', '\r\n'), src).steps.length, 1);
});
test('Gleiche Leistung über mehrere Punkte ist ein Schritt, eine Treppe bleibt eine Treppe', () => {
  assert.deepEqual(parseMrc(file('0 50\n5 50\n8 50\n8 60\n9 60'), src).steps.map((s) => s.seconds), [480, 60]);
});
test('Kurze Sprints werden auf Sekunden gerundet', () => {
  assert.deepEqual(parseMrc(file('0 50\n1 50\n1 210\n1.17 210\n1.17 50\n2 50'), src).steps.map((s) => s.seconds), [60, 10, 50]);
});
test('Ohne Beschreibung zählt der Dateiname, ohne SP bleibt der Wert leer', () => {
  const w = parseMrc(file('0 50\n5 50', 'MINUTES PERCENT'), { id: 'b', fileName: 'Lockere_Runde.mrc' });
  assert.equal(w.name, 'Lockere Runde');
  assert.equal(w.sp, null);
});
test('Unbrauchbare Dateien werden mit Grund abgelehnt', () => {
  assert.throws(() => parseMrc('Hallo', src), MrcError);
  assert.throws(() => parseMrc(file(''), src), /kein Training/);
  assert.throws(() => parseMrc(file('0 50\nabc'), src), /nicht lesbar/);
  assert.throws(() => parseMrc(file('5 50\n4 50'), src), /springt zurück/);
  assert.throws(() => parseMrc(file('0 150\n5 150', 'MINUTES WATTS'), src), /Watt/);
  assert.throws(() => parseMrc('[COURSE DATA]\n0 50\n5 50', src), /nicht abgeschlossen/);
});
test('Die Kennung bleibt über Versionen gleich und hängt nicht am Namen', () => {
  const text = (name: string) => `[COURSE HEADER]\nFILE NAME = ${name}\nDESCRIPTION = ${name}\n[END COURSE HEADER]\n[COURSE DATA]\n0 50\n5 50\n[END COURSE DATA]\n`;
  assert.equal(mrcId(text('a')), mrcId(text('b').replaceAll('\n', '\r\n')));
  assert.equal(mrcId(text('a')), 'eigen-3f03b5aace8c8692'); // so heißen gespeicherte Dateien, nie ändern
});

test('Titel aus dem Dateinamen: ohne SP-Wert, Zähler bleibt lesbar', () => {
  assert.deepEqual(['SST/SST_3x10min_60m_SP63.mrc', 'TMP_gemischt_60m_SP61_2.mrc', 'Mein Training.MRC'].map(fileTitle), ['SST 3x10min 60m', 'TMP gemischt 60m (2)', 'Mein Training']);
  assert.equal(parseMrc(file('0 50\n5 50'), { id: 'c', fileName: 'TMP_gemischt_60m_SP61_2.mrc' }).sp, 61);
});
