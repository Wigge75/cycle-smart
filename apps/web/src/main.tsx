import { errorText, t } from './app/i18n.ts';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/hanken-grotesk/wght.css';
import './stile/grund.css';
import './stile/seiten.css';
import './stile/fahrt.css';
import { App } from './App.tsx';
import { realDevices } from './app/devices.ts';
import { demo, inBrowserApp, intervals, ownWorkouts, store, sync, uploads } from './app/platform.ts';
import { loadProfiles } from './app/profiles.ts';
import { RideArchive } from './speicher/archive.ts';
import { log } from './speicher/protocol.ts';

addEventListener('error', (e) => log(`Fehler: ${e.message}`));
addEventListener('unhandledrejection', (e) => log(`Fehler: ${String(e.reason)}`));
document.documentElement.dataset.demo = String(demo);
const root = createRoot(document.getElementById('app')!);

async function start() {
  log(`App gestartet, Stand ${__APP_VERSION__}`);
  const archive = new RideArchive(store);
  const [profiles, rides] = await Promise.all([loadProfiles(), archive.load(), realDevices?.load(), intervals?.load(), uploads?.load(), sync?.load()]);
  await ownWorkouts.load(profiles.map((p) => p.id));
  if (rides.unreadable.length) log(`Nicht lesbar: ${rides.unreadable.join(', ')}`);
  // Bittet den Browser, die Daten nicht von selbst zu löschen
  if (inBrowserApp && !demo) navigator.storage?.persist?.().then((ok) => log(`Dauerhafter Speicher: ${ok ? 'ja' : 'nein'}`), () => {});
  root.render(<StrictMode><App archive={archive} start={{ profiles, rides }} /></StrictMode>);
}
start().catch((e: unknown) => root.render(
  <div className="app"><div className="seite"><main style={{ justifyContent: 'center' }}><div className="leer">
    <h1 className="titel">{t('Die App kann ihre Daten nicht lesen')}</h1><p>{errorText(e)}</p>
    <p>{t('Es wurde nichts gelöscht. Beende die App und starte sie noch einmal.')}</p>
  </div></main></div></div>,
));
