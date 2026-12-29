import assert from 'node:assert/strict';
import test from 'node:test';
import { Intervals, type IntervalsCall } from './intervals.ts';
import { MemoryStore } from './store.ts';

const AT = Date.UTC(2027, 0, 15, 12), KEY = 'geheim-abc123', PLAN = '[COURSE HEADER]\nDESCRIPTION = Größe\nMINUTES PERCENT\n[END COURSE HEADER]\n[COURSE DATA]\n0 50\n5 50\n[END COURSE DATA]\n';
const planned = (id: number, date: string, name: string, more: object = {}) => ({ id, type: 'Ride', start_date_local: `${date}T00:00:00`, name, workout_filename: 'a.mrc', workout_file_base64: Buffer.from(PLAN).toString('base64'), ...more });
const json = (body: unknown, status = 200) => ({ status, text: JSON.stringify(body) });
function setup() {
  const store = new MemoryStore(), asked: string[] = [], world: { events: () => unknown; reply: IntervalsCall | null } = { events: () => [], reply: null };
  const call: IntervalsCall = async (path, key) => { asked.push(path); return world.reply ? world.reply(path, key) : key !== KEY ? json({ status: 401 }, 401) : json(path === '/athlete/0' ? { name: 'Anna Rad' } : world.events()); };
  return { store, asked, world, call, intervals: new Intervals(store, call, () => AT) };
}

test('Kalender: falscher Schlüssel wird nicht gespeichert, richtiger holt nur Radtrainings', async () => {
  const { store, asked, world, intervals } = setup();
  await assert.rejects(intervals.connect('pa', 'falsch'), /nimmt den Schlüssel nicht an/); assert.equal(intervals.of('pa'), null); assert.equal(store.files.size, 0);
  world.events = () => [planned(2, '2027-01-17', 'Später'), planned(1, '2027-01-15', 'Heute'), planned(3, '2027-01-16', 'Lauf', { type: 'Run' }), planned(4, '2027-01-18', 'Ohne Watt', { workout_filename: undefined }), null, { type: 'Ride' }];
  await intervals.connect('pa', KEY);
  assert.deepEqual(intervals.of('pa')!.events.map((e) => [e.name, e.text === PLAN]), [['Heute', true], ['Später', true], ['Ohne Watt', false]], 'sortiert, Umlaute heil'); assert.equal(intervals.of('pa')!.name, 'Anna Rad');
  assert.equal(asked.at(-1), '/athlete/0/events?category=WORKOUT&oldest=2027-01-14&newest=2027-01-30&ext=mrc'); assert.equal(intervals.of('pb'), null, 'jedes Profil für sich');
});
test('Kalender: Eine Störung löscht nichts, der Stand übersteht den Neustart, Löschen entfernt den Schlüssel', async () => {
  const { store, world, call, intervals } = setup(); world.events = () => [planned(1, '2027-01-15', 'Schwelle')]; await intervals.connect('pa', KEY);
  for (const [reply, problem] of [[json({}, 502), 'offline'], [{ status: 403, text: 'error code: 1020' }, 'offline'], [{ status: 200, text: '<html>' }, 'offline'], [json({}, 401), 'key'], [json({}, 403), 'key']] as const) {
    world.reply = async () => reply; await intervals.refresh('pa'); assert.deepEqual([intervals.of('pa')!.problem, intervals.of('pa')!.events.length], [problem, 1]);
  }
  world.reply = async () => { throw new Error('kein Netz'); }; const later = new Intervals(store, call, () => AT); await later.load(); await later.refresh('pa'); assert.deepEqual([later.of('pa')!.problem, later.of('pa')!.events[0]!.name], ['offline', 'Schwelle']);
  world.reply = null; await later.refresh('pa'); assert.equal(later.of('pa')!.problem, null);
  assert.ok(!store.files.get('kalender.json')!.includes(KEY)); await later.disconnect('pa'); assert.equal(later.of('pa'), null); assert.ok(![...store.files.values()].some((f) => f.includes(KEY)));
});
test('Kalender: Eine späte Antwort zum alten Schlüssel gilt nicht mehr', async () => {
  const { world, intervals } = setup(); await intervals.connect('pa', KEY);
  let release = () => {}; const held = new Promise<void>((r) => { release = r; });
  world.reply = async (path, key) => { if (key === KEY) await held; return json(path === '/athlete/0' ? { name: 'Neu' } : [planned(1, '2027-01-15', key === KEY ? 'Alt' : 'Neu')]); };
  const slow = intervals.refresh('pa'); await intervals.connect('pa', 'zweiter'); release(); await slow;
  assert.deepEqual([intervals.of('pa')!.name, intervals.of('pa')!.events[0]!.name], ['Neu', 'Neu']);
  world.reply = async () => { await intervals.disconnect('pa'); return json([]); }; await intervals.refresh('pa'); assert.equal(intervals.of('pa'), null, 'gelöscht bleibt gelöscht');
});
