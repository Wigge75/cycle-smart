import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import { CLICK } from './click.ts';
import { BleHeartRateMonitor, FtmsTrainer, ZwiftClick } from './devices.ts';
import { NOT_READY, SILENCE_MS, UNSTEADY } from './link.ts';
import type { TrainerData } from './types.ts';
import { WebGatt, type WebBluetooth } from './web.ts';

const failure = (name: string, message = '') => Object.assign(new Error(message), { name });
const data = (...b: number[]) => new DataView(new Uint8Array(b).buffer);

/** Merkmal, Gerät und Geräteliste wie im Browser. Die Objekte bleiben wie in Bluefy über Verbindungen hinweg dieselben. */
class FakeCharacteristic extends EventTarget {
  value?: DataView; notifying = false;
  onWrite: (b: number[]) => void = () => {};
  async startNotifications() { this.notifying = true; }
  async readValue() { return data(0, 0, 0xe8, 3, 1, 0); }
  async writeValueWithResponse(v: Uint8Array) { this.onWrite([...v]); }
  push(...b: number[]) { if (!this.notifying) return; this.value = data(...b); this.dispatchEvent(new Event('characteristicvaluechanged')); }
}
class FakeDevice extends EventTarget {
  id = 'K'; name = 'KICKR CORE 1'; connected = false; connects = 0; reachable = true; written: number[][] = [];
  readonly services: Map<number, Map<number, FakeCharacteristic>>;
  gatt = {
    connect: async () => { this.connects++; if (!this.reachable) throw failure('NetworkError'); this.connected = true; return { getPrimaryService: async (s: number) => {
      const found = this.services.get(s); if (!found) throw failure('NotFoundError', 'No Services');
      return { getCharacteristic: async (c: number) => { const r = found.get(c); if (!r) throw failure('NotFoundError', 'No Characteristics'); return r; } };
    } }; },
    disconnect: () => { this.drop(); },
  };
  constructor(services: Record<number, number[]>) {
    super();
    this.services = new Map(Object.entries(services).map(([s, cs]) => [Number(s), new Map(cs.map((c) => [c, new FakeCharacteristic()]))]));
    const control = this.services.get(0x1826)?.get(0x2ad9);
    if (control) control.onWrite = (b) => { this.written.push(b); queueMicrotask(() => control.push(0x80, b[0]!, 1)); };
  }
  drop() { if (!this.connected) return; this.connected = false; for (const s of this.services.values()) for (const c of s.values()) c.notifying = false; this.dispatchEvent(new Event('gattserverdisconnected')); }
  bike(power: number) { this.services.get(0x1826)!.get(0x2ad2)!.push(0x44, 0, 0x10, 0x0e, 180, 0, power, 0); }
}
const kickr = () => new FakeDevice({ 0x1826: [0x2ad9, 0x2ad2, 0x2ada, 0x2ad8] });
const settle = async () => { for (let i = 0; i < 80; i++) await Promise.resolve(); };
const pass = async (ms: number) => { for (let t = 0; t < ms; t += 250) { mock.timers.tick(250); await settle(); } };
function setup(device = kickr()) {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 });
  const asked: unknown[] = [], log: string[] = [], bluetooth: WebBluetooth = { requestDevice: async (o) => { asked.push(o); return device as unknown as Awaited<ReturnType<WebBluetooth['requestDevice']>>; } };
  return { device, asked, log, bluetooth, gatt: new WebGatt(() => bluetooth, (t) => log.push(t)) };
}
const timed = (name: string, f: () => Promise<void>) => test(name, async () => { try { await f(); } finally { mock.timers.reset(); } });

