// Funk im Browser, geprüft mit Bluefy auf dem iPad. Der Browser zeigt seine eigene Geräteliste und verlangt dafür jedes Mal einen Tipp.
// Er vergisst die Auswahl beim Neuladen, deshalb kennt diese Klasse nur Geräte, die seitdem ausgewählt wurden.
import { SERVICE } from './ftms.ts';
import type { DeviceKind, Gatt, GattConnection, GattId, KnownDevice } from './gatt.ts';
import { UnusableError } from './link.ts';

// TypeScript kennt Web Bluetooth nicht. Hier steht nur, was die App benutzt.
interface WebCharacteristic extends EventTarget {
  readonly value?: DataView;
  startNotifications(): Promise<unknown>;
  readValue(): Promise<DataView>;
  writeValueWithResponse?(value: Uint8Array): Promise<void>;
  writeValue?(value: Uint8Array): Promise<void>;
}
interface WebService { getCharacteristic(id: GattId): Promise<WebCharacteristic> }
interface WebDevice extends EventTarget {
  readonly id: string;
  readonly name?: string;
  readonly gatt: { connect(): Promise<{ getPrimaryService(id: GattId): Promise<WebService> }>; disconnect(): void };
}
export interface WebBluetooth { requestDevice(options: { filters: { services: number[] }[] }): Promise<WebDevice> }

/** Den Klicker gibt es nur in der Mac-App. */
export type WebDeviceKind = Exclude<DeviceKind, 'remote'>;
const SEARCH: Record<WebDeviceKind, number> = { trainer: SERVICE.fitnessMachine, heartRate: SERVICE.heartRate };
const LOST = 'gattserverdisconnected', VALUE = 'characteristicvaluechanged';
/** Endet die Auswahl schneller, hat nicht der Mensch abgebrochen, sondern der Browser abgelehnt. */
const INSTANT_MS = 1000;

/** Bluefy meldet manche Fehler ohne Text. */
const reason = (e: unknown) => { const { name, message } = (e ?? {}) as { name?: string; message?: string }; return message || name || (typeof e === 'string' && e) || 'ohne Angabe'; };

interface Live { device: WebDevice; end: () => void; cleanUp: (() => void)[] }

export class WebGatt implements Gatt {
  private readonly bluetooth: () => WebBluetooth | undefined;
  private readonly log: (text: string) => void;
  private readonly devices = new Map<string, WebDevice>();
  private readonly live = new Map<string, Live>();

  constructor(bluetooth: () => WebBluetooth | undefined, log: (text: string) => void) { this.bluetooth = bluetooth; this.log = log; }

  /** Lässt sich das Gerät ohne neue Auswahl verbinden? */
  has(id: string) { return this.devices.has(id); }

  /** Zeigt die Geräteliste des Browsers. Direkt beim Tippen aufrufen. `null`: nichts ausgewählt. */
  async pick(kind: WebDeviceKind): Promise<KnownDevice | null> {
    const bluetooth = this.bluetooth(), from = Date.now();
    if (!bluetooth) throw new Error('Dieser Browser kann kein Bluetooth');
    try {
      // Genau diese Form nimmt Bluefy an. Mehrere Filter mit `optionalServices` lehnt es sofort ab
      const device = await bluetooth.requestDevice({ filters: [{ services: [SEARCH[kind]] }] });
      this.devices.set(device.id, device);
      return { id: device.id, name: device.name || 'Ohne Namen' };
    } catch (e) {
      const ms = Date.now() - from;
      this.log(`Geräteliste nach ${ms} ms beendet: ${reason(e)}`);
      if (ms < INSTANT_MS) throw new Error('Die Geräteliste ging nicht auf. Ist Bluetooth eingeschaltet und für diesen Browser erlaubt?');
      return null;
    }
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
        await characteristic.startNotifications();
      },
      read: async (s, c) => (await find(s, c)).readValue(),
      write: async (s, c, value) => {
        const characteristic = await find(s, c);
        await (characteristic.writeValueWithResponse ? characteristic.writeValueWithResponse(value) : characteristic.writeValue!(value));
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
