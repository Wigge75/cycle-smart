// Nur im Demo-Modus: Zeitraffer und Ereignisse, die sonst vom echten Rad kommen.
import { t, tr } from './i18n.ts';
import { useEffect, useReducer } from 'react';
import { clock, devices, simulator as maybeSimulator, useConnection, useRemoteKeys } from './devices.ts';
import { inBrowserApp, inMacApp, switchDemo } from './platform.ts';

const RECONNECT_MS = 12_000;
const simulator = maybeSimulator!;

export function PrototypeBar({ page }: { page: 'ride' | 'devices' | 'other' }) {
  const [, update] = useReducer((n: number) => n + 1, 0);
  const connected = useConnection(devices.trainer) === 'connected';
  const clicker = useConnection(devices.remote), keys = useRemoteKeys();
  useEffect(() => { if (page !== 'ride') { clock.speed = 1; simulator.pedalling = false; } update(); }, [page]);
  const act = (f: () => void) => () => { f(); update(); };
  return (
    <aside className="leiste" aria-label={t('Prototyp-Steuerung')} onPointerUp={() => requestAnimationFrame(() => (document.activeElement as HTMLElement | null)?.blur())}>
      <b>{inMacApp || inBrowserApp ? t('Demo') : t('Prototyp')}</b>
      {page === 'ride' ? <>
        <div role="group" aria-label={t('Zeitraffer')}>{[1, 10, 60].map((s) => <button key={s} type="button" aria-pressed={clock.speed === s} title={t('Zeit läuft {n}-fach', { n: s })} onClick={act(() => { clock.speed = s; })}>{s}×</button>)}</div>
        <div>
          <button type="button" disabled={!connected} title={t('Trainer verliert die Verbindung und verbindet sich nach 12 Sekunden neu')} onClick={act(() => { clock.speed = 1; simulator.dropTrainer(RECONNECT_MS); })}>{t('Abbruch')}</button>
          <button type="button" aria-pressed={!simulator.pedalling} title={t('Der simulierte Fahrer hört auf zu treten oder tritt wieder los')} onClick={act(() => { simulator.pedalling = !simulator.pedalling; })}>{simulator.pedalling ? t('Nicht treten') : t('Lostreten')}</button>
        </div>
      </> : page === 'devices' ? (
        <button type="button" aria-pressed={simulator.occupied} title={t('Beim nächsten Verbinden hält eine andere App den Trainer')} onClick={act(() => { simulator.occupied = !simulator.occupied; if (simulator.occupied && connected) void devices.trainer.disconnect(); })}>{t('Andere App belegt Trainer')}</button>
      ) : <span>{t('Geräte und Daten sind erfunden, Fahrten werden nicht gespeichert')}</span>}
      {page !== 'other' && <div role="group" aria-label={t('Klicker')}>
        {[...new Set([keys.up, keys.down, 'B'])].map((k) => <button key={k} type="button" disabled={clicker === 'disconnected' || clicker === 'connecting'} title={t('Taste am Klicker drücken')} onClick={act(() => simulator.press(k))}>{tr(k)}</button>)}
        <button type="button" disabled={clicker !== 'connected'} title={t('Der Klicker schläft ein, bis eine Taste gedrückt wird')} onClick={act(() => simulator.sleepRemote())}>{t('Klicker schläft')}</button>
      </div>}
      {(inMacApp || inBrowserApp) && page !== 'ride' && <button type="button" onClick={() => switchDemo(false)}>{t('Demo beenden')}</button>}
    </aside>
  );
}
