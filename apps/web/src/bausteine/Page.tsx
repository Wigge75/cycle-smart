import { t } from '../app/i18n.ts';
import type { ReactNode } from 'react';
import type { ConnectionState } from '@cycling/bluetooth';
import { devices, useConnection } from '../app/devices.ts';
import { useApp } from '../app/context.ts';
import { Dot } from './Dot.tsx';
import { Icon } from './Icon.tsx';

const NAV = [['start', t('Start')], ['bibliothek', t('Bibliothek')], ['fahrten', t('Fahrten')], ['geraete', t('Geräte')], ['profil', t('Profil')]] as const;

/** Rahmen aller Seiten außerhalb der Fahrt: Navigation oben am Mac, unten am Handy. */
export function Page({ id, title, status = 'immer', className = '', children }: { id: string; title: string; status?: 'immer' | 'handy' | 'nie'; className?: string; children: ReactNode }) {
  const { dark, updateProfile } = useApp();
  const trainer = useConnection(devices.trainer), belt = useConnection(devices.heartRate), remote = useConnection(devices.remote);
  const word = (state: ConnectionState) => (state === 'connected' ? t('verbunden') : t('getrennt')), states = { trainer: word(trainer), belt: word(belt), remote: word(remote) };
  const withRemote = remote !== 'disconnected'; // Den Klicker haben nicht alle
  return (
    <div className="app">
      <div className="seite">
        <header className="kopf" data-titel={title}>
          <nav aria-label={t('Hauptnavigation')}><ul>
            {NAV.map(([key, label]) => <li key={key}><a href={`#/${key}`} aria-current={key === id ? 'page' : undefined}><Icon name={key} />{label}</a></li>)}
          </ul></nav>
          <div className="rechts">
            {status !== 'nie' && (
              <a className={status === 'handy' ? 'status nur-handy' : 'status'} href="#/geraete" aria-label={withRemote ? t('Geräte: Trainer {trainer}, Brustgurt {belt}, Klicker {remote}', states) : t('Geräte: Trainer {trainer}, Brustgurt {belt}', states)}>
                <span><Dot state={trainer} />{t('Trainer')}</span><span><Dot state={belt} />{t('Puls')}</span>{withRemote && <span><Dot state={remote} />{t('Klicker')}</span>}
              </a>
            )}
            <button className="knopf" type="button" onClick={() => updateProfile({ theme: dark ? 'hell' : 'dunkel' })}>{dark ? t('Hell') : t('Dunkel')}</button>
          </div>
        </header>
        <main className={`seite-${id || 'zusammenfassung'} ${className}`}>{children}</main>
      </div>
    </div>
  );
}
