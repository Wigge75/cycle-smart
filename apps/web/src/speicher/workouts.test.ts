import assert from 'node:assert/strict';
import test from 'node:test';
import { MemoryStore } from './store.ts';
import { parseStored, WorkoutStore, type ChosenFile } from './workouts.ts';

const mrc = (path: string, watts: number, description = ''): ChosenFile => ({ path, name: path.split('/').at(-1)!, text: async () => `[COURSE HEADER]\n${description && `DESCRIPTION = ${description}\n`}MINUTES PERCENT\n[END COURSE HEADER]\n[COURSE DATA]\n0 ${watts}\n5 ${watts}\n[END COURSE DATA]\n` });

test('Laden: Ordner werden Schlagworte, neue Titel ohne Doppelte, SP-Wert bleibt', async () => {
  const w = new WorkoutStore(new MemoryStore());
  const r = await w.import([mrc('Sammlung/Sweet Spot/A_SP50.mrc', 90), mrc('Sammlung/Dauer/A_SP50.mrc', 90), mrc('Sammlung/Tempo/B_SP40.mrc', 80), mrc('Sammlung/Tempo/kaputt.mrc', NaN)], 'pa');
  assert.deepEqual([r.added.length, r.known, r.failed.length, r.renamed.length], [2, 1, 1, 0]);
  const [a, b] = [r.added[0]!, r.added[1]!]; assert.deepEqual([w.get(a)!.tags, w.get(b)!.tags], [['Sweet Spot', 'Dauer'], ['Tempo']]);
  const again = await w.import([mrc('Neu/Eigener_Name.mrc', 90), mrc('Neu/B_SP40.mrc', 80)], 'pa');
  assert.deepEqual([again.added.length, again.known, again.renamed.map((x) => x.id)], [0, 2, [a]]); assert.equal(w.get(a)!.fileName, 'A_SP50.mrc', 'erst nach der Rückfrage');
  await w.applyNames(again.renamed); assert.equal(w.get(a)!.fileName, 'Eigener_Name_SP50.mrc'); assert.equal(w.of('pa').length, 2);
  await w.edit(a, 'Eigener Name', []); assert.equal(w.get(a)!.title, null, 'derselbe Titel wie in der Datei ist keine Änderung');
});

test('Titel: Der Dateiname gilt, nicht die Beschreibung in der Datei. SP-Wert mit Zähler bleibt', async () => {
  const w = new WorkoutStore(new MemoryStore()), title = () => parseStored(w.of('pa')[0]!);
  await w.import([mrc('TMP_gemischt_60m_SP61_2.mrc', 80, 'gemischt 60m | 2x 3m @ 90%')], 'pa'); assert.deepEqual([title().name, title().sp], ['TMP gemischt 60m (2)', 61]);
  const again = await w.import([mrc('TMP_Neu_SP61_2.mrc', 80, 'egal')], 'pa'); await w.applyNames(again.renamed); assert.deepEqual([title().name, w.of('pa')[0]!.fileName], ['TMP Neu (2)', 'TMP_Neu_SP61_2.mrc']);
});

test('Trainings ohne Angabe gehören den Profilen, die es gibt', async () => {
  const store = new MemoryStore(), w = new WorkoutStore(store); await w.import([mrc('Alt.mrc', 55)], 'x');
  const [name, text] = [...store.files][0]!, { version, fileName, text: body } = JSON.parse(text); store.files.set(name, JSON.stringify({ version, fileName, text: body })); store.files.set('trainings/kaputt.json', '{');
  const first = new WorkoutStore(store); await first.load(['pa']); assert.equal(first.of('pa').length, 1);
  const later = new WorkoutStore(store); await later.load(['pa', 'freund']); assert.equal(later.of('freund').length, 0); assert.ok(store.files.has('trainings/kaputt.json'));
});

