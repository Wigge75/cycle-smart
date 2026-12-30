import { errorText, t } from '../app/i18n.ts';
import { useState, useSyncExternalStore } from 'react';
import { useApp } from '../app/context.ts';
import { dateText, timeText } from '../app/format.ts';
import { thisDevice, uploads } from '../app/platform.ts';
import type { Calendar } from '../app/anschluss.ts';
import { Fault } from './ProfilePage.tsx';

/** Jeder gibt seinen Schlüssel selbst ein. Er bleibt auf diesem Gerät und wird nicht wieder angezeigt. Verwahrt ihn ein anderer Kalender woanders, sagen das `note` und `removeNote`. */
export function IntervalsSection({ intervals, note, removeNote }: { intervals: Calendar; note?: string; removeNote?: string }) {
  const { profile, updateProfile } = useApp(), calendar = useSyncExternalStore(intervals.subscribe, () => intervals.of(profile.id));
  const [replacing, setReplacing] = useState(false), [removing, setRemoving] = useState(false), [key, setKey] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const run = async (work: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await work(); setKey(''); setReplacing(false); setRemoving(false); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const save = () => { if (key.trim()) void run(() => intervals.connect(profile.id, key.trim())); else setError(t('Bitte den Schlüssel einfügen')); };
  /** Gilt sofort. Beim Ausschalten wird auch nichts mehr nachgeholt. */
  const setUpload = (on: boolean) => { updateProfile({ upload: on }); if (!on && uploads) void run(() => uploads!.forget(profile.id)); };
  const disconnect = async () => { await uploads?.forget(profile.id); await intervals.disconnect(profile.id); };
  const close = () => { setReplacing(false); setKey(''); setError(''); };

  return (
    <section className="abschnitt" aria-labelledby="intervalstitel"><h2 id="intervalstitel">intervals.icu</h2>
      {calendar && <div role="status">
        {calendar.problem === 'key' ? <Fault>{t('intervals.icu nimmt den Schlüssel nicht mehr an. Bitte ersetze ihn.')}</Fault>
          : calendar.problem ? <p>{t('intervals.icu ist gerade nicht erreichbar. Die App versucht es von selbst weiter.')}</p> : <p>{t('Deine geplanten Trainings erscheinen auf der Startseite.')}</p>}
        <p className="soft">{calendar.name ? t('Verbunden mit {name}', { name: calendar.name }) : t('Verbunden')}{calendar.fetchedAt !== null && `, ${t('zuletzt geholt {day}, {time}', { day: dateText(new Date(calendar.fetchedAt)), time: timeText(new Date(calendar.fetchedAt)) })}`}</p></div>}
      {!calendar || replacing ? <>
        <p className="soft">{note ?? t('Zeigt deine geplanten Radtrainings der nächsten zwei Wochen, und du kannst Fahrten hochladen. Das Konto dort ist kostenlos. Den Schlüssel findest du auf intervals.icu in den Einstellungen unter „Developer Settings“ als „API Key“. Er bleibt auf diesem {device}.', { device: thisDevice })}</p>
        <div className="reihe">
          <div className="feld"><label htmlFor="key">{t('Schlüssel')}</label><div className="eingabe"><input id="key" type="password" autoComplete="off" spellCheck={false} placeholder={t('Hier einfügen')} value={key} aria-invalid={!!error} aria-describedby="keyfehler" onChange={(e) => { setKey(e.target.value); setError(''); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } /* sonst speichert Enter das Profil */ }} /></div></div>
          <button className="knopf" type="button" disabled={busy} onClick={save}>{busy ? t('Prüft …') : t('Kalender verbinden')}</button>
          {replacing && <button className="leise" type="button" onClick={close}>{t('Abbrechen')}</button>}
        </div></>
        : removing ? <div className="reihe"><p>{removeNote ?? t('Schlüssel von diesem {device} löschen? Deine Trainings in intervals.icu bleiben.', { device: thisDevice })}</p>
          <button className="knopf" type="button" disabled={busy} onClick={() => void run(disconnect)}>{t('Ja, löschen')}</button><button className="leise" type="button" onClick={() => setRemoving(false)}>{t('Abbrechen')}</button></div>
        : <div className="reihe"><button className="knopf" type="button" onClick={() => setReplacing(true)}>{t('Schlüssel ersetzen')}</button><button className="leise" type="button" onClick={() => setRemoving(true)}>{t('Schlüssel löschen')}</button></div>}
      {uploads && calendar && <label className="schalter"><b>{t('Durchgeführte Fahrten zu intervals.icu automatisch hochladen')}</b><input type="checkbox" role="switch" checked={profile.upload} onChange={(e) => setUpload(e.target.checked)} /></label>}
      <div id="keyfehler" role="status">{error && <Fault>{error}</Fault>}</div>
    </section>
  );
}
