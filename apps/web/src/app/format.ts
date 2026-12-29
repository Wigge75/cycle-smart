/** 75 → „1:15“, 5088 → „1:24:48“ */
export function clockText(seconds: number) {
  const s = Math.max(0, Math.floor(seconds)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}
export const minutes = (seconds: number) => Math.round(seconds / 60);
export const oneDecimal = (x: number) => x.toFixed(1).replace('.', ',');
export const km = (meters: number) => oneDecimal(meters / 1000);
export const kmh = (metersPerSecond: number) => oneDecimal(metersPerSecond * 3.6);
export const durationText = (s: number) => (s < 60 ? `${s} s` : s % 60 ? `${clockText(s)} min` : `${s / 60} min`);
export const dateText = (d: Date) => d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
export const weekday = (d: Date) => d.toLocaleDateString('de-DE', { weekday: 'long' });
/** In den nächsten Tagen genügt der Wochentag, danach steht das Datum dabei. */
export const dayText = (d: Date, now = new Date()) => (d.getTime() - now.getTime() < 6 * 86_400_000 ? weekday(d) : dateText(d));
export const timeText = (d: Date) => d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