timed('Suche: genau die Form, die Bluefy annimmt', async () => {
  const { gatt, asked } = setup();
  assert.deepEqual(await gatt.pick('trainer'), { id: 'K', name: 'KICKR CORE 1' }); await gatt.pick('heartRate');
  assert.deepEqual(asked, [{ filters: [{ services: [0x1826] }] }, { filters: [{ services: [0x180d] }] }]);
  assert.ok(gatt.has('K') && !gatt.has('anderes'));
});
timed('Klicker: Lehnt Bluefy eine Form sofort ab, folgt die nächste, Abbrechen beendet die Suche', async () => {
  const { gatt, asked, bluetooth } = setup(), open = bluetooth.requestDevice;
  bluetooth.requestDevice = async (o) => { if (asked.length === 0) { asked.push(o); throw failure('TypeError'); } return open(o); };
  assert.equal((await gatt.pick('remote'))?.id, 'K'); assert.equal(asked.length, 2);
  let lists = 0; bluetooth.requestDevice = async () => { lists++; mock.timers.tick(3000); throw failure('NotFoundError'); };
  assert.equal(await gatt.pick('remote'), null); assert.equal(lists, 1);
  bluetooth.requestDevice = open; await gatt.pick('remote', true); assert.ok((asked.at(-1) as { acceptAllDevices?: boolean }).acceptAllDevices);
});
timed('Suche: Abbrechen ist kein Fehler, sofortiges Ablehnen schon, auch ohne Fehlertext', async () => {
  const { gatt, bluetooth, log } = setup();
  bluetooth.requestDevice = async () => { mock.timers.tick(3000); throw undefined; };
  assert.equal(await gatt.pick('trainer'), null); assert.match(log[0]!, /3000 ms.*ohne Angabe/);
  bluetooth.requestDevice = async () => { throw failure(''); };
  await assert.rejects(gatt.pick('trainer'), /ging nicht auf/);
  await assert.rejects(new WebGatt(() => undefined, () => {}).pick('trainer'), /kein Bluetooth/);
});
timed('KICKR: verbinden, steuern, nach einem Abbruch von selbst zurück, keine doppelten Werte', async () => {
  const { gatt, device, log } = setup(), trainer = new FtmsTrainer(gatt, (t) => log.push(t)), values: TrainerData[] = [];
  trainer.onData((d) => values.push(d));
  await trainer.choose(await gatt.pick('trainer')); await trainer.connect(); await settle();
  assert.deepEqual(device.written, [[0], [8, 1], [1], [0]]);
  await trainer.setTargetPower(150); assert.deepEqual(device.written.at(-1), [5, 150, 0]);
  device.bike(140); assert.equal(values.length, 1); assert.equal(values[0]!.power, 140);
  device.reachable = false; device.drop(); assert.equal(trainer.state, 'reconnecting');
  await pass(8000); assert.match(trainer.problem!, /nicht erreichbar \(NetworkError\)/);
  device.reachable = true; await pass(6000); assert.equal(trainer.state, 'connected');
  device.bike(145); assert.equal(values.length, 2, 'alte Verbindungen hören nicht mehr mit');
  await trainer.disconnect(); assert.equal(device.connected, false); await pass(20_000); assert.equal(trainer.state, 'disconnected');
});
timed('Seite im Hintergrund: Die Pause in den Werten trennt nicht, ein stummes Gerät danach schon', async () => {
  const { gatt, device } = setup(), trainer = new FtmsTrainer(gatt, () => {});
  await trainer.choose(await gatt.pick('trainer')); await trainer.connect(); await settle(); device.bike(100); await pass(1000);
  mock.timers.setTime(Date.now() + 97_000); await settle(); // alle Takte standen still
  await pass(3000); assert.equal(trainer.state, 'connected'); assert.equal(device.connects, 1);
  await pass(SILENCE_MS); assert.equal(device.connects, 2);
});
timed('Falsches Gerät wird erkannt, ein nicht ausgewähltes braucht die Liste', async () => {
  const { gatt } = setup(new FakeDevice({ 0x1818: [] })), trainer = new FtmsTrainer(gatt, () => {});
  await trainer.choose(await gatt.pick('trainer')); await assert.rejects(trainer.connect(), /nicht über FTMS steuern/); assert.equal(trainer.state, 'disconnected');
  await trainer.choose({ id: 'früher', name: 'KICKR' }); await assert.rejects(trainer.connect(), /neu ausgewählt/); assert.equal(trainer.state, 'disconnected');
});
timed('Abbrechen, während der Browser noch verbindet: Die späte Verbindung wird getrennt', async () => {
  const { gatt, device } = setup(), belt = new BleHeartRateMonitor(gatt, () => {}); let open!: () => void;
  const connect = device.gatt.connect; device.gatt.connect = () => new Promise<void>((r) => { open = r; }).then(connect);
  await belt.choose(await gatt.pick('heartRate')); belt.connect().catch(() => {}); await settle();
  await belt.disconnect(); open(); await settle();
  assert.equal(device.connected, false); assert.equal(belt.state, 'disconnected');
});

