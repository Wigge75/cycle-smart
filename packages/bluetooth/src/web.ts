// Funk im Browser, geprüft mit Bluefy auf dem iPad. Der Browser zeigt seine eigene Geräteliste und verlangt dafür jedes Mal einen Tipp.
// Er vergisst die Auswahl beim Neuladen, deshalb kennt diese Klasse nur Geräte, die seitdem ausgewählt wurden.
import { CLICK } from './click.ts';
import { SERVICE } from './ftms.ts';
import type { DeviceKind, Gatt, GattConnection, GattId, KnownDevice } from './gatt.ts';
import { UnusableError } from './link.ts';

// TypeScript kennt Web Bluetooth nicht. Hier steht nur, was die App benutzt.
interface WebCharacteristic extends EventTarget {
  readonly value?: DataView;
  readonly properties?: { write?: boolean; writeWithoutResponse?: boolean; notify?: boolean; indicate?: boolean };
  startNotifications(): Promise<unknown>;
  readValue(): Promise<DataView>;
  writeValueWithResponse?(value: Uint8Array): Promise<void>;
  writeValueWithoutResponse?(value: Uint8Array): Promise<void>;
  writeValue?(value: Uint8Array): Promise<void>;
}
interface WebService { getCharacteristic(id: GattId): Promise<WebCharacteristic> }
interface WebDevice extends EventTarget {
  readonly id: string;
  readonly name?: string;
  readonly gatt: { connect(): Promise<{ getPrimaryService(id: GattId): Promise<WebService> }>; disconnect(): void };
}
export interface WebSearch { filters?: { services?: GattId[]; namePrefix?: string }[]; acceptAllDevices?: boolean; optionalServices?: GattId[] }
export interface WebBluetooth { requestDevice(options: WebSearch): Promise<WebDevice> }

const CLICK_LONG = '0000fc82-0000-1000-8000-00805f9b34fb', named = { filters: [{ namePrefix: 'Zwift' }] };
/** Genau diese Formen nimmt Bluefy an. Mehrere Filter mit `optionalServices` lehnt es sofort ab, dann folgt die nächste Form. */
const SEARCH: Record<DeviceKind, WebSearch[]> = {
  trainer: [{ filters: [{ services: [SERVICE.fitnessMachine] }] }],
  heartRate: [{ filters: [{ services: [SERVICE.heartRate] }] }],
  remote: [{ ...named, optionalServices: [CLICK_LONG] }, { ...named, optionalServices: [CLICK.service] }, { filters: [{ services: [CLICK.service] }] }],
};
/** Ohne Filter, falls das Gerät in der gefilterten Liste fehlt. */
const SEARCH_ALL: WebSearch[] = [{ acceptAllDevices: true, optionalServices: [CLICK_LONG] }, { acceptAllDevices: true, optionalServices: [CLICK.service] }];
const LOST = 'gattserverdisconnected', VALUE = 'characteristicvaluechanged';
/** Endet die Auswahl schneller, hat nicht der Mensch abgebrochen, sondern der Browser abgelehnt. */
const INSTANT_MS = 1000;

/** Bluefy meldet manche Fehler ohne Text oder nur als Zahl. */
const reason = (e: unknown) => { if (typeof e === 'number') return String(e); const { name, message } = (e ?? {}) as { name?: string; message?: string }; return message || name || (typeof e === 'string' && e) || 'ohne Angabe'; };

/** Für das Protokoll: was das Merkmal laut Browser kann. */
const abilities = ({ properties: p }: WebCharacteristic) => (['write', 'writeWithoutResponse', 'notify', 'indicate'] as const).filter((k) => p?.[k]).join('+') || '?';
/**
 * Mit Bestätigung, außer das Merkmal kennt nur den Weg ohne. Sagt der Browser es nicht klar (in Bluefy kann die Angabe fehlen),
 * folgt nach einem Fehler der andere Weg.
 */
async function send(c: WebCharacteristic, value: Uint8Array) {
  const confirmed = () => (c.writeValueWithResponse ? c.writeValueWithResponse(value) : c.writeValue!(value));
  if (c.properties?.write || !c.writeValueWithoutResponse) return confirmed();
  if (c.properties?.writeWithoutResponse || c.properties?.write === false) return c.writeValueWithoutResponse(value);
  try { await confirmed(); } catch { await c.writeValueWithoutResponse(value); }
}

interface Live { device: WebDevice; end: () => void; cleanUp: (() => void)[] }

