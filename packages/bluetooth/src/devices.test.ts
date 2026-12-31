import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import { BleHeartRateMonitor, FtmsTrainer } from './devices.ts';
import { parseBeltDetails, parseBikeData, parseHeartRate, parsePowerRange, parseReply } from './ftms.ts';
import type { Gatt, GattConnection, GattId } from './gatt.ts';
import { SILENCE_MS } from './link.ts';
import { NativeGatt, type NativeEvent } from './native.ts';
import type { BeltData, TrainerData } from './types.ts';

const dv = (...a: number[]) => new DataView(new Uint8Array(a).buffer);

test('Indoor Bike Data: Tempo in m/s, Trittfrequenz, Leistung', () => assert.deepEqual(parseBikeData(dv(0x44, 0, 0x10, 0x0e, 180, 0, 250, 0)), { speed: 10, cadence: 90, power: 250 }));
test('Indoor Bike Data: Felder dazwischen werden übersprungen, negative Watt sind 0', () => {
  assert.deepEqual(parseBikeData(dv(0xff, 0x03, 9, 9, 180, 0, 9, 9, 9, 9, 9, 9, 9, 250, 0, 9, 9, 9, 9, 9, 9, 9, 151)), { cadence: 90, power: 250 });
  assert.deepEqual(parseBikeData(dv(0x41, 0, 0xff, 0xff)), { power: 0 });
});
test('Puls, Wattbereich und Antwort', () => {
  assert.equal(parseHeartRate(dv(0, 151)), 151); assert.equal(parseHeartRate(dv(1, 44, 1)), 300);
  assert.deepEqual(parsePowerRange(dv(0, 0, 0xd0, 7, 1, 0)), [0, 2000]);
  assert.deepEqual(parseReply(dv(0x80, 5, 1)), { command: 5, result: 1 }); assert.equal(parseReply(dv(0x81, 5, 1)), null);
});

test('Gurt: Hautkontakt und Abstände der Herzschläge', () => {
  assert.deepEqual(parseBeltDetails(dv(0, 151)), { contact: null, rr: [] });
  assert.deepEqual(parseBeltDetails(dv(0x16, 60, 0, 4, 0, 2)), { contact: true, rr: [1000, 500] });
  assert.deepEqual(parseBeltDetails(dv(0x1d, 60, 0, 9, 9, 0, 4)), { contact: false, rr: [1000] }, 'Puls mit zwei Bytes, Energie dazwischen');
  assert.deepEqual(parseBeltDetails(dv(0x10, 60, 0, 4, 7)), { contact: null, rr: [1000] }, 'abgeschnitten');
});

/** KICKR im Speicher: verhält sich wie das echte Gerät, Störungen lassen sich einschalten. */
class FakeKickr implements Gatt {
  written: number[][] = [];
  exit: Uint8Array[] = [];
  attempts = 0;
  reachable = true;
  occupied = false;
  mute = false;
  /** Strom weg: Der Mac merkt es erst am gescheiterten Befehl. */
  broken = false;
  control = false;
  private onLost: (() => void) | null = null;
  private listeners = new Map<GattId, (v: DataView) => void>();
  async connect(_id: string, onLost: () => void): Promise<GattConnection> {
    this.attempts++;
    if (!this.reachable) throw new Error('nicht erreichbar');
    this.onLost = onLost; this.control = false; this.listeners.clear();
    return {
      subscribe: async (_s, c, l) => { this.listeners.set(c, l); },
      read: async () => dv(0, 0, 0xe8, 3, 1, 0), // 0 bis 1000 W
      write: async (_s, _c, v) => {
        if (this.broken) throw new Error('The connection has timed out unexpectedly.');
        const b = [...v]; this.written.push(b);
        if (this.mute) return;
        const allowed = b[0] === 0 ? !this.occupied : this.control;
        if (b[0] === 0 && allowed) this.control = true;
        if (b[0] === 1) this.control = false;
        queueMicrotask(() => this.push(0x2ad9, 0x80, b[0]!, allowed ? 1 : 5));
      },
      onExit: async (_s, _c, values) => { this.exit = values; },
    };
  }
  cancel() { this.onLost = null; }
  push(characteristic: number, ...bytes: number[]) { this.listeners.get(characteristic)?.(dv(...bytes)); }
  drop() { const f = this.onLost; this.onLost = null; f?.(); }
  bike(power: number) { this.push(0x2ad2, 0x44, 0, 0x10, 0x0e, 180, 0, power & 255, power >> 8); }
  get targets() { return this.written.filter((b) => b[0] === 5).map((b) => b[1]! + b[2]! * 256); }
}
const settle = async () => { for (let i = 0; i < 60; i++) await Promise.resolve(); };
const pass = async (ms: number) => { for (let t = 0; t < ms; t += 250) { mock.timers.tick(250); await settle(); } };

