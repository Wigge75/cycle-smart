import { language, locale, t } from './i18n.ts';

/** 75 → „1:15“, 5088 → „1:24:48“ */
export function clockText(seconds: number) {
  const s = Math.max(0, Math.floor(seconds)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}
/** Dezimalzeichen der Sprache. */
export const withComma = (n: string) => (language === 'de' ? n.replace('.', ',') : n);
export const minutes = (seconds: number) => Math.round(seconds / 60);
export const oneDecimal = (x: number) => withComma(x.toFixed(1));
export const km = (meters: number) => oneDecimal(meters / 1000);
export const kmh = (metersPerSecond: number) => oneDecimal(metersPerSecond * 3.6);
export const durationText = (s: number) => (s < 60 ? `${s} s` : s % 60 ? `${clockText(s)} min` : `${s / 60} min`);
export const dateText = (d: Date) => d.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
export const weekday = (d: Date) => d.toLocaleDateString(locale, { weekday: 'long' });
/** In den nächsten Tagen genügt der Wochentag, danach steht das Datum dabei. */
export const dayText = (d: Date, now = new Date()) => (d.getTime() - now.getTime() < 6 * 86_400_000 ? weekday(d) : dateText(d));
/** Deutsch „14:05 Uhr“, englisch nur „14:05“ oder „2:05 PM“. */
export const timeText = (d: Date) => t('{time} Uhr', { time: d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) });