test('Jedes Profil hat seine eigene Bibliothek', async () => {
  const store = new MemoryStore(), w = new WorkoutStore(store); await w.import([mrc('Eins.mrc', 50), mrc('Zwei.mrc', 60)], 'pa');
  assert.equal(w.of('pb').length, 0); assert.equal((await w.import([mrc('Eins.mrc', 50)], 'pb')).added.length, 1);
  const later = new WorkoutStore(store); await later.load(['pa', 'pb']); assert.deepEqual([later.of('pa').length, later.of('pb').length], [2, 1]);
});

test('Trainings von einem anderen Gerät: Die neuere Fassung gilt, falsche Kennungen bleiben draußen', async () => {
  const from = new WorkoutStore(new MemoryStore(), () => 50); await from.import([mrc('A_SP50.mrc', 90)], 'pa');
  const { profiles: _, ...sent } = from.of('pa')[0]!, { id } = sent, here = new WorkoutStore(new MemoryStore(), () => 1000);
  await here.receive('pa', [sent, { ...sent, id: 'eigen-0000000000000000' }, { ...sent, id: '../profile' }]); assert.deepEqual(here.of('pa').map((w) => [w.id, w.changedAt]), [[id, 50]]);
  await here.receive('pa', [{ ...sent, title: 'Neuer', changedAt: 60 }]); await here.receive('pa', [{ ...sent, title: 'Älter', changedAt: 55 }]); assert.equal(here.get(id)!.title, 'Neuer');
  await here.receive('pb', [id, 'eigen-ffffffffffffffff']); assert.deepEqual(here.get(id)!.profiles, ['pa', 'pb']); assert.equal(here.of('pb').length, 1);
});
test('Bestätigung mit gekürzter Uhrzeit: übernommen, außer hier wurde inzwischen geändert', async () => {
  let now = 500; const w = new WorkoutStore(new MemoryStore(), () => now); await w.import([mrc('A_SP50.mrc', 90)], 'pa');
  const sent = w.of('pa'), id = sent[0]!.id;
  await w.confirm([{ id, changedAt: 400 }], sent); assert.equal(w.get(id)!.changedAt, 400);
  now = 900; await w.edit(id, 'Anders', []); await w.confirm([{ id, changedAt: 300 }], sent); assert.equal(w.get(id)!.changedAt, 900);
});

test('Löschen: Die Datei verschwindet erst mit dem letzten Profil, neu Geladenes ist wieder da', async () => {
  let now = 100; const store = new MemoryStore(), w = new WorkoutStore(store, () => now), told: unknown[] = [];
  const [a, b] = (await w.import([mrc('A.mrc', 50), mrc('B.mrc', 60)], 'pa')).added as [string, string]; await w.import([mrc('A.mrc', 50)], 'pb');
  w.beforeRemove = async (profileId, removed) => { assert.ok(store.files.has(`trainings/${removed[0]!.id}.json`), 'vor dem Löschen'); told.push([profileId, removed]); };
  now = 90; await w.remove([a, b, 'locker-30'], 'pa');
  assert.deepEqual(told, [['pa', [{ id: a, changedAt: 101 }, { id: b, changedAt: 101 }]]], 'immer neuer als das Training, auch wenn die Uhr zurückging');
  assert.deepEqual([w.of('pa').length, w.of('pb').length, [...store.files.keys()]], [0, 1, [`trainings/${a}.json`]]);
  const later = new WorkoutStore(store); await later.load(['pa', 'pb']); assert.deepEqual([later.of('pa').length, later.of('pb').length], [0, 1], 'übersteht einen Neustart');
  await w.remove([a], 'pa'); assert.equal(told.length, 1, 'Fremdes lässt sich nicht löschen');
  now = 200; assert.equal((await w.import([mrc('A.mrc', 50)], 'pa')).added.length, 1); assert.equal(w.get(a)!.changedAt, 200, 'neuer als das Löschen');
  w.beforeRemove = async () => { throw new Error('voll'); }; await assert.rejects(w.remove([a], 'pa')); assert.equal(w.of('pa').length, 1);
});
