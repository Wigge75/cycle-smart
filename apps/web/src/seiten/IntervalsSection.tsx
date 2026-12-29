import { useState, useSyncExternalStore } from 'react';
import { useApp } from '../app/context.ts';
import { dateText, timeText } from '../app/format.ts';
import { thisDevice } from '../app/platform.ts';
import type { Intervals } from '../speicher/intervals.ts';
import { Fault } from './ProfilePage.tsx';

/** Jeder gibt seinen Schlüssel selbst ein. Er bleibt auf diesem Gerät und wird nicht wieder angezeigt. */
export function IntervalsSection({ intervals }: { intervals: Intervals }) {
  const { profile } = useApp(), calendar = useSyncExternalStore(intervals.subscribe, () => intervals.of(profile.id));
  const [replacing, setReplacing] = useState(false), [removing, setRemoving] = useState(false), [key, setKey] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const run = async (work: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await work(); setKey(''); setReplacing(false); setRemoving(false); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const save = () => { if (key.trim()) void run(() => intervals.connect(profile.id, key.trim())); else setError('Bitte den Schlüssel einfügen'); };
  const close = () => { setReplacing(false); setKey(''); setError(''); };

  return (
    <section className="abschnitt" aria-labelledby="intervalstitel"><h2 id="intervalstitel">intervals.icu</h2>
      {calendar && <div role="status">
        {calendar.problem === 'key' ? <Fault>intervals.icu nimmt den Schlüssel nicht mehr an. Bitte ersetze ihn.</Fault>
          : calendar.problem ? <p>intervals.icu ist gerade nicht erreichbar. Die App versucht es von selbst weiter.</p> : <p>Deine geplanten Trainings erscheinen auf der Startseite.</p>}
        <p className="soft">Verbunden{calendar.name && ` mit ${calendar.name}`}{calendar.fetchedAt !== null && `, zuletzt geholt ${dateText(new Date(calendar.fetchedAt))}, ${timeText(new Date(calendar.fetchedAt))} Uhr`}</p></div>}
      {!calendar || replacing ? <>
        <p className="soft">Zeigt deine geplanten Radtrainings der nächsten zwei Wochen. Den Schlüssel findest du auf intervals.icu in den Einstellungen unter „Developer Settings“ als „API Key“. Er bleibt auf diesem {thisDevice}.</p>
        <div className="reihe">
          <div className="feld"><label htmlFor="key">Schlüssel</label><div className="eingabe"><input id="key" type="password" autoComplete="off" spellCheck={false} placeholder="Hier einfügen" value={key} aria-invalid={!!error} aria-describedby="keyfehler" onChange={(e) => { setKey(e.target.value); setError(''); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } /* sonst speichert Enter das Profil */ }} /></div></div>
          <button className="knopf" type="button" disabled={busy} onClick={save}>{busy ? 'Prüft …' : 'Kalender verbinden'}</button>
          {replacing && <button className="leise" type="button" onClick={close}>Abbrechen</button>}
        </div></>
        : removing ? <div className="reihe"><p>Schlüssel von diesem {thisDevice} löschen? Deine Trainings in intervals.icu bleiben.</p>
          <button className="knopf" type="button" disabled={busy} onClick={() => void run(() => intervals.disconnect(profile.id))}>Ja, löschen</button><button className="leise" type="button" onClick={() => setRemoving(false)}>Abbrechen</button></div>
        : <div className="reihe"><button className="knopf" type="button" onClick={() => setReplacing(true)}>Schlüssel ersetzen</button><button className="leise" type="button" onClick={() => setRemoving(true)}>Schlüssel löschen</button></div>}
      <div id="keyfehler" role="status">{error && <Fault>{error}</Fault>}</div>
    </section>
  );
}
