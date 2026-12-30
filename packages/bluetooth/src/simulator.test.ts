import assert from 'node:assert/strict';
import test from 'node:test';
import { Simulator } from './simulator.ts';
import type { TrainerData } from './types.ts';

function setup() {
  let now = 0;
  const sim = new Simulator({ now: () => now, ftp: 250, maxHeartRate: 185 }), data: TrainerData[] = [], states: string[] = [];
  sim.trainer.onData((d) => data.push(d));
  sim.trainer.onState((s) => states.push(s));
  return { sim, data, states, run: (seconds: number) => { now += seconds * 1000; sim.advanceTo(now); } };
}

test('Verbindet verzögert und liefert erst dann Werte', async () => {
  const t = setup(), ready = t.sim.trainer.connect();
  t.run(1); assert.equal(t.data.length, 0); assert.equal(t.sim.trainer.state, 'connecting');
  t.run(1); await ready; assert.ok(t.data.length > 0);
  assert.deepEqual(t.states, ['connecting', 'connected']);
});
test('Leistung folgt dem Ziel verzögert', async () => {
  const t = setup(); void t.sim.trainer.connect(); t.run(20);
  await t.sim.trainer.setTargetPower(250);
  t.run(1); assert.ok(t.data.at(-1)!.power! < 200);
  t.run(15); assert.ok(Math.abs(t.data.at(-1)!.power! - 250) <= 8);
});
test('Abbruch: verbindet sich von selbst neu und hat danach kein Ziel', async () => {
  const t = setup(); void t.sim.trainer.connect(); t.run(5); await t.sim.trainer.setTargetPower(250);
  t.sim.dropTrainer(10_000); const n = t.data.length;
  t.run(9); assert.equal(t.sim.trainer.state, 'reconnecting'); assert.equal(t.data.length, n);
  await assert.rejects(t.sim.trainer.setTargetPower(100));
  t.run(20); assert.equal(t.sim.trainer.state, 'connected');
  assert.ok(t.data.at(-1)!.power! < 110);
});
test('„Jetzt verbinden“ kürzt das Warten ab', async () => {
  const t = setup(); void t.sim.trainer.connect(); t.run(5); t.sim.dropTrainer(60_000); t.run(1);
  const back = t.sim.trainer.connect(); t.run(2); await back; assert.equal(t.sim.trainer.state, 'connected');
});
test('Abbrechen und Trennen beenden das Neuverbinden', async () => {
  const t = setup(), waiting = assert.rejects(t.sim.trainer.connect()); await t.sim.trainer.disconnect(); await waiting;
  t.run(60); assert.equal(t.sim.trainer.state, 'disconnected');
});
test('Aufhören zu treten ergibt 0, der Puls sinkt langsam', () => {
  const t = setup(), bpm: number[] = []; t.sim.heartRate.onData((d) => bpm.push(d.bpm));
  void t.sim.trainer.connect(); void t.sim.heartRate.connect(); t.run(5); void t.sim.trainer.setTargetPower(250); t.run(200);
  const high = bpm.at(-1)!; assert.ok(high > 140 && high < 175);
  t.sim.pedalling = false; t.run(3); assert.deepEqual([t.data.at(-1)!.power, t.data.at(-1)!.cadence], [0, 0]);
  t.run(30); assert.ok(bpm.at(-1)! < high - 10);
});
test('Belegt durch eine andere App: Verbinden schlägt fehl, danach klappt es', async () => {
  const t = setup(); t.sim.occupied = true;
  const failed = assert.rejects(t.sim.trainer.connect()); t.run(2); await failed; assert.equal(t.sim.trainer.state, 'occupied');
  t.sim.occupied = false; const ok = t.sim.trainer.connect(); t.run(2); await ok; assert.equal(t.sim.trainer.state, 'connected');
});
test('Klicker: schläft, bis eine Taste ihn weckt, diese zählt mit', async () => {
  const t = setup(), pressed: string[] = []; t.sim.remote.onPress((k) => pressed.push(k));
  t.sim.press('A'); void t.sim.remote.connect(); t.run(2); assert.equal(t.sim.remote.state, 'connected'); t.sim.press('A');
  t.sim.sleepRemote(); t.run(600); assert.equal(t.sim.remote.state, 'reconnecting'); assert.deepEqual(pressed, ['A']);
  t.sim.press('Z'); t.run(2); assert.equal(t.sim.remote.state, 'connected'); assert.deepEqual(pressed, ['A', 'Z']);
});