/** Klicker, der `life` ms nach der Begrüßung auflegt. */
function clicker(life: () => number) {
  const device = new FakeDevice({ [CLICK.service]: [] }), service = device.services.get(CLICK.service)! as unknown as Map<string, FakeCharacteristic>;
  for (const c of [CLICK.keys, CLICK.command, CLICK.reply]) service.set(c, new FakeCharacteristic());
  service.get(CLICK.command)!.onWrite = () => { setTimeout(() => device.drop(), life()); };
  return device;
}
timed('Klicker, der sofort wieder auflegt: Nach drei Versuchen ist Schluss, von Hand geht es weiter', async () => {
  let life = 300; const { gatt, device, log } = setup(clicker(() => life)), remote = new ZwiftClick(gatt, (t) => log.push(t));
  await remote.choose(await gatt.pick('remote')); await remote.connect(); await pass(60_000);
  assert.equal(device.connects, 3); assert.equal(remote.state, 'disconnected'); assert.equal(remote.problem, UNSTEADY); assert.match(log.at(-1)!, /keine weiteren Versuche/);
  life = 60_000; await remote.connect(); await pass(5 * 61_000); assert.equal(remote.state, 'connected', 'Einschlafen nach einer Minute zählt nicht'); assert.ok(device.connects >= 7);
});
timed('Klicker, der schon beim Einrichten auflegt: auch dann ist nach drei Versuchen Schluss, ein schlafender darf warten', async () => {
  const { gatt, device } = setup(clicker(() => 0)), remote = new ZwiftClick(gatt, () => {}), service = device.services.get(CLICK.service)! as unknown as Map<string, FakeCharacteristic>;
  service.get(CLICK.keys)!.startNotifications = async () => { device.drop(); await new Promise(() => {}); };
  await remote.choose(await gatt.pick('remote')); remote.connect().catch(() => {}); await pass(60_000);
  assert.equal(device.connects, 3); assert.equal(remote.problem, UNSTEADY);
  device.reachable = false; device.connects = 0; remote.connect().catch(() => {}); await pass(20_000);
  assert.equal(remote.state, 'connecting'); assert.ok(device.connects > 5);
});
timed('Klicker in Bluefy: Fehlt die Angabe zum Schreiben, folgt nach dem Fehler der Weg ohne Bestätigung', async () => {
  const { gatt, device, log } = setup(clicker(() => 60_000)), remote = new ZwiftClick(gatt, (t) => log.push(t));
  const command = (device.services.get(CLICK.service)! as unknown as Map<string, FakeCharacteristic>).get(CLICK.command)! as FakeCharacteristic & { properties?: object; writeValueWithoutResponse?: (v: Uint8Array) => Promise<void> }, sent: string[] = [];
  command.writeValueWithResponse = async () => { sent.push('mit'); throw 2; };
  await remote.choose(await gatt.pick('remote')); remote.connect().catch(() => {}); await pass(20_000);
  assert.equal(device.connects, 3); assert.equal(remote.problem, NOT_READY); assert.ok(log.some((l) => l.includes('Senden klappt nicht (2, ?)')), log.join());
  sent.length = 0; command.writeValueWithoutResponse = async () => { sent.push('ohne'); };
  await remote.connect(); assert.equal(remote.state, 'connected'); assert.deepEqual(sent, ['mit', 'ohne']);
  for (const [properties, way] of [[{ write: true, writeWithoutResponse: true }, 'mit'], [{ writeWithoutResponse: true }, 'ohne'], [{ write: false }, 'ohne']] as const) {
    await remote.disconnect(); sent.length = 0; command.properties = properties; command.writeValueWithResponse = async () => { sent.push('mit'); };
    await remote.connect(); assert.deepEqual(sent, [way]);
  }
});
