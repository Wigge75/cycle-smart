import assert from 'node:assert/strict';
import test from 'node:test';
import { Simulator } from '@cycling/bluetooth';
import { BIKE_KG, Ride, speedFromPower, summarize, type RideHead, type Workout } from '@cycling/core';
import { RideController } from '../fahrt/controller.ts';
import { RideArchive, type RideRecorder } from './archive.ts';
import { MemoryStore, readDocument } from './store.ts';

const plan: Workout = { id: 'w', name: 'Test', type: '', sp: null, steps: [{ seconds: 60, from: 0.5, to: 0.75 }, { seconds: 60, from: 0.95, to: 0.95 }] };
const settle = () => new Promise((r) => setImmediate(r));

/** Fahrt mit simulierten Geräten und echtem Speicherweg. `ride` fährt weiter, `crash` lässt alles stehen. */
function setup(store = new MemoryStore()) {
  let now = 1_800_000_000_000;
  const archive = new RideArchive(store), sim = new Simulator({ now: () => now, ftp: 250 });
  void sim.trainer.connect(); void sim.heartRate.connect(); now += 5000; sim.advanceTo(now);
  const options = { workout: plan, ftp: 250, maxWatts: 400, riderKg: 75 };
  const head = (ride: Ride): RideHead => ({ version: 1, id: 'f1', startedAt: ride.startedAt!, utcOffset: 60, app: 't', rider: { id: 'p', name: 'P', ftp: 250, maxHeartRate: 185, weight: 75, maxWatts: 400, pulseStarts: null }, workout: plan, trainer: 'KICKR', heartRateMonitor: null });
  const drive = async (c: RideController, seconds: number) => { for (let i = 0; i < seconds * 4; i++) { now += 250; sim.advanceTo(now); c.tick(); await settle(); } };
  let running: RideController | null = null;
  const start = () => { const ride: Ride = new Ride(options, now), recorder = archive.record(() => head(ride), [{ at: now, text: 'KICKR: verbunden' }]); return running = new RideController(ride, sim, () => now, recorder); };
  /** Der alte Ablauf ist weg wie nach einem Absturz, nur die Dateien bleiben. */
  const resume = async () => { running?.close(); const j = (await archive.load()).open[0]!; now += 600_000; sim.advanceTo(now); return running = new RideController(Ride.restore(options, { startedAt: j.head.startedAt, points: j.points, state: j.state }, now), sim, () => now, archive.resume(j)); };
  return { store, archive, sim, drive, start, resume, get now() { return now; }, text: () => store.files.get('fahrten/f1.jsonl') ?? '' };
}

