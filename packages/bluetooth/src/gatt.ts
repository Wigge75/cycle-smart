// Was Trainer und Pulsgurt vom Funk brauchen. Am Mac steckt CoreBluetooth dahinter (native.ts),
// im Browser Web Bluetooth (web.ts). Dienste und Merkmale sind die 16-Bit-Kennungen.

export interface GattConnection {
  subscribe(service: number, characteristic: number, listener: (value: DataView) => void): Promise<void>;
  read(service: number, characteristic: number): Promise<DataView>;
  /** Schreibt mit Bestätigung. */
  write(service: number, characteristic: number, value: Uint8Array): Promise<void>;
  /**
   * Hinterlegt Befehle, die der native Teil noch sendet, wenn die Oberfläche es nicht mehr kann:
   * beim Schließen, Neuladen oder Absturz der Seite. Im Browser geht das nicht.
   */
  onExit?(service: number, characteristic: number, values: Uint8Array[]): Promise<void>;
}

export interface Gatt {
  /** `onLost` meldet jedes Ende der Verbindung, auch ein selbst ausgelöstes. */
  connect(id: string, onLost: () => void): Promise<GattConnection>;
  /** Trennt oder bricht den Aufbau ab. */
  cancel(id: string): void;
}

/** Ein Gerät, das der Nutzer schon einmal ausgewählt hat. */
export interface KnownDevice { id: string; name: string }

export type DeviceKind = 'trainer' | 'heartRate';
export interface FoundDevice extends KnownDevice {
  /** Signalstärke in dBm, näher an 0 ist stärker. */
  signal: number;
}
export interface Scanner {
  /** Meldet jedes passende Gerät, sobald es gefunden wird. Läuft, bis `stop` aufgerufen wird. */
  scan(kind: DeviceKind, onFound: (device: FoundDevice) => void): Promise<{ stop: () => void }>;
}
