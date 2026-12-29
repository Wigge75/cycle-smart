// Die Geräte der App: am Mac die echten über CoreBluetooth, im Browser über Web Bluetooth, im Demo-Modus der Simulator.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { BleHeartRateMonitor, FtmsTrainer, isTrainerName, NativeGatt, Simulator, WebGatt, type Device, type DeviceKind, type FoundDevice, type HeartRateMonitor, type KnownDevice, type Trainer, type WebBluetooth } from '@cycling/bluetooth';
import { log } from '../speicher/protocol.ts';
import { readDocument } from '../speicher/store.ts';
import { Clock } from './clock.ts';
import { errorText } from './i18n.ts';
import { bridge, demo, store } from './platform.ts';

export const clock = new Clock();

/** Nur im Demo-Modus. */
export const simulator = demo ? new Simulator({ now: clock.now }) : null;
if (simulator) { simulator.pedalling = false; setInterval(() => simulator.advanceTo(clock.now()), 100); }

const FILE = 'geraete.json';
/** Bekannte Geräte. Der KICKR gilt für alle, der Brustgurt je Profil. */
interface KnownFile { version: 1; trainer: KnownDevice | null; heartRate: Record<string, KnownDevice> }

const webBluetooth = () => (navigator as { bluetooth?: WebBluetooth }).bluetooth;
/** Nicht jeder Browser kann Bluetooth, Safari und Firefox zum Beispiel nicht. */
export const canRide = () => demo || bridge !== null || !!webBluetooth();

class RealDevices {
  readonly trainer: FtmsTrainer;
  readonly heartRate: BleHeartRateMonitor;
  private readonly native = bridge ? new NativeGatt(bridge) : null;
  private readonly web = bridge ? null : new WebGatt(webBluetooth, log);
  /** Der Browser zeigt seine eigene Geräteliste und vergisst die Auswahl beim Neuladen. */
  readonly chooser = !bridge;
  private known: KnownFile = { version: 1, trainer: null, heartRate: {} };
  private profileId: string | null = null;
  constructor() { const gatt = (this.native ?? this.web)!; this.trainer = new FtmsTrainer(gatt, log); this.heartRate = new BleHeartRateMonitor(gatt, log); }

  async load() { this.known = { ...this.known, ...(await readDocument<KnownFile>(store, FILE)) }; }
  async connect(profileId: string) {
    this.profileId = profileId;
    // Im Browser nur, was seit dem Laden der Seite schon einmal ausgewählt wurde
    const usable = (d: KnownDevice | null | undefined) => (d && (!this.web || this.web.has(d.id)) ? d : null);
    await Promise.all([this.trainer.choose(usable(this.known.trainer)), this.heartRate.choose(usable(this.known.heartRate[profileId]))]);
    for (const d of [this.trainer, this.heartRate]) if (d.known) d.connect().catch(() => {});
  }
  search(kind: DeviceKind, onFound: (d: FoundDevice) => void) { return this.native!.scan(kind, (d) => { if (!this.isTrainer(kind, d)) onFound(d); }); }
  /** Der KICKR sendet auch einen Pulsdienst, taugt aber nicht als Brustgurt. */
  private isTrainer(kind: DeviceKind, d: KnownDevice) { return kind === 'heartRate' && (d.id === this.known.trainer?.id || isTrainerName(d.name)); }
  /** Name des zuletzt benutzten Geräts, damit man es in der Liste des Browsers wiederfindet. */
  lastName(kind: DeviceKind) { return (kind === 'trainer' ? this.known.trainer : this.profileId ? this.known.heartRate[this.profileId] : null)?.name ?? null; }
  /** Nur im Browser: zeigt dessen Geräteliste und verbindet. Direkt beim Tippen aufrufen. `false`: nichts ausgewählt. */
  async pickFromList(kind: DeviceKind) {
    if (this[kind].state !== 'connected') void this[kind].disconnect(); // laufende Versuche stören die Suche
    let device: KnownDevice | null = null;
    try {
      const picked = await this.web!.pick(kind);
      if (picked && this.isTrainer(kind, picked)) throw new Error('Das ist der Trainer. Bitte wähle deinen Brustgurt');
      device = picked;
    } finally { if (!device && this[kind].known) this[kind].connect().catch(() => {}); } // beim bisherigen Gerät bleiben
    if (device) await this.pick(kind, device);
    return device !== null;
  }
  /** Merkt sich das Gerät und verbindet es. */
  async pick(kind: DeviceKind, { id, name }: KnownDevice) {
    log(`${kind === 'trainer' ? 'Smart-Trainer' : 'Brustgurt'}: „${name}“ ausgewählt`);
    if (kind === 'trainer') this.known.trainer = { id, name };
    else if (this.profileId) this.known.heartRate[this.profileId] = { id, name };
    await this[kind].choose({ id, name });
    this[kind].connect().catch(() => {});
    await store.write(FILE, JSON.stringify(this.known));
  }
}
/** Nur mit echten Geräten: Suche und Auswahl. */
export const realDevices = demo ? null : new RealDevices();

export const devices: { trainer: Trainer; heartRate: HeartRateMonitor } = simulator ?? realDevices!;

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
  const pick = () => {
    const mine = ++round.current, end = (ended: typeof state.ended) => { if (mine === round.current) setState({ open: false, ended }); };
    setState({ open: true, ended: null });
    realDevices!.pickFromList(kind).then((picked) => end(picked ? null : 'nothing'), (e: unknown) => end({ error: errorText(e) }));
  };
  const connected = useConnection(devices[kind]) === 'connected';
  useEffect(() => { if (connected) setState((s) => (s.ended ? { ...s, ended: null } : s)); }, [connected]);
  return { ...state, pick };
}
/** Verbindet die bekannten Geräte, sofern sie nicht schon verbunden sind. */
export function connectAll(profileId: string) {
  if (realDevices) { realDevices.connect(profileId).catch(() => {}); return; }
  for (const d of [devices.trainer, devices.heartRate]) if (d.state === 'disconnected') d.connect().catch(() => {});
}
