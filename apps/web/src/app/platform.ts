// Worauf die App läuft: in der Mac-App, im Browser mit echten Geräten (Adresse endet auf /app/) oder als Prototyp. Der Demo-Modus ist eine eigene Ansicht
// (`?demo`): Er lädt die Seite neu, kennt nur den Simulator und speichert nichts auf der Festplatte.
import type { NativeBridge, NativeEvent } from '@cycling/bluetooth';
import { RideArchive } from '../speicher/archive.ts';
import { log } from '../speicher/protocol.ts';
import type { Calendar } from './anschluss.ts';
import { zusatz } from './zusatz.ts';
import { Intervals, webIntervals, type IntervalsCall } from '../speicher/intervals.ts';
import { Uploads } from '../speicher/uploads.ts';
import { WorkoutStore } from '../speicher/workouts.ts';
import { MemoryStore, NativeStore, type FileStore } from '../speicher/store.ts';
import { browserDevice, WebStore } from '../speicher/web.ts';
import { rideName } from './context.ts';
import { label, rememberLanguage, type LanguageChoice } from './i18n.ts';
import { shareFile } from './share.ts';
import { ScreenLock, type WakeLockSource } from './awake.ts';

interface MessageHandler { postMessage(message: unknown): Promise<unknown> }
declare global {
  interface Window {
    webkit?: { messageHandlers?: { mac?: MessageHandler } };
    macEvent?: (event: NativeEvent) => void;
  }
}

const handler = typeof window === 'undefined' ? undefined : window.webkit?.messageHandlers?.mac;
export const inMacApp = !!handler;
/** Im Browser mit echten Geräten und Daten. */
export const inBrowserApp = !inMacApp && typeof location !== 'undefined' && /\/app\/(index\.html)?$/.test(location.pathname);
/** Simulator und Beispieldaten statt echter Geräte. Der Prototyp im Browser kennt nur das. */
export const demo = !(inMacApp || inBrowserApp) || new URLSearchParams(location.search).has('demo');

function createBridge(mac: MessageHandler): NativeBridge {
  const listeners: ((e: NativeEvent) => void)[] = [];
  window.macEvent = (e) => listeners.forEach((l) => l(e));
  return {
    // Swift meldet Fehler als reinen Text
    call: (op, args = {}) => mac.postMessage({ op, ...args }).catch((e: unknown) => { throw e instanceof Error ? e : new Error(String(e)); }),
    onEvent: (l) => { listeners.push(l); },
  };
}
export const bridge = handler ? createBridge(handler) : null;
export const store: FileStore = bridge && !demo ? new NativeStore((op, args) => bridge.call(op, args)) : inBrowserApp && !demo ? new WebStore(zusatz.database) : new MemoryStore();

export const ownWorkouts = new WorkoutStore(store);
const base64 = (bytes: Uint8Array) => { let binary = ''; for (const b of bytes) binary += String.fromCharCode(b); return btoa(binary); };
const extra = demo ? null : zusatz.start?.({ store, workouts: ownWorkouts, bridge }) ?? null;
/** Abgleich mit anderen Geräten. In Cycle Smart gibt es keinen (anschluss.ts). */
export const sync = extra?.sync ?? null;
/** Die Daten liegen nur im Speicher des Browsers, und den kann er löschen. Dann rät die App zum Export. */
export const onlyInBrowser = inBrowserApp && !demo && !sync;
/** Kalender von intervals.icu, nur mit echten Daten. Am Mac kennt nur der Swift-Teil die Adresse. */
const direct = demo || extra?.calendar ? null : new Intervals(store, bridge ? (path, key, file) => bridge.call('intervals', { path, key, ...(file && { data: base64(file) }) }) as ReturnType<IntervalsCall> : webIntervals);
export const intervals: Calendar | null = extra?.calendar ?? direct;
export const uploads = direct && new Uploads(store, direct, (id) => new RideArchive(store).read(id), rideName);
/** Für Texte wie „auf diesem iPad“. */
const browser = typeof navigator === 'undefined' ? 'Browser' : browserDevice(navigator.userAgent, navigator.maxTouchPoints);
/** iPad und iPhone. Bluetooth kann dort nur ein eigener Browser wie Bluefy, Dateien gehen über das Teilen-Menü. */
export const onAppleTouch = !inMacApp && (browser === 'iPad' || browser === 'iPhone');
export const thisDevice = label(inMacApp ? 'Mac' : browser === 'Browser' ? 'Gerät' : browser);

/** Lädt die Seite neu, dann gilt die Sprache überall, am Mac auch in Menü und Fenstern. */
export async function switchLanguage(choice: LanguageChoice) { if (bridge) await bridge.call('language', { choice }); else rememberLanguage(choice); location.reload(); }
export function switchDemo(on: boolean) { location.href = on ? '?demo#/start' : 'index.html#/start'; }
/** Im Browser kann die ganze Seite stillstehen, sobald sie nicht zu sehen ist. Die Mac-App läuft im Hintergrund weiter. */
export const stopsWhenHidden = inBrowserApp && !demo;
/** Nur im Browser. Am Mac hält der Swift-Teil den Bildschirm wach. */
export const screenLock = bridge || typeof document === 'undefined' ? null : new ScreenLock((navigator as { wakeLock?: WakeLockSource }).wakeLock, () => !document.hidden, log);
if (screenLock) document.addEventListener('visibilitychange', () => void screenLock.refresh());
/** Hält den Bildschirm wach und verhindert, dass macOS die App im Hintergrund bremst. */
export function keepAwake(on: boolean) { if (screenLock) screenLock.set(on); else bridge?.call('awake', { on }).catch(() => {}); }
/** Wie die Datei hinausging. `started`: Der Browser lädt sie herunter, ob es klappt, erfährt die App nicht. */
export type Saved = 'saved' | 'shared' | 'started';
/** Sichert eine Datei: am Mac über das Sichern-Fenster, auf iPad und iPhone über das Teilen-Menü, sonst als Download. `null`, wenn es abgebrochen wurde. */
export async function saveFile(name: string, bytes: Uint8Array): Promise<Saved | null> {
  if (bridge) return (await bridge.call('export', { name, data: base64(bytes) })) === true ? 'saved' : null;
  const shared = onAppleTouch ? await shareFile(navigator, name, bytes) : null;
  if (shared !== null) return shared ? 'shared' : null;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/octet-stream' })); link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  return 'started';
}
export async function copyText(text: string) { if (bridge) await bridge.call('copy', { text }); else await navigator.clipboard.writeText(text); }