test('Jede Sekunde steht auf dem Gerät, vor dem ersten Tritt entsteht keine Datei', async () => {
  const t = setup(); t.sim.pedalling = false; t.sim.advanceTo(t.now + 5000); const c = t.start();
  await t.drive(c, 5); assert.equal(t.store.files.size, 0);
  t.sim.pedalling = true;
  for (let i = 0; i < 10; i++) { await t.drive(c, 1); assert.equal((await t.archive.read('f1'))?.points.length ?? 0, c.ride.points.length); }
  assert.equal(c.recorder!.savedSeconds, c.ride.points.length); assert.ok(c.ride.points.length >= 8);
  assert.match(t.text(), /KICKR: verbunden/);
});
test('Meldungen des Gurts laufen mit, auch in der Pause, ohne zusätzliches Schreiben während der Fahrt', async () => {
  const t = setup(), c = t.start(), append = t.store.append.bind(t.store); let writes = 0;
  t.store.append = (n, x) => { writes++; return append(n, x); };
  await t.drive(c, 2); writes = 0; await t.drive(c, 20); assert.ok(writes <= 21, `${writes} Schreibvorgänge in 20 s`);
  const belt = async () => (await t.archive.read('f1'))!.belt, before = (await belt()).length, points = c.ride.points.length; assert.ok(before >= 19);
  c.togglePause(); await t.drive(c, 10); assert.ok((await belt()).length >= before + 10); assert.equal(c.ride.points.length, points);
  assert.equal((await belt()).at(-1)!.contact, true); assert.equal((await belt()).at(-1)!.rr.length, 1);
});
test('Absturz und Fortsetzen: nichts fehlt, eine Fahrt, danach in der Liste', async () => {
  const t = setup(), c = t.start(); await t.drive(c, 40); c.adjust(1, true); await t.drive(c, 5); const n = c.ride.points.length;
  t.store.files.set('fahrten/f1.jsonl', `${t.text()}{"type":"point","t":${n + 1},"at":1`); // mitten im Schreiben abgebrochen
  const d = await t.resume(); assert.equal(d.ride.points.length, n); assert.equal(d.ride.intensity, 1.05); assert.ok(!d.ride.running);
  await t.drive(d, 30); assert.ok(d.ride.running && d.ride.points.length > n);
  d.ask('end'); const summary = summarize(await d.recorder!.finish(d.ride, t.now)), saved = (await t.archive.read('f1'))!;
  assert.deepEqual(saved.points.map((p) => p.t), Array.from({ length: d.ride.points.length }, (_, i) => i + 1));
  assert.ok(Math.abs(summary.meters - d.ride.totals.meters) < 0.1); assert.equal(summary.seconds, d.ride.points.length);
  const again = saved.points.reduce((a, p) => a + speedFromPower(p.power ?? 0, saved.head.rider.weight + BIKE_KG), 0);
  assert.ok(Math.abs(summary.meters - again) < 0.1, 'aus Watt und gespeichertem Gewicht entstehen dieselben Kilometer');
  const all = await t.archive.load(); assert.equal(all.open.length, 0); assert.deepEqual(all.finished.map((s) => s.id), ['f1']);
});
test('Kurzfassung im früheren Format mit zwei Kilometerwerten wird aus der Fahrt neu erzeugt', async () => {
  const t = setup(), c = t.start(); await t.drive(c, 20); c.ask('end'); const right = summarize(await c.recorder!.finish(c.ride, t.now));
  t.store.files.set('fahrten/f1.json', JSON.stringify({ ...right, meters: { watt: 1, kickr: 2 } }));
  assert.deepEqual((await t.archive.load()).finished, [right]);
  assert.deepEqual(JSON.parse(t.store.files.get('fahrten/f1.json')!), right);
});
test('Fortsetzen nach geschafftem Training und beim Weiterfahren', async () => {
  const t = setup(), c = t.start(); await t.drive(c, 130); assert.ok(c.ride.done);
  const d = await t.resume(); assert.ok(d.ride.done); d.continueFree(); await t.drive(d, 20); d.adjust(1); await t.drive(d, 5);
  const e = await t.resume(); assert.ok(e.ride.free && e.ride.extended); assert.equal(e.ride.freeWatts, d.ride.freeWatts); assert.equal(e.ride.elapsed, d.ride.points.length);
});
test('Schreiben scheitert: Fahrt läuft weiter, Zeilen werden nachgeholt, Beenden meldet den Fehler', async () => {
  const t = setup(), c = t.start(), append = t.store.append.bind(t.store); await t.drive(c, 5); const before = c.recorder!.savedSeconds;
  t.store.append = async () => { throw new Error('Festplatte voll'); };
  await t.drive(c, 10); assert.equal(c.recorder!.problem, 'Festplatte voll'); assert.equal(c.recorder!.savedSeconds, before);
  await assert.rejects(c.recorder!.finish(c.ride, t.now), /Festplatte voll/);
  t.store.append = append; await t.drive(c, 2); assert.equal(c.recorder!.problem, null);
  await c.recorder!.finish(c.ride, t.now); assert.equal((await t.archive.read('f1'))!.points.length, c.ride.points.length);
});
test('Langsame Festplatte: auch die letzte Sekunde des Trainings kommt an, ohne dass weitere folgen', async () => {
  const t = setup(), append = t.store.append.bind(t.store);
  t.store.append = async (n, x) => { for (let i = 0; i < 9; i++) await settle(); await append(n, x); };
  const c = t.start(); await t.drive(c, 135); assert.ok(c.ride.done); await t.drive(c, 5);
  assert.equal((await t.archive.read('f1'))!.points.length, 120); assert.equal(c.recorder!.savedSeconds, 120);
});
test('Zwischen Ende und Kurzfassung unterbrochen: Fahrt gilt als beendet', async () => {
  const t = setup(), c = t.start(); await t.drive(c, 10); await c.recorder!.finish(c.ride, t.now); t.store.files.delete('fahrten/f1.json');
  assert.equal((await t.archive.load()).finished.length, 1); assert.ok(t.store.files.has('fahrten/f1.json'));
  t.store.files.set('fahrten/f1.json', '{kaputt'); assert.equal((await t.archive.load()).finished.length, 1);
});
test('Verwerfen löscht, Beenden ohne Fortsetzen speichert, Unlesbares bleibt liegen', async () => {
  const t = setup(), c: RideController & { recorder: RideRecorder | null } = t.start(); await t.drive(c, 10);
  await t.archive.finishOpen((await t.archive.load()).open[0]!, t.now); assert.equal((await t.archive.load()).finished[0]!.seconds, c.ride.points.length);
  const u = setup(), d = u.start(); await u.drive(d, 10); await d.recorder!.discard(); assert.equal(u.store.files.size, 0);
  u.store.files.set('fahrten/x.jsonl', '{"type":"head","version":99}\n'); u.store.files.set('fahrten/y.jsonl', 'Unsinn');
  assert.deepEqual((await u.archive.load()).unreadable.sort(), ['x', 'y']); assert.equal(u.store.files.size, 2);
});
test('Beschädigtes Dokument wird beiseitegelegt', async () => {
  const s = new MemoryStore(); await s.write('profile.json', '{'); assert.equal(await readDocument(s, 'profile.json'), null); assert.equal(await s.read('profile.json.defekt'), '{');
});
test('Fahrt von einem anderen Gerät: nur vollständig, nur für dieses Profil, nie über eine vorhandene', async () => {
  const from = setup(), c = from.start(); await from.drive(c, 10); const open = from.text(); await c.recorder!.finish(c.ride, from.now); const text = from.text();
  const { archive, store } = setup();
  for (const [id, rider, content] of [['f1', 'p', open], ['f1', 'p', ''], ['f2', 'p', text], ['f1', 'q', text]] as const) await assert.rejects(archive.receive(id, rider, content), /nicht vollständig/);
  assert.equal(store.files.size, 0); assert.equal(await archive.has('f1'), false);
  assert.equal((await archive.receive('f1', 'p', text))!.seconds, c.ride.points.length); assert.equal(store.files.get('fahrten/f1.jsonl'), text); assert.equal((await archive.load()).finished.length, 1);
  store.files.set('fahrten/f1.jsonl', 'eigener Inhalt\n'); assert.equal(await archive.receive('f1', 'p', text), null); assert.equal(store.files.get('fahrten/f1.jsonl'), 'eigener Inhalt\n');
});
test('Beendete Fahrt löschen: beide Dateien weg, andere bleiben. Bricht es ab, ist sie nach dem Neustart wieder ganz da', async () => {
  const t = setup(), c = t.start(); await t.drive(c, 10); await c.recorder!.finish(c.ride, t.now);
  t.store.files.set('fahrten/f10.jsonl', t.text().replaceAll('"f1"', '"f10"')); assert.equal((await t.archive.load()).finished.length, 2);
  const remove = t.store.remove.bind(t.store); t.store.remove = async (n) => { if (n.endsWith('.jsonl')) throw new Error('gesperrt'); await remove(n); };
  await assert.rejects(t.archive.remove('f1'), /gesperrt/); assert.equal((await t.archive.load()).finished.length, 2);
  t.store.remove = remove; await t.archive.remove('f1');
  assert.deepEqual([...t.store.files.keys()].sort(), ['fahrten/f10.json', 'fahrten/f10.jsonl']); assert.equal(await t.archive.read('f1'), null);
  await t.archive.remove('f1');
});
