// Schreibt das FIT-Format: Kopf, dann je Art von Nachricht eine Beschreibung ihrer Felder und die Werte, am Ende eine Prüfsumme.
// Nur die Nachrichten und Felder, die eine Radfahrt für Garmin Connect braucht. Zahlen sind Little Endian.

/** Kennung, Länge in Bytes und der Wert, der „nicht vorhanden“ bedeutet. */
const ENUM = [0x00, 1, 0xff] as const, U8 = [0x02, 1, 0xff] as const, U16 = [0x84, 2, 0xffff] as const, U32 = [0x86, 4, 0xffffffff] as const, U32Z = [0x8c, 4, 0] as const;
type Base = typeof ENUM | typeof U8 | typeof U16 | typeof U32 | typeof U32Z;
/** Feldnummer, Typ und Faktor: 9,4 m/s mit Faktor 1000 steht als 9400 in der Datei. */
type Field = readonly [number: number, base: Base, scale?: number];

export const FIT_MESSAGES = {
  fileId: { number: 0, fields: { type: [0, ENUM], manufacturer: [1, U16], product: [2, U16], serialNumber: [3, U32Z], timeCreated: [4, U32] } },
  deviceInfo: { number: 23, fields: { timestamp: [253, U32], deviceIndex: [0, U8], manufacturer: [2, U16], serialNumber: [3, U32Z], product: [4, U16], sourceType: [25, ENUM] } },
  event: { number: 21, fields: { timestamp: [253, U32], event: [0, ENUM], eventType: [1, ENUM] } },
  record: { number: 20, fields: { timestamp: [253, U32], distance: [5, U32, 100], enhancedSpeed: [73, U32, 1000], power: [7, U16], cadence: [4, U8], heartRate: [3, U8] } },
  lap: { number: 19, fields: {
    messageIndex: [254, U16], timestamp: [253, U32], event: [0, ENUM], eventType: [1, ENUM], startTime: [2, U32], totalElapsedTime: [7, U32, 1000], totalTimerTime: [8, U32, 1000], totalDistance: [9, U32, 100],
    totalCalories: [11, U16], avgHeartRate: [15, U8], maxHeartRate: [16, U8], avgCadence: [17, U8], maxCadence: [18, U8], avgPower: [19, U16], maxPower: [20, U16], intensity: [23, ENUM], lapTrigger: [24, ENUM],
    sport: [25, ENUM], normalizedPower: [33, U16], subSport: [39, ENUM], totalWork: [41, U32], enhancedAvgSpeed: [110, U32, 1000], enhancedMaxSpeed: [111, U32, 1000] } },
  session: { number: 18, fields: {
    messageIndex: [254, U16], timestamp: [253, U32], event: [0, ENUM], eventType: [1, ENUM], startTime: [2, U32], sport: [5, ENUM], subSport: [6, ENUM], totalElapsedTime: [7, U32, 1000], totalTimerTime: [8, U32, 1000],
    totalDistance: [9, U32, 100], totalCalories: [11, U16], avgHeartRate: [16, U8], maxHeartRate: [17, U8], avgCadence: [18, U8], maxCadence: [19, U8], avgPower: [20, U16], maxPower: [21, U16], firstLapIndex: [25, U16],
    numLaps: [26, U16], trigger: [28, ENUM], normalizedPower: [34, U16], trainingStressScore: [35, U16, 10], intensityFactor: [36, U16, 1000], thresholdPower: [45, U16], totalWork: [48, U32], enhancedAvgSpeed: [124, U32, 1000], enhancedMaxSpeed: [125, U32, 1000] } },
  activity: { number: 34, fields: { timestamp: [253, U32], totalTimerTime: [0, U32, 1000], numSessions: [1, U16], type: [2, ENUM], event: [3, ENUM], eventType: [4, ENUM], localTimestamp: [5, U32] } },
} as const satisfies Record<string, { number: number; fields: Record<string, Field> }>;
type Kind = keyof typeof FIT_MESSAGES;
/** Fehlende oder nicht endliche Werte bleiben in der Datei leer. */
export type FitValues<K extends Kind> = { [F in keyof (typeof FIT_MESSAGES)[K]['fields']]: number | undefined };

/** CRC-16, wie es das FIT-Format verlangt. Über Daten samt angehängter Prüfsumme ergibt sie 0. */
export function fitChecksum(bytes: ArrayLike<number>, from = 0, to = bytes.length) {
  let crc = 0;
  for (let i = from; i < to; i++) {
    crc ^= bytes[i]!;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xa001 : crc >>> 1;
  }
  return crc;
}

export class FitWriter {
  private readonly bytes: number[] = [];
  /** Arten, deren Felder schon beschrieben sind. Ihre Stelle ist die Nummer in der Datei. */
  private readonly known: Kind[] = [];

  private put(value: number, size: number, to = this.bytes) { for (let i = 0; i < size; i++) to.push(Math.floor(value / 256 ** i) % 256); }

  write<K extends Kind>(kind: K, values: FitValues<K>) {
    const { number, fields } = FIT_MESSAGES[kind], all = Object.entries(fields) as [keyof FitValues<K>, Field][];
    let local = this.known.indexOf(kind);
    if (local < 0) {
      local = this.known.push(kind) - 1;
      this.bytes.push(0x40 | local, 0, 0); this.put(number, 2); this.bytes.push(all.length);
      for (const [, [field, [base, size]]] of all) this.bytes.push(field, size, base);
    }
    this.bytes.push(local);
    for (const [name, [, [, size, missing], scale = 1]] of all) {
      const value = values[name];
      // Der höchste Wert heißt „nicht vorhanden“, deshalb endet der Bereich davor
      this.put(value === undefined || !Number.isFinite(value) ? missing : Math.min(256 ** size - 2, Math.max(0, Math.round(value * scale))), size);
    }
  }
  finish(): Uint8Array {
    const head: number[] = [14, 0x20];
    this.put(2100, 2, head); this.put(this.bytes.length, 4, head); head.push(...[...'.FIT'].map((c) => c.charCodeAt(0)));
    this.put(fitChecksum(head), 2, head);
    const file = new Uint8Array(head.length + this.bytes.length + 2);
    file.set(head); file.set(this.bytes, head.length);
    const crc = fitChecksum(file, 0, file.length - 2);
    file[file.length - 2] = crc & 255; file[file.length - 1] = crc >>> 8;
    return file;
  }
}
