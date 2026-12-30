import assert from 'node:assert/strict';
import test from 'node:test';
import { Ride, type RideOptions } from './ride.ts';
import { speedFromPower } from './metrics.ts';
import type { Step, Workout } from './workout.ts';

const s = (seconds: number, from: number, to = from): Step => ({ seconds, from, to });
const workout = (...steps: Step[]): Workout => ({ id: 'w', name: 'Test', type: '', sp: null, steps });

/** Fahrt mit handgestellter Uhr. `go` tritt mit fester Leistung, `idle` tritt nicht. */
function setup(options: Partial<RideOptions> = {}) {
  let now = 1_000_000;
  const ride = new Ride({ workout: null, ftp: 200, maxWatts: 400, ...options }, now);
  const run = (seconds: number, power: number, cadence: number, every: number) => {
    for (const end = now + seconds * 1000; now < end;) { now = Math.min(end, now + every); ride.measure({ at: now, power, cadence }); }
  };
  ride.measure({ at: now, power: 100, cadence: 80 }); // lostreten
  return { ride, go: (sec: number, power = 200, every = 500) => run(sec, power, 90, every), idle: (sec: number, every = 500) => run(sec, 0, 0, every), turn: (sec: number, power: number, cadence: number) => run(sec, power, cadence, 500), wait: (sec: number) => ride.advance((now += sec * 1000)), get now() { return now; } };
}

