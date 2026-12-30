import { t } from '../app/i18n.ts';
import { useState } from 'react';
import type { Profile } from '../app/profiles.ts';
import { seiten } from '../app/zusatzSeiten.tsx';
import type { ImportData } from './DataSection.tsx';
import { NewProfile } from './NewProfile.tsx';

/** `onCreate` fehlt im Demo-Modus, dort gibt es nur die Beispielprofile. */
export function ProfileChoice({ profiles, onChoose, onCreate, onImport }: { profiles: Profile[]; onChoose: (p: Profile) => void; onCreate?: (p: Profile) => void; onImport: ImportData }) {
  const [creating, setCreating] = useState(false), [connecting, setConnecting] = useState(false), { connect } = seiten;
  const cancel = profiles.length ? () => setCreating(false) : undefined;
  if (onCreate && connect && (connecting || (connect.only && (creating || !profiles.length)))) return <connect.Page onReady={onCreate} onCancel={connecting ? () => setConnecting(false) : cancel} />;
  if (onCreate && (creating || !profiles.length)) return <NewProfile onCreate={onCreate} onCancel={cancel} connect={connect ? { label: connect.label, open: () => setConnecting(true) } : undefined} onImport={profiles.length ? undefined : onImport} />;
  return (
    <div className="app"><div className="seite"><main className="seite-wahl">
      <h1>{t('Wer fährt heute?')}</h1>
      <ul>
        {profiles.map((p) => (
          <li key={p.id}><button className="person" type="button" onClick={() => onChoose(p)}><b>{p.name.split(' ')[0]}</b><span>FTP {p.ftp} W</span></button></li>
        ))}
      </ul>
      {onCreate && !connect && <button className="leise" type="button" style={{ alignSelf: 'flex-start' }} onClick={() => setCreating(true)}>{t('Neues Profil')}</button>}
      {onCreate && connect && <div className="reihe">{!connect.only && <button className="leise" type="button" onClick={() => setCreating(true)}>{t('Neues Profil')}</button>}<button className="leise" type="button" onClick={() => setConnecting(true)}>{connect.label}</button></div>}
    </main></div></div>
  );
}
