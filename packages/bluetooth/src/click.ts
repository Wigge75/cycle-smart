// Zwift Click v2, nur der rechte: Tastenmeldungen lesen. Ohne Verbindung, gilt für jede Umsetzung.
// Am echten Klicker gemessen am 30.12.2026. Zwift hat das Protokoll nicht veröffentlicht.
// Niemals den Firmware-Update-Modus (OAD) zum Wachhalten nutzen: Er kann den Reservespeicher der Firmware löschen.

export const CLICK = {
  service: 0xfc82,
  keys: '00000002-19ca-4651-86e5-fa29dcdd09d1',
  command: '00000003-19ca-4651-86e5-fa29dcdd09d1',
  reply: '00000004-19ca-4651-86e5-fa29dcdd09d1',
} as const;
/** Ohne diese Begrüßung sendet der Klicker keine Tasten. */
export const GREETING = new TextEncoder().encode('RideOn');

/**
 * Startet den Klicker neu. Ohne das schläft er rund 60 s nach dem letzten Druck ein. Danach verbindet er sich von selbst wieder,
 * am Mac in zwei Versuchen nach rund 3,5 s.
 */
export const RESTART = Uint8Array.of(0x18);

const KEY_MESSAGE = 0x23, NAMES: Record<number, string> = { 4: 'A', 5: 'B', 6: 'Y', 7: 'Z', 12: 'Plus' };

/** Die gerade gedrückten Tasten, `null` bei jeder anderen Nachricht. Im Bitfeld heißt 0 gedrückt. */
export function parseKeys(v: DataView): Set<string> | null {
  if (v.byteLength < 3 || v.getUint8(0) !== KEY_MESSAGE || v.getUint8(1) !== 0x08) return null;
  let bits = 0, factor = 1;
  for (let i = 2; i < v.byteLength; i++) {
    const b = v.getUint8(i);
    bits += (b & 127) * factor; factor *= 128;
    if (b & 128) continue;
    const down = ~bits >>> 0, keys = new Set<string>();
    for (let k = 0; k < 32; k++) if ((down >>> k) & 1) keys.add(NAMES[k] ?? `Taste ${k}`);
    return keys;
  }
  return null; // abgeschnitten
}

/** Batteriestand in Prozent, `null` bei jeder anderen Nachricht. */
export const parseBattery = (v: DataView) => (v.byteLength >= 3 && v.getUint8(0) === 0x19 && v.getUint8(1) === 0x10 && v.getUint8(2) <= 100 ? v.getUint8(2) : null);

/**
 * Rechts oder links, nach der Geräteart in den Herstellerdaten der Werbung (Firma 0x094A, erstes Byte danach).
 * Am echten Klicker geprüft am 30.12.2026, von Zwift aber nicht dokumentiert. Deshalb nur warnen, nie aussperren.
 */
export const clickSide = (type: number | undefined): 'left' | 'right' | undefined => (type === 0x0a ? 'right' : type === 0x0b ? 'left' : undefined);
