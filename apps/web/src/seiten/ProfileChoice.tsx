import { useState } from 'react';
import type { Profile } from '../app/profiles.ts';
import { NewProfile } from './NewProfile.tsx';

/** `onCreate` fehlt im Demo-Modus, dort gibt es nur die Beispielprofile. */
export function ProfileChoice({ profiles, onChoose, onCreate }: { profiles: Profile[]; onChoose: (p: Profile) => void; onCreate?: (p: Profile) => void }) {
  const [creating, setCreating] = useState(false);
  if (onCreate && (creating || !profiles.length)) return <NewProfile onCreate={onCreate} onCancel={profiles.length ? () => setCreating(false) : undefined} />;
  return (
    <div className="app"><div className="seite"><main className="seite-wahl">
      <h1>Wer fährt heute?</h1>
      <ul>
        {profiles.map((p) => (
          <li key={p.id}><button className="person" type="button" onClick={() => onChoose(p)}><b>{p.name.split(' ')[0]}</b><span>FTP {p.ftp} W</span></button></li>
        ))}
      </ul>
      {onCreate && <button className="leise" type="button" style={{ alignSelf: 'flex-start' }} onClick={() => setCreating(true)}>Neues Profil</button>}
    </main></div></div>
  );
}
