// Die Geräte der App: am Mac die echten über CoreBluetooth, im Browser über Web Bluetooth, im Demo-Modus der Simulator.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { BleHeartRateMonitor, FtmsTrainer, isTrainerName, NativeGatt, Simulator, WebGatt, type Device, type DeviceKind, type FoundDevice, type HeartRateMonitor, type KnownDevice, type Remote, type Trainer, type WebBluetooth, ZwiftClick } from '@cycling/bluetooth';
import { log } from '../speicher/protocol.ts';
import { readDocument } from '../speicher/store.ts';
import { Clock } from './clock.ts';
import { errorText } from './i18n.ts';
import { bridge, demo, store } from './platform.ts';
import { assignKey, DEFAULT_KEYS, directionOf, type RemoteAction, type RemoteKeys } from './remoteKeys.ts';

export const clock = new Clock();

/** Nur im Demo-Modus. */
export const simulator = demo ? new Simulator({ now: clock.now }) : null;
if (simulator) { simulator.pedalling = false; setInterval(() => simulator.advanceTo(clock.now()), 100); }

const FILE = 'geraete.json';
/** Bekannte Geräte. Trainer und Klicker gelten für alle, der Brustgurt je Profil. */
interface KnownFile { version: 1; trainer: KnownDevice | null; heartRate: Record<string, KnownDevice>; remote: KnownDevice | null; keys: RemoteKeys }
const LABEL: Record<DeviceKind, string> = { trainer: 'Smart-Trainer', heartRate: 'Brustgurt', remote: 'Klicker' };

const webBluetooth = () => (navigator as { bluetooth?: WebBluetooth }).bluetooth;
/** Nicht jeder Browser kann Bluetooth, Safari und Firefox zum Beispiel nicht. */
export const canRide = () => demo || bridge !== null || !!webBluetooth();

class RealDevices {
  readonly trainer: FtmsTrainer;
  readonly heartRate: BleHeartRateMonitor;
  readonly remote: ZwiftClick;
  private readonly native = bridge ? new NativeGatt(bridge) : null;
  private readonly web = bridge ? null : new WebGatt(webBluetooth, log);
  /** Der Browser zeigt seine eigene Geräteliste und vergisst die Auswahl beim Neuladen. */
  readonly chooser = !bridge;
  private known: KnownFile = { version: 1, trainer: null, heartRate: {}, remote: null, keys: DEFAULT_KEYS };
  private profileId: string | null = null;
  constructor() { const gatt = (this.native ?? this.web)!; this.trainer = new FtmsTrainer(gatt, log); this.heartRate = new BleHeartRateMonitor(gatt, log); this.remote = new ZwiftClick(gatt, log); }