async function setup(connect = true) {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 });
  const kickr = new FakeKickr(), log: string[] = [], states: string[] = [], data: TrainerData[] = [];
  const trainer = new FtmsTrainer(kickr, (t) => log.push(t));
  await trainer.choose({ id: 'K', name: 'KICKR CORE 1' });
  trainer.onState((s) => states.push(s)); trainer.onData((d) => data.push(d));
  if (connect) { void trainer.connect(); await settle(); assert.equal(trainer.state, 'connected'); }
  return { kickr, trainer, log, states, data };
}
const real = (name: string, f: () => Promise<void>) => test(name, async () => { try { await f(); } finally { mock.timers.reset(); } });

real('Verbinden: Kontrolle holen, Restwiderstand lösen, Werte liefern', async () => {
  const t = await setup();
  assert.deepEqual(t.states, ['connecting', 'connected']); assert.equal(t.trainer.name, 'KICKR CORE 1');
  assert.deepEqual(t.kickr.written, [[0], [8, 1], [1], [0]]);
  assert.deepEqual(t.kickr.exit.map((v) => [...v]), [[8, 1], [1]], 'für das Ende der App hinterlegt');
  t.kickr.bike(210); assert.equal(t.data[0]!.power, 210); assert.equal(t.data[0]!.speed, 10);
});
real('Zielwatt: einmal starten, im Bereich des Geräts, überholte Werte entfallen', async () => {
  const t = await setup(); t.kickr.written = [];
  await t.trainer.setTargetPower(150); assert.deepEqual(t.kickr.written, [[7], [5, 150, 0]]);
  await t.trainer.setTargetPower(9999); assert.equal(t.kickr.targets.at(-1), 1000);
  t.kickr.written = []; void t.trainer.setTargetPower(200); void t.trainer.setTargetPower(210); await t.trainer.setTargetPower(220);
  assert.equal(t.kickr.targets.at(-1), 220); assert.ok(t.kickr.targets.length <= 2);
  t.kickr.written = []; await t.trainer.release(); assert.deepEqual(t.kickr.written, [[8, 1], [1], [0]]);
  await t.trainer.setTargetPower(100); assert.deepEqual(t.kickr.written.slice(3), [[7], [5, 100, 0]]);
});
real('Abbruch: verbindet sich selbst neu, holt die Kontrolle zurück, das neue Ziel kommt an', async () => {
  const t = await setup(); await t.trainer.setTargetPower(200); t.kickr.written = [];
  t.trainer.onState((s) => { if (s === 'connected') void t.trainer.setTargetPower(100); });
  t.kickr.reachable = false; t.kickr.drop(); assert.equal(t.trainer.state, 'reconnecting');
  await assert.rejects(t.trainer.setTargetPower(300));
  await pass(20_000); assert.equal(t.trainer.state, 'reconnecting'); assert.equal(t.trainer.problem, 'nicht erreichbar');
  t.kickr.reachable = true; await pass(6000);
  assert.equal(t.trainer.state, 'connected'); assert.equal(t.trainer.problem, null);
  assert.deepEqual(t.kickr.written, [[0], [7], [5, 100, 0]]);
  assert.ok(t.log.some((l) => /wieder verbunden/.test(l)));
});
real('Abbruch mitten in einem Befehl blockiert das nächste Ziel nicht', async () => {
  const t = await setup(); t.kickr.mute = true; const lost = assert.rejects(t.trainer.setTargetPower(200)); await settle();
  t.kickr.drop(); t.kickr.mute = false; await pass(1000); assert.equal(t.trainer.state, 'connected');
  await t.trainer.setTargetPower(180); assert.equal(t.kickr.targets.at(-1), 180);
  await pass(5000); await lost; assert.equal(t.trainer.state, 'connected');
});
real('„Jetzt verbinden“ kürzt die Pause ab', async () => {
  const t = await setup(); t.kickr.reachable = false; t.kickr.drop(); await pass(12_000);
  const n = t.kickr.attempts; t.kickr.reachable = true; const back = t.trainer.connect(); await settle();
  assert.equal(t.kickr.attempts, n + 1); await back; assert.equal(t.trainer.state, 'connected');
});
real('Kontrolle entzogen: neu anfordern und Ziel wiederherstellen', async () => {
  const t = await setup(); await t.trainer.setTargetPower(200); t.kickr.written = []; t.kickr.control = false;
  t.kickr.push(0x2ada, 0xff); await settle();
  assert.deepEqual(t.kickr.written, [[0], [7], [5, 200, 0]]);
});
real('KICKR schweigt: nach 10 Sekunden ohne Werte wird neu verbunden', async () => {
  const t = await setup(); t.kickr.bike(100); await pass(SILENCE_MS + 1500);
  assert.ok(t.states.includes('reconnecting')); await pass(1000); assert.equal(t.trainer.state, 'connected');
  await pass(60_000); assert.equal(t.states.filter((s) => s === 'reconnecting').length, 1, 'ohne neue Werte keine Endlosschleife');
});
real('KICKR beantwortet keine Befehle: neu verbinden', async () => {
  const t = await setup(); t.kickr.mute = true;
  t.trainer.setTargetPower(100).catch(() => {}); await pass(4250); t.trainer.setTargetPower(100).catch(() => {}); await pass(4250);
  assert.equal(t.trainer.state, 'reconnecting'); t.kickr.mute = false; await pass(1000); assert.equal(t.trainer.state, 'connected');
});
real('Andere App hält den KICKR', async () => {
  const t = await setup(false); t.kickr.occupied = true; const failed = assert.rejects(t.trainer.connect(), /andere App/);
  await pass(5000); await failed; assert.equal(t.trainer.state, 'occupied'); assert.match(t.trainer.problem!, /andere App/);
  t.kickr.occupied = false; await t.trainer.connect(); assert.equal(t.trainer.state, 'connected');
});
real('Trennen löst erst den Widerstand und bleibt getrennt', async () => {
  const t = await setup(); await t.trainer.setTargetPower(200); t.kickr.written = [];
  await t.trainer.disconnect(); assert.deepEqual(t.kickr.written.slice(0, 2), [[8, 1], [1]]);
  await pass(20_000); assert.equal(t.trainer.state, 'disconnected');
});
real('Ohne ausgewähltes Gerät wird nicht verbunden', async () => {
  const t = await setup(false); await t.trainer.choose(null); await assert.rejects(t.trainer.connect()); assert.equal(t.trainer.state, 'disconnected');
});
real('Brustgurt über die Mac-Brücke: suchen, Puls lesen, 0 gilt nicht', async () => {
  let emit!: (e: NativeEvent) => void; const calls: string[] = [], bpm: number[] = [], found: string[] = [];
  const gatt = new NativeGatt({ call: async (op) => { calls.push(op); return true; }, onEvent: (l) => { emit = l; } });
  const search = await gatt.scan('heartRate', (d) => found.push(d.name));
  emit({ type: 'found', id: 'K', name: 'KICKR CORE', signal: -40, services: ['1826'] }); emit({ type: 'found', id: 'H', name: 'HRM-Dual', signal: -50, services: ['180d'] });
  search.stop(); assert.deepEqual(found, ['HRM-Dual']);
  const belt = new BleHeartRateMonitor(gatt, () => {}); await belt.choose({ id: 'H', name: 'HRM-Dual' }); const raw: BeltData[] = []; belt.onData((d) => bpm.push(d.bpm)); belt.onRaw((d) => raw.push(d)); await belt.connect();
  const value = (b: number[]) => emit({ type: 'value', id: 'H', service: '180d', characteristic: '2a37', value: btoa(String.fromCharCode(...b)) });
  value([4, 0]); value([0x16, 141, 0, 2]); assert.deepEqual(bpm, [141]);
  assert.deepEqual(raw.map(({ at, ...d }) => d), [{ bpm: 0, contact: false, rr: [] }, { bpm: 141, contact: true, rr: [500] }]);
  emit({ type: 'lost', id: 'H' }); assert.equal(belt.state, 'reconnecting'); assert.deepEqual(calls.slice(0, 4), ['scan', 'stopScan', 'connect', 'subscribe']);
  await belt.disconnect();
});
real('Der KICKR sendet auch Puls, steht aber nicht in der Liste der Brustgurte', async () => {
  let emit!: (e: NativeEvent) => void; const belts: string[] = [], trainers: string[] = [];
  const gatt = new NativeGatt({ call: async () => true, onEvent: (l) => { emit = l; } });
  const all = () => {
    emit({ type: 'found', id: 'K', name: 'KICKR CORE 2', signal: 0, services: ['180d'] });
    // Ein Trainer mit anderem Namen, vom Mac je Dienst einzeln gemeldet
    emit({ type: 'found', id: 'T', name: 'Trainer', signal: 0, services: ['1826'] }); emit({ type: 'found', id: 'T', name: 'Trainer', signal: 0, services: ['180d'] });
    emit({ type: 'found', id: 'H', name: 'HRM-Dual', signal: -50, services: ['180d'] });
  };
  (await gatt.scan('heartRate', (d) => belts.push(d.id)).then((s) => { all(); return s; })).stop();
  (await gatt.scan('trainer', (d) => trainers.push(d.id)).then((s) => { all(); return s; })).stop();
  assert.deepEqual(belts, ['H']); assert.deepEqual([...new Set(trainers)], ['K', 'T']);
});
real('Stecker gezogen: Der gescheiterte Befehl steht mit Gerät im Protokoll, danach geht es weiter', async () => {
  const t = await setup(); await t.trainer.setTargetPower(150); t.kickr.broken = true;
  await assert.rejects(t.trainer.setTargetPower(160)); t.kickr.drop(); t.kickr.broken = false;
  assert.ok(t.log.includes('Smart-Trainer: Befehl nicht angekommen (The connection has timed out unexpectedly.)'));
  await pass(1000); assert.equal(t.trainer.state, 'connected'); await t.trainer.setTargetPower(160); assert.equal(t.kickr.targets.at(-1), 160);
});
