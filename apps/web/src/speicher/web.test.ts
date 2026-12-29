import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { MemoryStore, readDocument, type FileStore } from './store.ts';
import { browserDevice, WebStore } from './web.ts';

/** Browser und Arbeitsspeicher müssen sich gleich verhalten. */
for (const [name, create] of [['WebStore', () => new WebStore(`t${Math.random()}`)], ['MemoryStore', () => new MemoryStore()]] as [string, () => FileStore][]) {
  test(`${name}: schreiben, anhängen, auflisten, löschen`, async () => {
    const s = create();
    assert.equal(await s.read('fahrten/a.jsonl'), null);
    await s.append('fahrten/a.jsonl', '1\n'); await s.append('fahrten/a.jsonl', '2'); await s.append('fahrten/a.jsonl', '3\n');
    assert.equal(await s.read('fahrten/a.jsonl'), '1\n2\n3\n', 'eine abgerissene Zeile bleibt für sich');
    for (let i = 0; i < 12; i++) await s.append('fahrten/lang.jsonl', `${i}\n`);
    assert.equal(await s.read('fahrten/lang.jsonl'), Array.from({ length: 12 }, (_, i) => `${i}\n`).join(''), 'Reihenfolge auch ab dem 10. Stück');
    await s.write('fahrten/a.jsonl', 'neu'); await s.write('fahrten/a.json', '{}'); await s.write('fahrten2/x.json', 'x'); await s.write('leer', '');
    assert.equal(await s.read('fahrten/a.jsonl'), 'neu'); assert.equal(await s.read('leer'), '');
    assert.deepEqual((await s.names('fahrten')).sort(), ['a.json', 'a.jsonl', 'lang.jsonl']);
    assert.deepEqual(await s.readAll('fahrten', '.json'), [{ name: 'a.json', text: '{}' }]);
    assert.equal((await s.readAll('fahrten', '.jsonl')).find((f) => f.name === 'lang.jsonl')!.text.length, 26);
    await s.remove('fahrten/a.jsonl');
    assert.equal(await s.read('fahrten/a.jsonl'), null); assert.equal(await s.read('fahrten/a.json'), '{}');
  });
}

test('WebStore: Daten überstehen einen Neustart, gleichzeitiges Anhängen verliert nichts, Beschädigtes bleibt erhalten', async () => {
  const s = new WebStore('neustart');
  await Promise.all(Array.from({ length: 20 }, (_, i) => s.append('f', `${i}\n`)));
  const later = new WebStore('neustart');
  assert.equal(await later.read('f'), Array.from({ length: 20 }, (_, i) => `${i}\n`).join(''));
  await later.write('profile.json', '{kaputt'); assert.equal(await readDocument(later, 'profile.json'), null); assert.equal(await later.read('profile.json.defekt'), '{kaputt');
});

test('WebStore: Trennt der Browser den Speicher, geht es mit einer neuen Verbindung weiter', async () => {
  const s = new WebStore('getrennt');
  await s.write('a', '1');
  (await (s as unknown as { db: Promise<IDBDatabase> }).db).close();
  await s.append('a', '2'); assert.equal(await s.read('a'), '1\n2');
});

test('Name des Geräts: iPads geben sich als Mac aus', () => {
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15';
  assert.equal(browserDevice(mac, 5), 'iPad'); assert.equal(browserDevice(mac, 0), 'Browser');
  assert.equal(browserDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5), 'iPhone');
});
