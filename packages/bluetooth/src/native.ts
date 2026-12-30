// Funk über die Mac-App: bildet `Gatt` und die Suche auf die Swift-Brücke ab. Gegenstück: apps/mac/Bluetooth.swift
import { CLICK, clickSide } from './click.ts';
import { SERVICE } from './ftms.ts';
import type { DeviceKind, FoundDevice, Gatt, GattConnection, GattId, Scanner } from './gatt.ts';

export interface NativeBridge {
  call(op: string, args?: Record<string, unknown>): Promise<unknown>;
  onEvent(listener: (event: NativeEvent) => void): void;
}
export type NativeEvent =
  | { type: 'value'; id: string; service: string; characteristic: string; value: string }
  | { type: 'lost'; id: string }
  | { type: 'found'; id: string; name: string; signal: number; services: string[]; /** Geräteart aus den Herstellerdaten von Zwift. */ zwift?: number }
  | { type: 'voice'; command: 'up' | 'down' | 'pause' | 'resume' }
  /** `null`: hört wieder zu. */
  | { type: 'voiceState'; problem: string | null };

const uuid = (n: GattId) => (typeof n === 'string' ? n : n.toString(16).padStart(4, '0'));
const encode = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const decode = (s: string) => new DataView(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer);

const MATCH: Record<DeviceKind, { services: string[]; name: RegExp }> = {
  trainer: { services: [uuid(SERVICE.fitnessMachine), uuid(SERVICE.cyclingPower)], name: /^(Wahoo )?KICKR/i },
  heartRate: { services: [uuid(SERVICE.heartRate)], name: /^HRM/i },
  remote: { services: [uuid(CLICK.service)], name: /^Zwift Click/i },
};

/** Der KICKR CORE sendet auch einen Pulsdienst. Als Brustgurt gewählt, teilten sich beide eine Verbindung und trennten sich gegenseitig. */
export const isTrainerName = (name: string) => MATCH.trainer.name.test(name);

export class NativeGatt implements Gatt, Scanner {
  private readonly bridge: NativeBridge;
  private readonly live = new Map<string, { onLost: () => void; listeners: Map<string, (v: DataView) => void> }>();
  /** Alles, was sich schon als Trainer gezeigt hat. Der Mac meldet ein verbundenes Gerät je Dienst einzeln. */
  private readonly trainers = new Set<string>();
  private search: { kind: DeviceKind; onFound: (d: FoundDevice) => void } | null = null;

  constructor(bridge: NativeBridge) {
    this.bridge = bridge;
    bridge.onEvent((e) => {
      if (e.type === 'value') this.live.get(e.id)?.listeners.get(`${e.service}/${e.characteristic}`)?.(decode(e.value));
      else if (e.type === 'lost') { const l = this.live.get(e.id); this.live.delete(e.id); l?.onLost(); }
      else if (e.type === 'found' && this.search) {
        const m = MATCH[this.search.kind];
        if (isTrainerName(e.name) || e.services.some((s) => MATCH.trainer.services.includes(s))) this.trainers.add(e.id);
        if (this.search.kind === 'heartRate' && this.trainers.has(e.id)) return;
        if (e.services.some((s) => m.services.includes(s)) || m.name.test(e.name)) this.search.onFound({ id: e.id, name: e.name || 'Ohne Namen', signal: e.signal, ...(this.search.kind === 'remote' && { side: clickSide(e.zwift) }) });
      }
    });
  }

  async connect(id: string, onLost: () => void): Promise<GattConnection> {
    const listeners = new Map<string, (v: DataView) => void>();
    this.live.set(id, { onLost, listeners });
    await this.bridge.call('connect', { id });
    const at = (service: GattId, characteristic: GattId) => ({ id, service: uuid(service), characteristic: uuid(characteristic) });
    return {
      subscribe: async (s, c, listener) => { listeners.set(`${uuid(s)}/${uuid(c)}`, listener); await this.bridge.call('subscribe', at(s, c)); },
      read: async (s, c) => decode((await this.bridge.call('read', at(s, c))) as string),
      write: async (s, c, value) => { await this.bridge.call('write', { ...at(s, c), value: encode(value) }); },
      onExit: async (s, c, values) => { await this.bridge.call('onExit', { ...at(s, c), values: values.map(encode) }); },
    };
  }
  cancel(id: string) { this.live.delete(id); this.bridge.call('disconnect', { id }).catch(() => {}); }

  async scan(kind: DeviceKind, onFound: (device: FoundDevice) => void) {
    const search = { kind, onFound };
    this.search = search;
    await this.bridge.call('scan');
    return { stop: () => { if (this.search !== search) return; this.search = null; this.bridge.call('stopScan').catch(() => {}); } };
  }
}
