import type { ReactNode } from 'react';
import { devices, useConnection } from '../app/devices.ts';
import { useApp } from '../app/context.ts';
import { Icon } from './Icon.tsx';

const NAV = [['start', 'Start'], ['bibliothek', 'Bibliothek'], ['fahrten', 'Fahrten'], ['geraete', 'Geräte'], ['profil', 'Profil']] as const;

/** Rahmen aller Seiten außerhalb der Fahrt: Navigation oben am Mac, unten am Handy. */
export function Page({ id, title, status = 'immer', className = '', children }: { id: string; title: string; status?: 'immer' | 'handy' | 'nie'; className?: string; children: ReactNode }) {
  const { dark, updateProfile } = useApp();
  const kickr = useConnection(devices.trainer) === 'connected', belt = useConnection(devices.heartRate) === 'connected';
  return (
    <div className="app">
      <div className="seite">
        <header className="kopf" data-titel={title}>
          <nav aria-label="Hauptnavigation"><ul>
            {NAV.map(([key, label]) => <li key={key}><a href={`#/${key}`} aria-current={key === id ? 'page' : undefined}><Icon name={key} />{label}</a></li>)}
          </ul></nav>
          <div className="rechts">
            {status !== 'nie' && (
              <a className={status === 'handy' ? 'status nur-handy' : 'status'} href="#/geraete" aria-label={`Geräte: KICKR ${kickr ? 'verbunden' : 'getrennt'}, Brustgurt ${belt ? 'verbunden' : 'getrennt'}`}>
                <span><i className={kickr ? 'an' : ''} />KICKR</span><span><i className={belt ? 'an' : ''} />Puls</span>
              </a>
            )}
            <button className="knopf" type="button" onClick={() => updateProfile({ theme: dark ? 'hell' : 'dunkel' })}>{dark ? 'Hell' : 'Dunkel'}</button>
          </div>
        </header>
        <main className={`seite-${id || 'zusammenfassung'} ${className}`}>{children}</main>
      </div>
    </div>
  );
}
