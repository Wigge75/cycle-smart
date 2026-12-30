import assert from 'node:assert/strict';
import test from 'node:test';
import { Simulator } from '@cycling/bluetooth';
import { Ride, type Workout } from '@cycling/core';
import { RideController } from './controller.ts';

const workout: Workout = { id: 'w', name: 'Test', type: '', sp: null, steps: [{ seconds: 300, from: 0.5, to: 0.75 }, { seconds: 300, from: 0.95, to: 0.95 }, { seconds: 200, from: 0.5, to: 0.5 }] };

/** Ganze Fahrt mit simulierten Geräten. `tickMs` entspricht dem Zeitraffer: wie viel Zeit je Aufruf vergeht. */
function setup(tickMs: number, plan: Workout | null = workout) {
  let now = 0;
  const sim = new Simulator({ now: () => now, ftp: 250 });
  const step = () => { now += tickMs; sim.advanceTo(now); c?.tick(); };
  let c: RideController | undefined;
  void sim.trainer.connect(); void sim.heartRate.connect();
  now += 5000; sim.advanceTo(now);
  c = new RideController(new Ride({ workout: plan, ftp: 250, maxWatts: 400 }, now), sim, () => now);
  return { sim, c, ride: c.ride, run: (seconds: number) => { for (let i = 0; i < (seconds * 1000) / tickMs; i++) step(); } };
}

