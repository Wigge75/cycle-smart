// Was Trainer und Pulsgurt vom Funk brauchen. Am Mac steckt CoreBluetooth dahinter (native.ts),
// im Browser Web Bluetooth (web.ts).
/** 16-Bit-Kennung, bei herstellereigenen Merkmalen die lange in Kleinbuchstaben. */
export type GattId = number | string;

export interface GattConnection {
  subscribe(service: GattId, characteristic: GattId, listener: (value: DataView) => void): Promise<void>;
  read(service: GattId, characteristic: GattId): Promise<DataView>;
  /** Schreibt mit Bestätigung, wenn das Merkmal sie anbietet. */
  write(service: GattId, characteristic: GattId, value: Uint8Array): Promise<void>;
  /**
   * Hinterlegt Befehle, die der native Teil noch sendet, wenn die Oberfläche es nicht mehr kann:
   * beim Schließen, Neuladen oder Absturz der Seite. Im Browser geht das nicht.
   */
  onExit?(service: GattId, characteristic: GattId, values: Uint8Array[]): Promise<void>;
}

export interface Gatt {
  /** `onLost` meldet jedes Ende der Verbindung, auch ein selbst ausgelöstes. */
  connect(id: string, onLost: () => void): Promise<GattConnection>;
  /** Trennt oder bricht den Aufbau ab. */
  cancel(id: string): void;
}

/** Ein Gerät, das der Nutzer schon einmal ausgewählt hat. */
export interface KnownDevice { id: string; name: string }

export type DeviceKind = 'trainer' | 'heartRate' | 'remote';
export interface FoundDevice extends KnownDevice {
  /** Signalstärke in dBm, näher an 0 ist stärker. */
  signal: number;
  /** Nur beim Zwift Click: welcher der beiden es laut Werbung ist. Fehlt, wenn er es nicht verrät. */
  side?: 'left' | 'right';
}
export interface Scanner {
  /** Meldet jedes passende Gerät, sobald es gefunden wird. Läuft, bis `stop` aufgerufen wird. */
  scan(kind: DeviceKind, onFound: (device: FoundDevice) => void): Promise<{ stop: () => void }>;
}