test('Die Zeit beginnt erst mit dem ersten Tritt', () => {
  const ride = new Ride({ workout: null, ftp: 200, maxWatts: 400 }, 0);
  ride.measure({ at: 5000, power: 0, cadence: 0 });
  ride.advance(9000);
  assert.equal(ride.elapsed, 0);
  assert.ok(ride.has('ready') && !ride.has('auto'));
  ride.measure({ at: 10000, power: 50, cadence: 60 });
  ride.advance(12000);
  assert.equal(ride.elapsed, 2);
  assert.equal(ride.startedAt, 10000);
});
test('Rampe: Zielwatt steigen linear, danach springt das Ziel', () => {
  const t = setup({ workout: workout(s(100, 0.5, 1), s(60, 1.2)) });
  assert.equal(t.ride.target, 100);
  t.go(50); assert.equal(t.ride.target, 150);
  t.go(50); assert.equal(t.ride.target, 240);
});
test('Uhr statt Takte: ein langer Schritt ergibt dasselbe wie viele kurze', () => {
  const a = setup({ workout: workout(s(300, 0.5, 1), s(300, 0.8)) }), b = setup({ workout: workout(s(300, 0.5, 1), s(300, 0.8)) });
  a.go(400, 200, 200); b.go(400, 200, 2700);
  assert.ok(Math.abs(a.ride.elapsed - b.ride.elapsed) < 1e-6);
  assert.equal(a.ride.points.length, 400); assert.equal(b.ride.points.length, 400);
  assert.equal(a.ride.target, b.ride.target);
  assert.deepEqual(a.ride.points.map((p) => p.target), b.ride.points.map((p) => p.target));
});
test('Pause hält die Trainingszeit an, danach steigt das Ziel sanft', () => {
  const t = setup({ workout: workout(s(600, 1)) });
  t.go(60); t.ride.pause(t.now); t.go(30, 90);
  assert.equal(t.ride.elapsed, 60); assert.equal(t.ride.points.length, 60);
  assert.equal(t.ride.heldFor('user'), 30);
  t.ride.resume(t.now); assert.equal(t.ride.target, 100);
  t.go(5); assert.equal(t.ride.target, 150);
  t.go(5); assert.equal(t.ride.target, 200);
  t.go(5); assert.equal(t.ride.ease, null); assert.equal(t.ride.elapsed, 75);
});
test('Automatische Pause nach 3 Sekunden ohne Tritt, Lostreten genügt', () => {
  const t = setup({ workout: workout(s(600, 1)) });
  t.go(60); t.idle(20);
  assert.ok(t.ride.has('auto'));
  assert.ok(t.ride.elapsed >= 63 && t.ride.elapsed <= 63.5);
  const before = t.ride.elapsed;
  t.go(0.5); assert.ok(t.ride.running); assert.equal(t.ride.elapsed, before);
  t.go(1); assert.equal(t.ride.elapsed, before + 1);
});
test('Trittfrequenz 1 bei 0 W ist kein Treten: Die Fahrt startet nicht und geht nach einer Pause nicht weiter', () => {
  const idle = new Ride({ workout: null, ftp: 200, maxWatts: 400 }, 0);
  idle.measure({ at: 1000, power: 0, cadence: 1 }); assert.ok(idle.has('ready'));
  const t = setup(); t.go(60); t.idle(10);
  const before = t.ride.elapsed;
  t.turn(10, 0, 1);
  assert.ok(t.ride.has('auto')); assert.equal(t.ride.elapsed, before);
});
test('Beim Anfahren genügt Leistung, auch wenn die Trittfrequenz noch 0 meldet', () => {
  const t = setup(); t.go(60); t.idle(10);
  const before = t.ride.elapsed;
  t.turn(0.5, 50, 0); t.turn(5, 50, 0);
  assert.ok(t.ride.running); assert.equal(t.ride.elapsed, before + 5);
});
test('Locker treten mit wenig Watt ist keine Pause', () => {
  const t = setup(); t.go(10); t.turn(10, 5, 60);
  assert.ok(t.ride.running); assert.equal(t.ride.elapsed, 20);
});
test('Automatische Pause greift auch bei seltenen Aufrufen genau nach der Frist', () => {
  const t = setup(); t.go(10); t.idle(0.5); t.wait(60);
  assert.equal(t.ride.elapsed, 13.5); assert.equal(t.ride.points.length, 13);
});
test('Eine selbst gewählte Pause endet nicht durch Treten', () => {
  const t = setup(); t.go(10); t.ride.pause(t.now); t.idle(10); t.go(10);
  assert.ok(t.ride.has('user')); assert.equal(t.ride.elapsed, 10);
});
test('Abbruch hält an und macht an derselben Stelle weiter', () => {
  const t = setup({ workout: workout(s(600, 1)) });
  t.go(60); t.ride.connectionLost(t.now); t.wait(40);
  assert.equal(t.ride.elapsed, 60); assert.equal(t.ride.power, null);
  t.ride.connectionBack(t.now);
  assert.equal(t.ride.ease?.reason, 'lost'); assert.equal(t.ride.target, 100);
  t.go(10); assert.equal(t.ride.elapsed, 70); assert.equal(t.ride.target, 200);
});
test('Abbruch in der Pause: nach dem Verbinden bleibt die Pause', () => {
  const t = setup(); t.go(10); t.ride.pause(t.now); t.ride.connectionLost(t.now); t.wait(5); t.ride.connectionBack(t.now); t.go(5);
  assert.ok(!t.ride.running); assert.equal(t.ride.elapsed, 10);
});
test('Rückfrage beim Abbruch: die Fahrt läuft erst nach „Zurück“ weiter', () => {
  const t = setup(); t.go(10); t.ride.connectionLost(t.now); t.ride.ask(t.now); t.wait(5); t.ride.connectionBack(t.now); t.go(5);
  assert.equal(t.ride.elapsed, 10);
  t.ride.cancelAsk(t.now); t.go(5); assert.equal(t.ride.elapsed, 15);
});
test('Intensität wirkt sofort, bleibt in den Grenzen und ändert Gefahrenes nicht', () => {
  const t = setup({ workout: workout(s(60, 1), s(60, 0.5), s(60, 1.5)) });
  t.go(70); t.ride.setIntensity(1.1);
  assert.equal(t.ride.target, 110);
  assert.deepEqual(t.ride.steps.map((x) => x.intensity), [1, 1.1, 1.1]);
  t.ride.setIntensity(9); assert.equal(t.ride.intensity, 1.3);
  t.ride.setIntensity(0); assert.equal(t.ride.intensity, 0.5);
});
test('Sicherheitsgrenze gilt für Training und freies Fahren', () => {
  const t = setup({ workout: workout(s(60, 3)) }); assert.equal(t.ride.target, 400);
  const f = setup({ freeWatts: 150 });
  f.ride.setFreeWatts(900); assert.equal(f.ride.target, 400);
  f.ride.setFreeWatts(0); assert.equal(f.ride.target, 50);
});
test('Freies Fahren: jeder Zielwert wird ein Abschnitt, schnelles Tippen nur einer', () => {
  const t = setup({ freeWatts: 150 });
  t.go(60); t.ride.setFreeWatts(155); t.go(1); t.ride.setFreeWatts(160); t.go(59);
  assert.deepEqual(t.ride.steps.map((x) => [x.seconds, x.from]), [[60, 0.75], [60, 0.8]]);
  assert.equal(t.ride.planned, null);
});
test('Das Training endet genau mit dem letzten Schritt', () => {
  const t = setup({ workout: workout(s(60, 1), s(30, 0.5)) });
  t.go(200, 200, 7000);
  assert.ok(t.ride.done && !t.ride.running); assert.equal(t.ride.elapsed, 90); assert.equal(t.ride.points.length, 90);
});
test('Nach dem Training frei weiterfahren: dieselbe Fahrt, Ziel frei wählbar', () => {
  const t = setup({ workout: workout(s(60, 1), s(30, 0.52)) });
  t.go(100); t.ride.setIntensity(1.1);
  const before = t.ride.totals.meters; t.go(20); assert.equal(t.ride.totals.meters, before, 'die Frage hält die Zeit an');
  t.ride.continueFree(t.now);
  assert.ok(t.ride.free && t.ride.running); assert.equal(t.ride.freeWatts, 115);
  t.go(30); t.ride.setFreeWatts(150); t.go(60);
  assert.equal(t.ride.target, 150); assert.equal(t.ride.elapsed, 180); assert.equal(t.ride.points.length, 180);
  assert.ok(t.ride.totals.meters > before); assert.equal(t.ride.planned, 90);
  assert.deepEqual(t.ride.steps.map((x) => x.seconds), [60, 30, 30, 60]);
  t.ride.pause(t.now); t.go(10); assert.equal(t.ride.elapsed, 180);
});
test('Weiterfahren bei getrenntem KICKR wartet auf die Verbindung', () => {
  const t = setup({ workout: workout(s(60, 1)) }); t.go(70);
  t.ride.connectionLost(t.now); t.ride.continueFree(t.now); assert.ok(!t.ride.running);
  t.ride.connectionBack(t.now); t.go(10); assert.equal(t.ride.elapsed, 70);
});
test('Kennzahlen: Watt im 3-s-Mittel, km, Tempo, kcal, Puls', () => {
  const t = setup(); t.ride.measureHeartRate(t.now, 140);
  t.go(3600, 200, 1000);
  const sum = t.ride.totals, v = speedFromPower(200, 85);
  assert.equal(sum.seconds, 3600);
  assert.ok(Math.abs(sum.meters - v * 3600) < 5); assert.ok(Math.abs(sum.speed - v) < 0.01);
  assert.equal(Math.round(sum.kcal), 717); assert.equal(Math.round(sum.power!), 200);
  assert.equal(sum.heartRate, 140); assert.equal(t.ride.heartRate, null, 'veralteter Puls wird nicht gezeigt');
  t.go(1, 230, 1000); assert.equal(t.ride.power, 210);
  t.go(3, 260, 1000); assert.equal(t.ride.power, 260);
});
test('Momentanes Tempo folgt den Watt der letzten 3 Sekunden, nicht dem Durchschnitt', () => {
  const t = setup({ riderKg: 62 }); t.go(600, 100, 1000); t.go(3, 250, 1000);
  assert.equal(t.ride.speed, speedFromPower(250, 72));
  assert.ok(t.ride.totals.speed < speedFromPower(110, 72));
  t.wait(3); assert.equal(t.ride.speed, null, 'veraltete Werte werden nicht gezeigt');
  t.go(3, 250, 1000); t.ride.pause(t.now); assert.equal(t.ride.speed, 0, 'in der Pause steht das Rad');
  t.ride.resume(t.now); t.go(3, 200, 1000); assert.equal(t.ride.speed, speedFromPower(200, 72));
});
test('Kilometer kommen aus den Watt, das Tempo vom KICKR wird nur mitgeschrieben', () => {
  const t = setup({ riderKg: 62 });
  t.ride.measure({ at: t.now, power: 200, cadence: 90, speed: 10 }); t.wait(2);
  assert.equal(t.ride.totals.meters, speedFromPower(150, 72) + speedFromPower(200, 72), 'Fahrer plus 10 kg Rad; Lostreten mit 100 W zählt in Sekunde 1');
  assert.ok(t.ride.points.every((p) => p.trainerSpeed === 10));
});
test('Ohne Werte vom Trainer pausiert die Fahrt, ein schlafender Mac schreibt keine Fahrzeit', () => {
  const t = setup({ silenceMs: 5000 }); t.go(60); t.wait(3600);
  assert.equal(t.ride.elapsed, 65); assert.ok(t.ride.has('auto'));
  t.go(10.5); assert.equal(t.ride.elapsed, 75);
});
test('Fortsetzen: gleiche Zeit, Kilometer und Intensität, Ziel steigt sanft', () => {
  const plan = workout(s(60, 1), s(60, 0.5)), t = setup({ workout: plan });
  t.go(70); t.ride.setIntensity(1.1);
  const saved = structuredClone({ startedAt: t.ride.startedAt!, points: t.ride.points, state: t.ride.state });
  const ride = Ride.restore({ workout: plan, ftp: 200, maxWatts: 400 }, saved, t.now + 600_000);
  assert.equal(ride.elapsed, 70); assert.deepEqual(ride.totals, t.ride.totals); assert.ok(!ride.running);
  ride.measure({ at: t.now + 700_000, power: 0, cadence: 0 }); assert.equal(ride.elapsed, 70);
  ride.measure({ at: t.now + 701_000, power: 100, cadence: 80 });
  assert.ok(ride.running); assert.equal(ride.fullTarget, 110); assert.equal(ride.target, 55);
});
test('Fortsetzen beim freien Fahren und nach geschafftem Training', () => {
  const t = setup({ freeWatts: 150 }); t.go(30); t.ride.setFreeWatts(180); const state = structuredClone(t.ride.state); t.go(30);
  const free = Ride.restore({ workout: null, ftp: 200, maxWatts: 170 }, { startedAt: 1, points: t.ride.points, state }, t.now);
  assert.deepEqual(free.steps.map((x) => x.seconds), [30, 30]); assert.equal(free.target, 170, 'die Grenze aus dem Profil gilt');
  const plan = workout(s(20, 1)), d = setup({ workout: plan }); d.go(30);
  const done = Ride.restore({ workout: plan, ftp: 200, maxWatts: 400 }, { startedAt: 1, points: d.ride.points, state: d.ride.state }, d.now);
  assert.ok(done.done); done.continueFree(d.now); assert.ok(done.running);
});
