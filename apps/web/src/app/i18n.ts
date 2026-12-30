// Sprache der Oberfläche. Im Quelltext stehen die deutschen Texte, en.ts enthält zu jedem die englische Fassung.
// Die Sprache steht beim Laden der Seite fest, ein Wechsel lädt sie neu.
import { EN, EN_MESSAGES } from './en.ts';
import { zusatz } from './zusatz.ts';

export type Language = 'de' | 'en';
/** `auto`: Deutsch auf deutschen Systemen, sonst Englisch. */
export type LanguageChoice = 'auto' | Language;
export type Text = keyof typeof EN;
type Names<S extends string> = S extends `${string}{${infer N}}${infer Rest}` ? N | Names<Rest> : never;
type Values = Record<string, string | number>;

const KEY = `${zusatz.prefix}-sprache`;
const pick = (choice: string | null | undefined): LanguageChoice => (choice === 'de' || choice === 'en' ? choice : 'auto');
export const languageFor = (choice: LanguageChoice, system: string): Language => (choice !== 'auto' ? choice : /^de\b/i.test(system) ? 'de' : 'en');

const root = typeof document === 'undefined' ? null : document.documentElement;
function savedChoice() { try { return localStorage.getItem(KEY); } catch { return null; } }
/** Die Mac-App trägt Wahl und Sprache in die Seite ein (main.swift), im Browser merkt sie sich der Browser. */
const byMac = root?.dataset.sprache !== undefined;
export const languageChoice = root ? pick(byMac ? root.dataset.sprache : savedChoice()) : 'auto';
export const language: Language = !root ? 'de' : byMac ? languageFor(pick(root.lang), 'de') : languageFor(languageChoice, navigator.language);
if (root) root.lang = language;
export function rememberLanguage(choice: LanguageChoice) { try { localStorage.setItem(KEY, choice); } catch { /* privates Fenster: bleibt automatisch */ } }

/** Für Datum, Uhrzeit und Zahlen. Englisch nach der Region des Geräts, etwa Großbritannien oder USA. */
export const locale = language === 'de' ? 'de-DE' : typeof navigator !== 'undefined' && /^en-/i.test(navigator.language) ? navigator.language : 'en-GB';

export const fill = (text: string, values: Values = {}) => text.replace(/\{(\w+)\}/g, (all, name: string) => String(values[name] ?? all));

/** Text der Oberfläche. Fehlt die englische Fassung oder ein Wert, meldet das die Typprüfung. */
export function t<K extends Text>(text: K, ...[values]: [Names<K>] extends [never] ? [] : [values: Record<Names<K>, string | number>]) {
  return fill(language === 'de' ? text : EN[text], values);
}

const EXACT = new Map<string, string>(Object.entries({ ...EN, ...EN_MESSAGES }));
/** Für feste Namen, die auch vom Nutzer oder Gerät kommen können: Zonen, Typen, Geräte. Unbekanntes bleibt. */
export const label = (text: string, to = language) => (to === 'de' ? text : EXACT.get(text) ?? text);

// Meldungen mit Werten, etwa „Zeile 12 ist nicht lesbar“: Die längste passende Vorlage gewinnt
const PATTERNS = Object.entries(EN_MESSAGES as Record<string, string>).filter(([de]) => de.includes('{')).sort(([a], [b]) => b.replace(/\{\w+\}/g, '').length - a.replace(/\{\w+\}/g, '').length)
  .map(([de, en]) => ({ en, names: [...de.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!), match: new RegExp(`^${de.split(/\{\w+\}/).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.*?)')}$`, 's') }));
/** Übersetzt Meldungen und Protokollzeilen aus den Paketen und dem Swift-Teil. Sie entstehen und liegen auf Deutsch. */
export function tr(text: string, to = language): string {
  if (to === 'de') return text;
  const exact = EXACT.get(text);
  if (exact !== undefined) return exact;
  for (const { en, names, match } of PATTERNS) {
    const found = match.exec(text);
    if (found) return fill(en, Object.fromEntries(names.map((n, i) => [n, tr(found[i + 1]!, to)])));
  }
  return text;
}
/** Grund eines Fehlers in der Sprache der Oberfläche. */
export const errorText = (e: unknown) => tr(e instanceof Error ? e.message : String(e));
