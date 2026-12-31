// Gemeinsame Schnittstelle für Trainer, Pulsgurt und Klicker. Die Oberfläche kennt nur diese Typen.
// Dahinter stecken CoreBluetooth (Mac-App), der Simulator (Demo) und Web Bluetooth (Browser).

/**
 * - `reconnecting`: ungewollt getrennt, die Umsetzung versucht es von selbst weiter
 * - `occupied`: eine andere App hält den KICKR
 */
export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'occupied';

export type Unsubscribe = () => void;

export interface Device {
  readonly name: string;
  readonly state: ConnectionState;
  /** Warum das Verbinden gerade nicht klappt, als Satz für die Oberfläche. */
  readonly problem?: string | null;
  /**
   * Verbindet und wartet, bis die Verbindung steht. Während `reconnecting` startet sofort ein neuer Versuch.
   * Im Browser muss das Gerät vorher in dessen Geräteliste ausgewählt sein, nach jedem Neuladen neu.
   */
  connect(): Promise<void>;
  /** Trennt gewollt, danach gibt es kein Neuverbinden. */
  disconnect(): Promise<void>;
  onState(listener: (state: ConnectionState) => void): Unsubscribe;
}

/** Ein Gerät darf Werte einzeln liefern; was fehlt, war in der Nachricht nicht enthalten. */
export interface TrainerData {
  /** Uhrzeit des Eingangs in ms. */
  at: number;
  /** Watt */
  power?: number;
  /** Tritte pro Minute */
  cadence?: number;
  /** m/s */
  speed?: number;
}

export interface Trainer extends Device {
  /**
   * Setzt die Zielwatt (ERG, FTMS 0x05). Nach jedem Verbinden gibt es kein Ziel:
   * Die Fahrt setzt es selbst neu, damit der Widerstand sanft ansteigt.
   */
  setTargetPower(watts: number): Promise<void>;
  /** Nimmt den Widerstand weg, etwa in der Pause (FTMS 0x08). */
  release(): Promise<void>;
  onData(listener: (data: TrainerData) => void): Unsubscribe;
}

export interface HeartRateData { at: number; bpm: number }
/** Eine Meldung des Gurts, wie sie ankam. Nur zum Aufzeichnen, damit sich falsche Pulswerte später untersuchen lassen. */
export interface BeltData {
  at: number;
  /** 0, wenn der Gurt keinen Puls findet. */
  bpm: number;
  /** Hautkontakt. `null`, wenn der Gurt ihn nicht meldet. */
  contact: boolean | null;
  /** Abstände zwischen den Herzschlägen in ms, ältester zuerst. Leer, wenn der Gurt keine sendet. */
  rr: number[];
}

export interface HeartRateMonitor extends Device {
  onData(listener: (data: HeartRateData) => void): Unsubscribe;
  /** Jede Meldung, auch ohne gültigen Puls. */
  onRaw(listener: (data: BeltData) => void): Unsubscribe;
}

/** Fernbedienung am Lenker. Sie schläft bei Nichtgebrauch ein, der Zustand ist dann `reconnecting`. */
export interface Remote extends Device {
  /** Eine Taste wurde gedrückt. Halten meldet sie nur einmal. */
  onPress(listener: (key: string) => void): Unsubscribe;
  /** Hält sie wach, solange das an ist. Kostet Batterie, deshalb nur während der Fahrt. */
  keepAwake(on: boolean): void;
  /** Kurz weg, weil sie zum Wachhalten neu startet. Sie kommt ohne Tastendruck zurück. Änderungen meldet `onState`. */
  readonly restarting: boolean;
  /** Prozent, `null` solange unbekannt. Änderungen meldet `onState`. */
  readonly battery: number | null;
}