for (const tickMs of [250, 15_000]) test(`Ganze Fahrt mit Abbruch, Pause und Intensität, ${tickMs} ms je Aufruf`, () => {
  const { sim, c, ride, run } = setup(tickMs);
  run(300);
  assert.ok(ride.running);
  sim.dropTrainer(60_000); const lost = ride.elapsed;
  assert.ok(ride.has('lost')); run(30); assert.equal(ride.elapsed, lost);
  run(60); assert.ok(ride.running); assert.ok(ride.elapsed > lost);
  c.togglePause(); const paused = ride.elapsed; run(60); assert.equal(ride.elapsed, paused);
  c.togglePause(); run(60); assert.ok(ride.elapsed > paused);
  c.adjust(1, true); assert.equal(ride.intensity, 1.05);
  run(1200);
  assert.ok(ride.done); assert.equal(ride.points.length, 800);
  const { power, meters } = ride.totals;
  c.togglePause(); assert.ok(ride.done, 'die Leertaste beantwortet die Frage nicht');
  assert.ok(power! > 160 && power! < 190, `Ø ${power}`); assert.ok(meters > 5000);
  c.continueFree(); c.adjust(1); assert.equal(ride.freeWatts, 135); run(60); assert.equal(ride.elapsed, 860);
});
test('Der Trainer bekommt das Ziel, in der Pause keines, nach dem Abbruch sanft', () => {
  const { sim, c, run } = setup(250, null);
  const sent: (number | null)[] = [], set = sim.trainer.setTargetPower.bind(sim.trainer), release = sim.trainer.release.bind(sim.trainer);
  sim.trainer.setTargetPower = (w) => { sent.push(w); return set(w); };
  sim.trainer.release = () => { sent.push(null); return release(); };
  run(5); c.adjust(1); assert.equal(sent.at(-1), 155);
  c.togglePause(); assert.equal(sent.at(-1), null);
  c.togglePause(); assert.equal(sent.at(-1), 78); run(15); assert.equal(sent.at(-1), 155);
  sim.dropTrainer(5000); run(4); assert.equal(sent.at(-1), 155); run(2); assert.ok(sent.at(-1)! < 100); run(15); assert.equal(sent.at(-1), 155);
});
test('Aufhören zu treten pausiert, Lostreten macht weiter', () => {
  const { sim, ride, run } = setup(250); run(20);
  sim.pedalling = false; run(10); assert.ok(ride.has('auto')); const t = ride.elapsed;
  sim.pedalling = true; run(5); assert.ok(ride.running && ride.elapsed > t);
});
test('Rückfrage während des Abbruchs hält die Fahrt an, auch wenn die Verbindung zurückkommt', () => {
  const { sim, c, ride, run } = setup(250); run(20);
  sim.dropTrainer(5000); c.ask('end'); const t = ride.elapsed; run(20); assert.equal(ride.elapsed, t);
  c.ask(null); run(5); assert.ok(ride.elapsed > t);
});
test('Seite im Hintergrund: hält sofort an, löst den Widerstand, geht erst mit dem nächsten Tritt weiter', () => {
  const { sim, c, ride, run } = setup(250); run(20);
  const release = sim.trainer.release.bind(sim.trainer); let released = 0; sim.trainer.release = () => { released++; return release(); };
  c.setVisible(false); const t = ride.elapsed; assert.equal(released, 1); run(60); assert.equal(ride.elapsed, t, 'auch wenn doch noch Werte kommen');
  sim.pedalling = false; run(10); c.setVisible(true); run(10); assert.equal(ride.elapsed, t); assert.ok(ride.has('auto'));
  sim.pedalling = true; run(5); assert.ok(ride.running && ride.elapsed > t); assert.ok(ride.points.every((p, i) => p.t === i + 1));
  c.togglePause(); c.setVisible(false); c.setVisible(true); assert.ok(ride.has('user') && !ride.has('auto') && !ride.has('away'), 'eine gewollte Pause bleibt eine');
});
test('Seite im Hintergrund vor dem ersten Tritt: Die Fahrt bleibt bereit', () => {
  const ride = new Ride({ workout: null, ftp: 200, maxWatts: 400 }, 0);
  ride.leave(1000); ride.comeBack(9000); assert.ok(ride.has('ready')); ride.measure({ at: 9500, power: 100, cadence: 80 }); assert.ok(ride.running); assert.equal(ride.startedAt, 9500);
});
test('Sprachbefehle: gleiche Schritte und Grenzen wie die Knöpfe, sonst wirkungslos', () => {
  const { sim, c, ride, run } = setup(250);
  assert.equal(c.command('up'), null, 'vor dem ersten Tritt'); run(20);
  assert.deepEqual(c.command('up'), { command: 'up', limit: false }); assert.equal(ride.intensity, 1.05);
  assert.equal(c.command('resume'), null, 'läuft schon'); assert.ok(ride.running);
  for (let i = 0; i < 5; i++) c.command('up');
  assert.equal(ride.intensity, 1.3); assert.deepEqual(c.command('up'), { command: 'up', limit: true }); c.command('down'); assert.equal(ride.intensity, 1.25);
  assert.deepEqual(c.command('pause'), { command: 'pause', limit: false }); assert.ok(ride.has('user'));
  assert.equal(c.command('pause'), null, 'eine zweite Pause macht nicht weiter'); assert.equal(c.command('up'), null); assert.equal(ride.intensity, 1.25);
  c.ask('end'); assert.equal(c.command('resume'), null, 'beantwortet keine Rückfrage'); c.ask(null);
  assert.deepEqual(c.command('resume'), { command: 'resume', limit: false }); run(5); assert.ok(ride.running);
  sim.pedalling = false; run(10); assert.ok(ride.has('auto')); assert.equal(c.command('resume'), null, 'automatische Pause: lostreten genügt'); sim.pedalling = true; run(5);
  sim.dropTrainer(5000); assert.equal(c.command('pause'), null, 'Trainer getrennt'); assert.ok(!ride.has('user'));
});
test('Sprachbefehle beim freien Fahren: 20 W, höchstens die Wattgrenze', () => {
  const { c, ride, run } = setup(250, null); run(5);
  c.command('up'); assert.equal(ride.freeWatts, 170); c.command('down'); assert.equal(ride.freeWatts, 150);
  for (let i = 0; i < 20; i++) c.command('up');
  assert.equal(ride.freeWatts, 400); assert.equal(c.command('up')?.limit, true);
});
