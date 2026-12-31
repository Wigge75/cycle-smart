import assert from 'node:assert/strict';
import test from 'node:test';
import { fitFile, type Journal } from '@cycling/core';
import { Intervals, type IntervalsCall } from './intervals.ts';
import { MemoryStore } from './store.ts';
import { Uploads } from './uploads.ts';

const KEY = 'geheim-abc123', AT = Date.UTC(2027, 0, 15, 12);
const journal = (id: string, workoutId: string | null): Journal => ({
  head: { version: 1, id, startedAt: AT, utcOffset: 60, app: 'test', rider: { id: 'pa', name: 'Anna', ftp: 200, maxHeartRate: 180, weight: 70, maxWatts: 400, pulseStarts: null },
    workout: workoutId === null ? null : { id: workoutId, name: "Schwelle (3'×8) ü", steps: [{ seconds: 3, from: 0.5, to: 0.5 }] } as unknown as Journal['head']['workout'], trainer: 'KICKR', heartRateMonitor: null },
  points: [1, 2, 3].map((t) => ({ t, at: AT + t * 1000, power: 100, cadence: 80, heartRate: null, target: 100, powerSpeed: 7, trainerSpeed: null })), state: null, log: [], belt: [], endedAt: AT + 4000,
});
async function setup() {
  const store = new MemoryStore(), sent: { path: string; file: Uint8Array }[] = [], world: { reply: (path: string) => ReturnType<IntervalsCall> } = { reply: async () => ({ status: 201, text: '{"id":"i1"}' }) };
  const call: IntervalsCall = async (path, _key, file) => { if (file) { sent.push({ path, file }); return world.reply(path); } return { status: 200, text: path === '/athlete/0' ? '{"name":"Anna"}' : '[]' }; };
  const rides = new Map([['plan', journal('plan', 'intervals-77')], ['frei', journal('frei', null)]]);
  const intervals = new Intervals(store, call, () => AT), make = () => new Uploads(store, intervals, async (id) => rides.get(id) ?? null);
  await intervals.connect('pa', KEY);
  return { store, sent, world, intervals, make, uploads: make(), rides };
}
const status = (code: number) => async () => ({ status: code, text: '{}' });

test('Upload: FIT-Datei mit Zuordnung zum geplanten Training, sonst ohne', async () => {
  const { sent, uploads, rides, store } = await setup();
  await uploads.send('plan', 'pa'); await uploads.send('frei', 'pa');
  assert.equal(sent.length, 2); assert.deepEqual(sent[0]!.file, fitFile(rides.get('plan')!));
  assert.match(sent[0]!.path, /^\/athlete\/0\/activities\?[A-Za-z0-9=&%._-]+$/, 'der Swift-Teil lässt nur diese Zeichen zu');
  const query = (i: number) => Object.fromEntries(new URL(sent[i]!.path, 'http://x').searchParams);
  assert.deepEqual(query(0), { external_id: 'plan', name: "Schwelle (3'×8) ü", paired_event_id: '77' }); assert.deepEqual(query(1), { external_id: 'frei', name: 'Freies Fahren' });
  assert.equal(uploads.of('plan')!.state, 'done'); assert.ok(!store.files.get('uploads.json')!.includes(KEY));
});
test('Upload: Bei einer Störung wartet die Fahrt, auch über einen Neustart, und kommt einmal an', async () => {
  const { sent, world, uploads, make } = await setup();
  for (const reply of [status(503), status(429), status(401), async () => { throw new Error('kein Netz'); }]) { world.reply = reply; await uploads.send('plan', 'pa'); assert.equal(uploads.of('plan')!.state, 'waiting'); assert.ok(uploads.of('plan')!.why); }
  assert.equal(sent.length, 4, 'eine Störung löst keinen zweiten Versuch ohne Zuordnung aus');
  world.reply = status(200); const later = make(); await later.load(); await Promise.all([later.flush(), later.flush()]); await later.flush();
  assert.equal(later.of('plan')!.state, 'done'); assert.equal(sent.length, 5);
});
test('Upload: Fehlt das geplante Training dort, kommt die Fahrt ohne Zuordnung an. Abgelehntes wird nicht wiederholt', async () => {
  const { sent, world, uploads } = await setup();
  world.reply = async (path) => (path.includes('paired') ? { status: 422, text: '{}' } : { status: 201, text: '{}' });
  await uploads.send('plan', 'pa'); assert.deepEqual([uploads.of('plan')!.state, uploads.of('plan')!.unpaired], ['done', true]);
  world.reply = status(422); await uploads.send('frei', 'pa'); assert.equal(uploads.of('frei')!.state, 'failed');
  const before = sent.length; await uploads.flush(); assert.equal(sent.length, before);
  await uploads.send('fehlt', 'pa'); assert.equal(uploads.of('fehlt')!.state, 'failed'); assert.equal(sent.length, before);
});
test('Upload: Ausschalten vergisst Wartendes, auch mitten im Versuch. Neue Fahrten nimmt die laufende Runde mit', async () => {
  const { sent, world, uploads, intervals } = await setup();
  world.reply = async () => { await uploads.forget('pa'); return { status: 503, text: '' }; }; await uploads.send('plan', 'pa'); assert.equal(uploads.of('plan'), null);
  world.reply = status(201); await Promise.all([uploads.send('plan', 'pa'), uploads.send('frei', 'pa')]); while (uploads.of('frei')!.state !== 'done') await new Promise((r) => setTimeout(r, 1));
  await uploads.forget('pa'); assert.equal(uploads.of('plan')!.state, 'done', 'Angekommenes bleibt gemerkt');
  await intervals.disconnect('pa'); const before = sent.length; await uploads.send('frei', 'pa'); assert.equal(sent.length, before, 'ohne Schlüssel geht nichts hinaus');
});
test('Upload: Eine gelöschte Fahrt ist vergessen, auch mitten im Versuch', async () => {
  const { sent, world, uploads, make } = await setup();
  world.reply = status(503); await uploads.send('plan', 'pa'); await uploads.send('frei', 'pa'); await uploads.remove('plan');
  assert.equal(uploads.of('plan'), null); assert.equal(uploads.of('frei')!.state, 'waiting');
  world.reply = async () => { await uploads.remove('frei'); return { status: 201, text: '{}' }; }; await uploads.flush(); assert.equal(uploads.of('frei'), null);
  const later = make(); await later.load(); assert.deepEqual([later.of('plan'), later.of('frei')], [null, null]);
  const before = sent.length; await later.flush(); assert.equal(sent.length, before);
  world.reply = status(201); await uploads.send('frei', 'pa'); assert.equal(uploads.of('frei')!.state, 'done', 'nach einem Import geht es wieder');
});
