import assert from 'node:assert/strict';
import { gunzipSync, gzipSync } from 'node:zlib';
import test from 'node:test';
import { writeLine, type RideHead } from '@cycling/core';
import { RideArchive } from './archive.ts';
import { MemoryStore } from './store.ts';
import { exportAll, exportName, importAll } from './transfer.ts';
import { WorkoutStore } from './workouts.ts';

const AT = 1_800_000_000_000;
const person = (id: string, ftp = 200) => ({ id, name: id, ftp, maxHeartRate: 180, weight: 75, maxWatts: 400, pulseStarts: null, upload: false, theme: 'geraet' });
const ride = (id: string, riderId = 'pa', ended = true) => {
  const head: RideHead = { version: 1, id, startedAt: AT, utcOffset: 60, app: 'test', rider: { ...person(riderId), pulseStarts: null }, workout: null, trainer: 'KICKR', heartRateMonitor: null };
  return writeLine({ type: 'head', ...head }) + writeLine({ type: 'point', t: 1, at: AT + 1000, power: 200, cadence: 90, heartRate: null, target: 200, powerSpeed: 9, trainerSpeed: 10 }) + (ended ? writeLine({ type: 'end', at: AT + 2000 }) : '');
};
const mrc = (name: string, watts: number) => ({ path: name, name, text: async () => `[COURSE HEADER]\nMINUTES PERCENT\n[END COURSE HEADER]\n[COURSE DATA]\n0 ${watts}\n5 ${watts}\n[END COURSE DATA]\n` });
async function filled() {
  const store = new MemoryStore();
  await store.write('profile.json', JSON.stringify({ version: 1, profiles: [person('pa')] })); await store.write('schluessel.json', '{"keys":{"pa":"GEHEIM"}}');
  await store.write('fahrten/f1.jsonl', ride('f1')); await store.write('fahrten/offen.jsonl', ride('offen', 'pa', false));
  await new WorkoutStore(store).import([mrc('Größe_SP5.mrc', 50), mrc('Zwei.mrc', 60)], 'pa');
  return store;
}
const lines = (bytes: Uint8Array) => gunzipSync(bytes).toString().trimEnd().split('\n');
const pack = (all: string[]) => new Uint8Array(gzipSync(all.join('\n')));

test('Export und Import: auf einem leeren Gerät ist alles wieder da, ohne Schlüssel', async () => {
  const old = await filled(), { bytes, ...counts } = await exportAll(old, AT); assert.deepEqual(counts, { rides: 1, workouts: 2, skipped: 1 }); assert.ok(!lines(bytes).join().includes('GEHEIM'));
  const store = new MemoryStore(); assert.deepEqual(await importAll(store, bytes), { profiles: 1, rides: 1, workouts: 2, known: 0, failed: 0 });
  for (const [name, text] of store.files) assert.equal(text, name === 'profile.json' ? text : old.files.get(name), `${name} unverändert`);
  assert.deepEqual((await new RideArchive(store).load()).finished.map((r) => r.id), ['f1']);
  const w = new WorkoutStore(store); await w.load(['pa']); assert.equal(w.of('pa').length, 2);
  assert.deepEqual(await importAll(store, bytes), { profiles: 0, rides: 0, workouts: 0, known: 4, failed: 0 }, 'zweimal schadet nicht');
  assert.equal(exportName(new Date(2027, 0, 5)), 'Cycle Smart 2027-01-05.json.gz');
});
test('Favoriten ziehen mit um, ungültige lehnt der Import ab', async () => {
  const store = new MemoryStore(), favorites = ['locker-30', 'eigen-0123456789abcdef'];
  await store.write('profile.json', JSON.stringify({ version: 1, profiles: [{ ...person('pa'), favorites }, { ...person('pb'), favorites: 'alle' }, { ...person('pc'), favorites: [1] }, person('pd')] }));
  const next = new MemoryStore(), result = await importAll(next, (await exportAll(store, AT)).bytes); assert.deepEqual([result.profiles, result.failed], [2, 2]);
  assert.deepEqual((JSON.parse(next.files.get('profile.json')!) as { profiles: { id: string; favorites?: string[] }[] }).profiles.map((p) => [p.id, p.favorites]), [['pa', favorites], ['pd', undefined]]);
});
test('Import: Vorhandenes bleibt, ein Training gehört danach beiden Profilen', async () => {
  const { bytes } = await exportAll(await filled(), AT), store = new MemoryStore();
  await store.write('profile.json', JSON.stringify({ version: 1, profiles: [person('pa', 300), person('pb')] })); await store.write('fahrten/f1.jsonl', 'meine\n'); await new WorkoutStore(store).import([mrc('Mein.mrc', 60)], 'pb');
  await importAll(store, bytes); assert.equal(store.files.get('fahrten/f1.jsonl'), 'meine\n');
  assert.deepEqual((JSON.parse(store.files.get('profile.json')!) as { profiles: { ftp: number }[] }).profiles.map((p) => p.ftp), [300, 200]);
  const w = new WorkoutStore(store); await w.load([]); assert.deepEqual([w.of('pa').length, w.of('pb').map((x) => x.fileName)], [2, ['Mein.mrc']]);
});
test('Import: Beschädigte, fremde und neuere Dateien ändern nichts', async () => {
  const { bytes } = await exportAll(await filled(), AT), all = lines(bytes), store = new MemoryStore();
  for (const [file, why] of [[bytes.slice(0, -20), /beschädigt/], [new TextEncoder().encode('hallo'), /beschädigt/], [pack(['{"a":1}', '{"end":0}']), /kein Export/], [pack([JSON.stringify({ format: 'cycle-smart', version: 2 }), '{"end":0}']), /neueren/], [pack(all.slice(0, -1)), /unvollständig/], [pack([all[0]!, ...all.slice(2)]), /unvollständig/]] as [Uint8Array, RegExp][]) await assert.rejects(importAll(store, file), why);
  assert.equal(store.files.size, 0);
  const bad = [{ name: '../boese.json', text: 'x' }, { name: 'schluessel.json', text: '{}' }, { name: 'fahrten/x.jsonl', text: ride('anders') }, { name: 'fahrten/o.jsonl', text: ride('o', 'pa', false) }, { name: 'trainings/eigen-0123456789abcdef.json', text: '{"fileName":"a.mrc","text":"quatsch"}' }, { name: 'profile.json', text: '{"profiles":[{"id":"x","name":"X","ftp":"viel"},null]}' }];
  assert.deepEqual(await importAll(store, pack([all[0]!, ...bad.map((b) => JSON.stringify(b)), JSON.stringify({ end: bad.length })])), { profiles: 0, rides: 0, workouts: 0, known: 0, failed: 7 }); assert.equal(store.files.size, 0);
});
