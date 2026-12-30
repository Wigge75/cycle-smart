import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import { CLICK, parseBattery, parseKeys } from './click.ts';
import { ZwiftClick } from './devices.ts';
import type { FoundDevice, Gatt, GattConnection, GattId } from './gatt.ts';
import { NativeGatt, type NativeEvent } from './native.ts';

const dv = (...a: number[]) => new DataView(new Uint8Array(a).buffer);
const NONE = [0x23, 8, 0xff, 0xff, 0xff, 0xff, 0x0f], A = [0x23, 8, 0xef, 0xff, 0xff, 0xff, 0x0f], AZ = [0x23, 8, 0xef, 0xfe, 0xff, 0xff, 0x0f];
const settle = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); };
const pass = async (ms: number) => { for (let t = 0; t < ms; t += 250) { mock.timers.tick(250); await settle(); } };

/** Klicker, der erst verbindet, wenn ihn jemand weckt. */
class FakeClick implements Gatt {
  attempts = 0; written: string[] = []; fits = true;
  private wake: (() => void) | null = null; private lost: (() => void) | null = null; private listeners = new Map<GattId, (v: DataView) => void>();
  connect(_id: string, onLost: () => void) {
    this.attempts++; this.lost = onLost; this.listeners.clear();
    return new Promise<GattConnection>((done) => { this.wake = () => done({
      subscribe: async (_s, c, l) => { if (!this.fits) throw new Error('Dienst fehlt'); this.listeners.set(c, l); },
      read: async () => dv(), write: async (_s, _c, v) => { this.written.push(new TextDecoder().decode(v)); },
    }); });
  }
  cancel() { this.lost = null; }
  async press() { this.wake?.(); await settle(); }
  push(b: number[]) { this.listeners.get(CLICK.keys)?.(dv(...b)); }
  sleep() { const f = this.lost; this.lost = null; f?.(); }
}

test('Tasten: 0 heißt gedrückt, mehrere zugleich, Unbekanntes und Abgeschnittenes zählt nicht', () => {
  assert.deepEqual([...parseKeys(dv(...NONE))!], []); assert.deepEqual([...parseKeys(dv(...AZ))!], ['A', 'Z']);
  assert.deepEqual([...parseKeys(dv(0x23, 8, 0xff, 0xdf, 0xff, 0xff, 0x0f))!], ['Plus']);
  assert.equal(parseBattery(dv(0x19, 0x10, 85)), 85); assert.equal(parseBattery(dv(...A)), null); assert.equal(parseBattery(dv(0x19, 0x10, 200)), null);
  assert.equal(parseKeys(dv(0x19, 0x10, 5)), null); assert.equal(parseKeys(dv(0x23, 8, 0xff)), null);
});
test('Klicker: wartet unbegrenzt auf das Wecken, Halten zählt einmal, der weckende Druck zählt mit', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 });
  try {
    const radio = new FakeClick(), click = new ZwiftClick(radio, () => {}), pressed: string[] = [];
    click.onPress((k) => pressed.push(k)); await click.choose({ id: 'C', name: 'Zwift Click' }); void click.connect();
    await pass(60_000); assert.equal(click.state, 'connecting'); assert.equal(radio.attempts, 1, 'keine Lücke, in der niemand lauscht');
    await radio.press(); assert.equal(click.state, 'connected'); assert.deepEqual(radio.written, ['RideOn']);
    radio.push(NONE); radio.push(A); radio.push(A); radio.push(AZ); radio.push(NONE); radio.push(A); assert.deepEqual(pressed, ['A', 'Z', 'A']);
    await pass(30_000); assert.equal(click.state, 'connected', 'Schweigen trennt nicht');
    radio.sleep(); assert.equal(click.state, 'reconnecting'); assert.equal(click.problem, null);
    await pass(600_000); assert.equal(radio.attempts, 2);
    await radio.press(); radio.push(A); radio.push(A); assert.deepEqual(pressed, ['A', 'Z', 'A', 'A']);
    await click.disconnect(); await pass(5000); assert.equal(click.state, 'disconnected'); assert.equal(radio.attempts, 2);
  } finally { mock.timers.reset(); }
});
test('Klicker wachhalten: startet nach 45 s ohne Druck neu, kommt von selbst zurück, nur solange es an ist', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 });
  try {
    const log: string[] = [], radio = new FakeClick(), click = new ZwiftClick(radio, (t) => log.push(t)), restarts = () => radio.written.filter((t) => t === '\x18').length;
    await click.choose({ id: 'C', name: 'Zwift Click' }); void click.connect(); await radio.press();
    await pass(40_000); assert.equal(restarts(), 0); click.keepAwake(true); await pass(4_000); radio.push(A); radio.push(NONE);
    await pass(44_000); assert.equal(restarts(), 0, 'ein Druck schiebt auf'); await pass(1_000); assert.equal(restarts(), 1); assert.ok(click.restarting);
    const quiet = log.length; radio.sleep(); await pass(3_000); assert.ok(click.restarting && click.state === 'reconnecting'); await radio.press();
    assert.ok(!click.restarting); assert.equal(click.state, 'connected'); assert.equal(log.length, quiet, 'steht nicht jede Minute im Protokoll');
    radio.push(A); await pass(45_000); assert.equal(restarts(), 1, 'nicht mitten im Halten'); radio.push(NONE); await pass(45_000); assert.equal(restarts(), 2);
    let told = 0; click.onState(() => told++); radio.sleep(); await pass(21_000); assert.ok(!click.restarting, 'kommt er nicht zurück, schläft er'); assert.ok(told >= 2); assert.match(log.at(-1)!, /nicht zurück/);
    await radio.press(); await pass(45_000); assert.equal(restarts(), 3); await pass(5_000); assert.ok(!click.restarting); assert.match(log.at(-1)!, /reagiert nicht/);
    click.keepAwake(false); assert.match(log.at(-1)!, /1-mal zum Wachhalten.*3,0 s/); radio.push(A); radio.push(NONE); await pass(120_000); assert.equal(restarts(), 3);
    radio.push([0x19, 0x10, 85]); assert.equal(click.battery, 85); await click.disconnect();
  } finally { mock.timers.reset(); }
});
test('Klicker: ein fremdes Gerät wird erkannt', async () => {
  const radio = new FakeClick(), click = new ZwiftClick(radio, () => {}); radio.fits = false;
  await click.choose({ id: 'C', name: 'Zwift Play' }); const connecting = click.connect(); void radio.press();
  await assert.rejects(connecting, /kein Zwift Click/); assert.equal(click.state, 'disconnected');
});
test('Klicker suchen: rechts und links nach den Herstellerdaten, ohne sie bleibt es offen', async () => {
  let emit!: (e: NativeEvent) => void; const found: FoundDevice[] = [];
  const gatt = new NativeGatt({ call: async () => true, onEvent: (l) => { emit = l; } }), search = await gatt.scan('remote', (d) => found.push(d));
  const see = (id: string, name: string, services: string[], zwift?: number) => emit({ type: 'found', id, name, signal: -50, services, ...(zwift !== undefined && { zwift }) });
  see('R', 'Zwift Click', ['fc82'], 0x0a); see('L', 'Zwift Click', ['fc82'], 0x0b); see('?', 'Zwift Click', []); see('K', 'KICKR CORE', ['1826']); see('H', 'HRM-Dual', ['180d']); search.stop();
  assert.deepEqual(found.map((d) => [d.id, d.side]), [['R', 'right'], ['L', 'left'], ['?', undefined]]);
});
