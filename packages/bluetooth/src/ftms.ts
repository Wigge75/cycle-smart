// FTMS (Trainer) und Herzfrequenz: Nachrichten lesen und bauen. Ohne Verbindung, gilt für jede Umsetzung.
// Geprüft am KICKR CORE.

export const SERVICE = { fitnessMachine: 0x1826, cyclingPower: 0x1818, heartRate: 0x180d } as const;
export const CHARACTERISTIC = { bikeData: 0x2ad2, controlPoint: 0x2ad9, status: 0x2ada, powerRange: 0x2ad8, heartRate: 0x2a37 } as const;

export interface BikeData {
  /** m/s */
  speed?: number;
  cadence?: number;
  power?: number;
}

/** Indoor Bike Data (0x2AD2). Die ersten zwei Bytes sagen, welche Felder folgen. */
export function parseBikeData(v: DataView): BikeData {
  const flags = v.getUint16(0, true), data: BikeData = {};
  let i = 2;
  if (!(flags & 1)) { data.speed = v.getUint16(i, true) / 100 / 3.6; i += 2; } // Bit 0 ist umgekehrt: 0 heißt Tempo vorhanden
  if (flags & 2) i += 2; // Durchschnittstempo
  if (flags & 4) { data.cadence = v.getUint16(i, true) / 2; i += 2; }
  if (flags & 8) i += 2; // mittlere Trittfrequenz
  if (flags & 16) i += 3; // Strecke
  if (flags & 32) i += 2; // Widerstandsstufe
  if (flags & 64) data.power = Math.max(0, v.getInt16(i, true));
  return data;
}

/** Heart Rate Measurement (0x2A37). 0 heißt: kein Hautkontakt. */
export const parseHeartRate = (v: DataView) => (v.getUint8(0) & 1 ? v.getUint16(1, true) : v.getUint8(1));
/** Was der Gurt neben dem Puls noch meldet. Eine zu kurze Nachricht liefert, was da ist. */
export function parseBeltDetails(v: DataView): { contact: boolean | null; rr: number[] } {
  const flags = v.getUint8(0), rr: number[] = [];
  // Nach dem Puls folgt bei Bit 3 der Energieverbrauch, bei Bit 4 die Abstände in 1/1024 s
  if (flags & 16) for (let i = 1 + (flags & 1 ? 2 : 1) + (flags & 8 ? 2 : 0); i + 2 <= v.byteLength; i += 2) rr.push(Math.round((v.getUint16(i, true) * 1000) / 1024));
  return { contact: flags & 4 ? (flags & 2) !== 0 : null, rr };
}

/** Supported Power Range (0x2AD8) in Watt. */
export const parsePowerRange = (v: DataView): [min: number, max: number] => [v.getInt16(0, true), v.getInt16(2, true)];

export const COMMAND = {
  requestControl: [0x00],
  reset: [0x01],
  start: [0x07],
  stop: [0x08, 0x01],
  targetPower: (watts: number) => [0x05, watts & 0xff, (watts >> 8) & 0xff],
} as const;

export const RESULT = { ok: 1, unsupported: 2, invalid: 3, failed: 4, notPermitted: 5 } as const;
export const RESULT_TEXT: Record<number, string> = { 2: 'nicht unterstützt', 3: 'ungültiger Wert', 4: 'fehlgeschlagen', 5: 'keine Kontrolle' };

/** Antwort am Control Point: `80 <Befehl> <Ergebnis>`. */
export const parseReply = (v: DataView) => (v.byteLength >= 3 && v.getUint8(0) === 0x80 ? { command: v.getUint8(1), result: v.getUint8(2) } : null);
/** Machine Status (0x2ADA): Der Trainer hat uns die Kontrolle entzogen. */
export const CONTROL_LOST = 0xff;
