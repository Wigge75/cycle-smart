// Kennzahlen: Zonen, Tempo, Energie, gewichtete Leistung.

export type Zone = 1 | 2 | 3 | 4 | 5 | 6;
export const POWER_ZONE_LIMITS = [0.55, 0.75, 0.9, 1.05, 1.2] as const;
export const PULSE_ZONE_LIMITS = [0.6, 0.7, 0.8, 0.9] as const;
export const ZONE_NAMES = ['', 'Erholung', 'Grundlage', 'Tempo', 'Schwelle', 'VO2max', 'Anaerob'] as const;

const count = (value: number, limits: readonly number[]) => (1 + limits.filter((l) => value >= l - 1e-9).length) as Zone;
/** Leistungszone, `share` ist der Anteil vom FTP. */
export const powerZone = (share: number) => count(share, POWER_ZONE_LIMITS);
/** Pulszone; `starts` sind die Startwerte von Z2 bis Z5 in Schlägen pro Minute. */
export const pulseZone = (bpm: number, starts: readonly number[]) => count(bpm, starts);
/** Ganzzahlige Startwerte ab Z2, etwa für FTP oder Maximalpuls. */
export const zoneStarts = (max: number, limits: readonly number[]) => limits.map((l) => Math.ceil(l * max - 1e-9));
/** Grenzen für die Anzeige: [von, bis] je Zone, offen an beiden Enden. */
export const zoneRanges = (starts: readonly number[]): [number | null, number | null][] =>
  [...starts, null].map((s, i) => [i ? starts[i - 1]! : null, s === null ? null : s - 1]);

/** Tempo in m/s aus Watt: gedachte ebene Strecke ohne Wind (CdA 0,32, Rollwiderstand 0,005, 3 % Verlust im Antrieb). */
export function speedFromPower(watts: number, kg = 85) {
  if (!(watts > 0)) return 0;
  let a = 0, b = 25;
  for (let i = 0; i < 40; i++) {
    const v = (a + b) / 2;
    if (0.192 * v ** 3 + 0.005 * 9.81 * kg * v < watts * 0.97) a = v;
    else b = v;
  }
  return a;
}

/** Gewicht des gedachten Rads, kommt zum Fahrer dazu. */
export const BIKE_KG = 10;

/** Geschätzter Verbrauch aus der Arbeit am Pedal, bei 24 % Wirkungsgrad. */
export const kcalFromJoules = (joules: number) => joules / 4184 / 0.24;

/** Gewichtete Leistung (30-s-Mittel, vierte Potenz) aus Werten je Sekunde. */
export function normalizedPower(perSecond: readonly number[]) {
  if (!perSecond.length) return 0;
  let sum = 0, total = 0;
  for (let i = 0; i < perSecond.length; i++) {
    sum += perSecond[i]!;
    if (i >= 30) sum -= perSecond[i - 30]!;
    total += (sum / Math.min(30, i + 1)) ** 4;
  }
  return (total / perSecond.length) ** 0.25;
}