export class WebGatt implements Gatt {
  private readonly bluetooth: () => WebBluetooth | undefined;
  private readonly log: (text: string) => void;
  private readonly devices = new Map<string, WebDevice>();
  private readonly live = new Map<string, Live>();

  constructor(bluetooth: () => WebBluetooth | undefined, log: (text: string) => void) { this.bluetooth = bluetooth; this.log = log; }

  /** Lässt sich das Gerät ohne neue Auswahl verbinden? */
  has(id: string) { return this.devices.has(id); }

  /** Zeigt die Geräteliste des Browsers. Direkt beim Tippen aufrufen. `null`: nichts ausgewählt. `all`: jedes Gerät in der Nähe. */
  async pick(kind: DeviceKind, all = false): Promise<KnownDevice | null> {
    const bluetooth = this.bluetooth();
    if (!bluetooth) throw new Error('Dieser Browser kann kein Bluetooth');
    for (const options of all ? SEARCH_ALL : SEARCH[kind]) {
      const from = Date.now();
      try {
        const device = await bluetooth.requestDevice(options);
        this.devices.set(device.id, device);
        return { id: device.id, name: device.name || 'Ohne Namen' };
      } catch (e) {
        const ms = Date.now() - from;
        this.log(`Geräteliste nach ${ms} ms beendet: ${reason(e)}`);
        if (ms >= INSTANT_MS) return null;
      }
    }
    throw new Error('Die Geräteliste ging nicht auf. Ist Bluetooth eingeschaltet und für diesen Browser erlaubt?');
  }

  async connect(id: string, onLost: () => void): Promise<GattConnection> {
    const device = this.devices.get(id);
    if (!device) throw new UnusableError('muss neu ausgewählt werden');
    this.cancel(id);
    const live: Live = { device, cleanUp: [], end: () => { for (const f of live.cleanUp.splice(0)) f(); if (this.live.get(id) === live) this.live.delete(id); } };
    /** Bluefy kann nach dem Neuverbinden dieselben Objekte liefern. Ohne Abmelden kämen Werte dann doppelt. */
    const listen = (target: EventTarget, type: string, f: (e: Event) => void) => { target.addEventListener(type, f); live.cleanUp.push(() => target.removeEventListener(type, f)); };
    this.live.set(id, live);
    listen(device, LOST, () => { live.end(); onLost(); });

    const server = await device.gatt.connect().catch((e: unknown) => { throw new Error(`nicht erreichbar (${reason(e)})`); });
    if (this.live.get(id) !== live) {
      // Inzwischen abgebrochen. Läuft schon ein neuer Aufbau, gehört die Verbindung ihm
      if (!this.live.has(id)) this.hangUp(device);
      throw new Error('Verbinden abgebrochen');
    }
    // Am Wort „fehlt“ erkennt devices.ts ein Gerät, das nicht passt. Andere Fehler sind Funkprobleme
    const missing = (what: string) => (e: unknown) => { throw new Error((e as Error | null)?.name === 'NotFoundError' ? `${what} fehlt` : `${what} nicht lesbar (${reason(e)})`); };
    const services = new Map<GattId, WebService>(), characteristics = new Map<string, WebCharacteristic>();
    const find = async (s: GattId, c: GattId) => {
      const key = `${s}/${c}`, known = characteristics.get(key);
      if (known) return known;
      const service = services.get(s) ?? await server.getPrimaryService(s).catch(missing('Dienst'));
      services.set(s, service);
      const characteristic = await service.getCharacteristic(c).catch(missing('Merkmal'));
      characteristics.set(key, characteristic);
      return characteristic;
    };
    return {
      subscribe: async (s, c, listener) => {
        const characteristic = await find(s, c);
        if (this.live.get(id) !== live) throw new Error('Verbindung getrennt');
        listen(characteristic, VALUE, (e) => { const { value } = e.target as WebCharacteristic; if (value) listener(value); });
        await characteristic.startNotifications().catch((e: unknown) => { throw new Error(`Werte lassen sich nicht abonnieren (${reason(e)}, ${abilities(characteristic)})`); });
      },
      read: async (s, c) => (await find(s, c)).readValue(),
      write: async (s, c, value) => {
        const characteristic = await find(s, c);
        await send(characteristic, value).catch((e: unknown) => { throw new Error(`Senden klappt nicht (${reason(e)}, ${abilities(characteristic)})`); });
      },
    };
  }

  cancel(id: string) {
    const live = this.live.get(id);
    if (!live) return;
    live.end();
    this.hangUp(live.device);
  }
  private hangUp(device: WebDevice) { try { device.gatt.disconnect(); } catch { /* war schon getrennt */ } }
}