  async load() { this.known = { ...this.known, ...(await readDocument<KnownFile>(store, FILE)) }; remoteKeys.set({ ...DEFAULT_KEYS, ...this.known.keys }); }
  async connect(profileId: string) {
    this.profileId = profileId;
    // Im Browser nur, was seit dem Laden der Seite schon einmal ausgewählt wurde
    const usable = (d: KnownDevice | null | undefined) => (d && (!this.web || this.web.has(d.id)) ? d : null);
    await Promise.all([this.trainer.choose(usable(this.known.trainer)), this.heartRate.choose(usable(this.known.heartRate[profileId])), this.remote.choose(usable(this.known.remote))]);
    for (const d of [this.trainer, this.heartRate, this.remote]) if (d.known) d.connect().catch(() => {});
  }
  search(kind: DeviceKind, onFound: (d: FoundDevice) => void) { return this.native!.scan(kind, (d) => { if (!this.isTrainer(kind, d)) onFound(d); }); }
  /** Der KICKR sendet auch einen Pulsdienst, taugt aber nicht als Brustgurt. */
  private isTrainer(kind: DeviceKind, d: KnownDevice) { return kind === 'heartRate' && (d.id === this.known.trainer?.id || isTrainerName(d.name)); }
  /** Name des zuletzt benutzten Geräts, damit man es in der Liste des Browsers wiederfindet. */
  lastName(kind: DeviceKind) { return (kind !== 'heartRate' ? this.known[kind] : this.profileId ? this.known.heartRate[this.profileId] : null)?.name ?? null; }
  /** Nur im Browser: zeigt dessen Geräteliste und verbindet. Direkt beim Tippen aufrufen. `false`: nichts ausgewählt. */
  async pickFromList(kind: DeviceKind, all = false) {
    // Auch das Warten auf einen schlafenden Klicker, egal welches Gerät gesucht wird
    const waiting = kind !== 'remote' && ['connecting', 'reconnecting'].includes(this.remote.state);
    if (waiting) void this.remote.disconnect();
    if (this[kind].state !== 'connected') void this[kind].disconnect(); // laufende Versuche stören die Suche
    let device: KnownDevice | null = null;
    try {
      const picked = await this.web!.pick(kind, all);
      if (picked && this.isTrainer(kind, picked)) throw new Error('Das ist der Trainer. Bitte wähle deinen Brustgurt');
      device = picked;
    } finally { if (waiting) this.remote.connect().catch(() => {}); if (!device && this[kind].known) this[kind].connect().catch(() => {}); } // beim bisherigen Gerät bleiben
    if (device) await this.pick(kind, device);
    return device !== null;
  }
  /** Merkt sich das Gerät und verbindet es. */
  async pick(kind: DeviceKind, { id, name, side }: KnownDevice & Pick<FoundDevice, 'side'>) {
    log(`${LABEL[kind]}: „${name}“ ausgewählt`);
    if (kind === 'remote') log(side === 'right' ? 'Klicker: meldet sich als der rechte' : side === 'left' ? 'Klicker: meldet sich als der linke' : 'Klicker: verrät nicht, ob er der rechte ist');
    if (kind !== 'heartRate') this.known[kind] = { id, name };
    else if (this.profileId) this.known.heartRate[this.profileId] = { id, name };
    await this[kind].choose({ id, name });
    this[kind].connect().catch(() => {});
    await this.save();
  }
  saveKeys(keys: RemoteKeys) { this.known.keys = keys; return this.save(); }
  private save() { return store.write(FILE, JSON.stringify(this.known)); }
}
/** Einstellungen des Klickers, gelten für alle Profile. */
export const remoteKeys = {
  current: DEFAULT_KEYS,
  listeners: new Set<() => void>(),
  set(keys: RemoteKeys) { remoteKeys.current = keys; remoteKeys.listeners.forEach((l) => l()); },
  assign: (action: RemoteAction, key: string) => remoteKeys.save(assignKey(remoteKeys.current, action, key)),
  async save(keys: RemoteKeys) { remoteKeys.set(keys); await realDevices?.saveKeys(keys); },
  subscribe: (l: () => void) => { remoteKeys.listeners.add(l); return () => { remoteKeys.listeners.delete(l); }; },
};
export const useRemoteKeys = () => useSyncExternalStore(remoteKeys.subscribe, () => remoteKeys.current);
const onRemoteChange = (l: () => void) => devices.remote.onState(l);
export const useRemoteInfo = () => ({ restarting: useSyncExternalStore(onRemoteChange, () => devices.remote.restarting), battery: useSyncExternalStore(onRemoteChange, () => devices.remote.battery) });
/** Meldet belegte Tasten als Schritt nach oben oder unten. */
export const onRemoteStep = (step: (direction: 1 | -1) => void) => devices.remote.onPress((key) => { const d = directionOf(remoteKeys.current, key); if (d) step(d); });

/** Nur mit echten Geräten: Suche und Auswahl. */
export const realDevices = demo ? null : new RealDevices();

export const devices: { trainer: Trainer; heartRate: HeartRateMonitor; remote: Remote } = simulator ?? realDevices!;

export function useConnection(device: Device) {
  return useSyncExternalStore((l) => device.onState(l), () => device.state);
}
/** Grund, warum das Verbinden gerade hängt. */
export function useProblem(device: Device) {
  return useSyncExternalStore((l) => device.onState(l), () => device.problem ?? null);
}
/** Auswahl über die Geräteliste des Browsers. `ended`: warum nichts ausgewählt wurde. */
export function usePicker(kind: DeviceKind) {
  const [state, setState] = useState<{ open: boolean; ended: 'nothing' | { error: string } | null }>({ open: false, ended: null }), round = useRef(0);
  const pick = (all = false) => {
    const mine = ++round.current, end = (ended: typeof state.ended) => { if (mine === round.current) setState({ open: false, ended }); };
    setState({ open: true, ended: null });
    realDevices!.pickFromList(kind, all).then((picked) => end(picked ? null : 'nothing'), (e: unknown) => end({ error: errorText(e) }));
  };
  const connected = useConnection(devices[kind]) === 'connected';
  useEffect(() => { if (connected) setState((s) => (s.ended ? { ...s, ended: null } : s)); }, [connected]);
  return { ...state, pick };
}
/** Verbindet die bekannten Geräte, sofern sie nicht schon verbunden sind. */
export function connectAll(profileId: string) {
  if (realDevices) { realDevices.connect(profileId).catch(() => {}); return; }
  for (const d of [devices.trainer, devices.heartRate, devices.remote]) if (d.state === 'disconnected') d.connect().catch(() => {});
}
