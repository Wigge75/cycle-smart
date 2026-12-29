import { t } from '../app/i18n.ts';
import { useState } from 'react';
import type { Profile } from '../app/profiles.ts';
import type { ImportData } from './DataSection.tsx';
import { NewProfile } from './NewProfile.tsx';

/** `onCreate` fehlt im Demo-Modus, dort gibt es nur die Beispielprofile. */
export function ProfileChoice({ profiles, onChoose, onCreate, onImport }: { profiles: Profile[]; onChoose: (p: Profile) => void; onCreate?: (p: Profile) => void; onImport: ImportData }) {
  const [creating, setCreating] = useState(false);
  if (onCreate && (creating || !profiles.length)) return <NewProfile onCreate={onCreate} onCancel={profiles.length ? () => setCreating(false) : undefined} onImport={profiles.length ? undefined : onImport} />;
  return (
    <div className="app"><div className="seite"><main className="seite-wahl">
      <h1>{t('Wer fährt heute?')}</h1>
      <ul>
        {profiles.map((p) => (
          <li key={p.id}><button className="person" type="button" onClick={() => onChoose(p)}><b>{p.name.split(' ')[0]}</b><span>FTP {p.ftp} W</span></button></li>
        ))}
      </ul>
      {onCreate && <button className="leise" type="button" style={{ alignSelf: 'flex-start' }} onClick={() => setCreating(true)}>{t('Neues Profil')}</button>}
    </main></div></div>
  );
}
