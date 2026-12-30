import { errorText, locale, t, tr } from '../app/i18n.ts';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { fitFile, fitName, powerZone, pulseZone, workoutSeconds, type RideSummary } from '@cycling/core';
import { copyText, demo, intervals, onAppleTouch, saveFile, uploads, type Saved as Way } from '../app/platform.ts';
import { rideName, useApp, useNarrow, type FinishedRide } from '../app/context.ts';
import { clockText, dateText, km, kmh, timeText } from '../app/format.ts';
import { pulseStarts } from '../app/profiles.ts';
import { Hint } from '../bausteine/Hint.tsx';
import { Icon } from '../bausteine/Icon.tsx';
import { Linked } from '../bausteine/Linked.tsx';
import { Page } from '../bausteine/Page.tsx';
import { RideChart } from '../bausteine/WorkoutChart.tsx';
import { log } from '../speicher/protocol.ts';
import { plannedEvent } from '../speicher/uploads.ts';
import { seiten } from '../app/zusatzSeiten.tsx';
import { zusatz } from '../app/zusatz.ts';
import { SHARE_HINT } from './DataSection.tsx';
import { Fault } from './ProfilePage.tsx';

/** Protokoll der Fahrt als Text zum Verschicken. */
function protocolText({ journal: { head, log, endedAt }, summary: s }: FinishedRide) {
  const time = (at: number) => new Date(at).toLocaleTimeString(locale);
  return [
    t('{title} {app}, Fahrt {id}: {name}', { title: zusatz.name, app: head.app, id: head.id, name: rideName(s.name) }),
    t('{date}, {from} bis {to}, gefahren {time}', { date: dateText(new Date(head.startedAt)), from: time(head.startedAt), to: endedAt ? time(endedAt) : t('offen'), time: clockText(s.seconds) }),
    t('Strecke {km} km, Ø {watts} W, Ø Puls {bpm}', { km: (s.meters / 1000).toFixed(2), watts: s.power === null ? '–' : Math.round(s.power), bpm: s.heartRate === null ? '–' : Math.round(s.heartRate) }),
    t('Geräte: {trainer}, {belt}', { trainer: head.trainer, belt: head.heartRateMonitor ?? t('ohne Brustgurt') }), '',
    ...log.map((e) => `${time(e.at)}  ${tr(e.text)}`),
  ].join('\n');
}

const FILE_NOTE: Record<Way, string> = { saved: t('FIT-Datei gesichert'), shared: t('FIT-Datei weitergegeben'), started: t('Download gestartet') };
const ImportSteps = () => <><p>{t('So geht es bei Garmin Connect:')}</p><ol><li>{t('Öffne connect.garmin.com im Browser.')}</li><li>{t('Klick oben rechts auf die Wolke, dann auf „Daten importieren“.')}</li><li>{onAppleTouch ? t('Wähl die gesicherte FIT-Datei aus.') : t('Wähl die FIT-Datei aus deinen Downloads.')}</li></ol><p>{t('Bei Strava: Öffne strava.com/upload/select im Browser und wähl dort die FIT-Datei.')}</p></>;

/** Hochladen auf Knopfdruck, auch für ältere Fahrten. Es zählt das Konto der Person, die gefahren ist. */
function UploadSection({ ride: { journal } }: { ride: FinishedRide }) {
  const { id, rider } = journal.head;
  const connected = useSyncExternalStore(intervals!.subscribe, () => intervals!.of(rider.id) !== null);
  const upload = useSyncExternalStore(uploads!.subscribe, () => uploads!.of(id)), busy = useSyncExternalStore(uploads!.subscribe, () => uploads!.busy(id));
  const [error, setError] = useState('');
  const send = () => { setError(''); uploads!.send(id, rider.id).catch((e: unknown) => { log(`Hochladen: ${errorText(e)}`); setError(errorText(e)); }); };
  const again = upload !== null, why = error || (upload?.why && tr(upload.why));
  return (
    <section className="icu"><h2>intervals.icu</h2>
      <div role="status">{busy ? <><strong style={{ fontWeight: 600 }}>{t('Wird hochgeladen …')}</strong><p>{t('Du kannst die Seite schon verlassen.')}</p></>
        : upload?.state === 'done' ? <><strong style={{ fontWeight: 600 }}>{t('Bei intervals.icu angekommen')}</strong>{upload.unpaired && <p>{t('Dem geplanten Training ließ sie sich nicht zuordnen.')}</p>}</>
        : !connected ? <p><Linked href="#/profil" text={t('Verbinde im [Profil] intervals.icu, dann kannst du Fahrten direkt hochladen.')} /></p>
        : <>{why && <Fault>{why}</Fault>}
          <p>{upload?.state === 'waiting' ? t('Noch nicht hochgeladen. Die App versucht es von selbst weiter.') : again ? t('Das Hochladen hat nicht geklappt.') : plannedEvent(journal) ? t('Die Fahrt wird dort deinem geplanten Training zugeordnet.') : t('Von selbst geht es, wenn du es im Profil einschaltest.')}</p></>}</div>
      {connected && !busy && upload?.state !== 'done' && <button className="knopf" type="button" onClick={send}>{again ? t('Jetzt versuchen') : t('Zu intervals.icu hochladen')}</button>}
    </section>
  );
}

function Saved({ ride }: { ride: FinishedRide }) {
  const [note, setNote] = useState(''), [file, setFile] = useState<{ text: string; failed?: boolean }>({ text: '' });
  const copy = () => { copyText(protocolText(ride)).then(() => setNote(t('Kopiert')), () => setNote(t('Kopieren hat nicht geklappt'))); };
  const exportFit = async () => {
    setFile({ text: '' });
    try { const way = await saveFile(fitName(ride.journal, ride.name), fitFile(ride.journal)); if (way) setFile({ text: FILE_NOTE[way] }); }
    catch (e) { setFile({ text: t('Die FIT-Datei ließ sich nicht sichern: {why}', { why: errorText(e) }), failed: true }); }
  };
  return (
    <div className="unten">
      <section className="datei"><h2>{t('Als FIT-Datei')}</h2>
        <div className="reihe"><button className="knopf haupt" type="button" onClick={() => void exportFit()}><Icon name="laden" stroke={2.4} />{t('FIT-Datei sichern')}</button></div>
        <p role={file.failed ? 'alert' : 'status'} className={file.text ? undefined : 'soft'}>{file.text ? <strong style={{ fontWeight: 600 }}>{file.text}</strong> : t('Gespeichert ist die Fahrt schon. Die Datei ist für Garmin Connect, Strava und andere Plattformen.')}</p>
        {onAppleTouch && <p className="soft">{SHARE_HINT}</p>}
        <ImportSteps /></section>
      <div style={{ display: 'grid', gap: 28 }}>{seiten.SummarySection ? <seiten.SummarySection key={ride.journal.head.id} ride={ride} /> : uploads && <UploadSection key={ride.journal.head.id} ride={ride} />}<section className="icu"><h2>{t('Protokoll')}</h2><p>{t('Verbindungen, Abbrüche und Fehler dieser Fahrt.')}</p>
        <div className="reihe"><button className="knopf" type="button" onClick={copy}>{t('Protokoll kopieren')}</button><span role="status" className="soft">{note}</span></div></section></div>
    </div>
  );
}

/** Löschen mit Rückfrage, am Ende der Seite. */
export function RemoveRide({ ride }: { ride: RideSummary }) {
  const { removeRide } = useApp();
  const [asked, setAsked] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  if (!asked) return <button className="leise" type="button" style={{ alignSelf: 'flex-start' }} onClick={() => setAsked(true)}>{t('Fahrt löschen')}</button>;
  const run = async () => {
    setBusy(true); setError('');
    try { await removeRide(ride); } catch (e) { setError(t('Fehlgeschlagen: {why}', { why: errorText(e) })); setBusy(false); }
  };
  return (
    <Hint title={t('„{name}“ löschen?', { name: rideName(ride.name) })} action={<div className="reihe">
      <button className="knopf" type="button" disabled={busy} onClick={() => void run()}>{busy ? t('Löscht …') : t('Ja, löschen')}</button>
      <button className="leise" type="button" disabled={busy} onClick={() => { setAsked(false); setError(''); }}>{t('Abbrechen')}</button></div>}>
      {t('{time} und {km} km gehen endgültig verloren.', { time: clockText(ride.seconds), km: km(ride.meters) })} {uploads?.of(ride.id)?.state === 'done' && t('Bei intervals.icu bleibt die Fahrt erhalten.')} {seiten.removeRideNote} {error}
    </Hint>
  );
}

/** `back`: aus der Liste geöffnet, nicht gerade beendet. */
export function Summary({ ride, back }: { ride: FinishedRide; back?: boolean }) {
  const { profile } = useApp(), narrow = useNarrow();
  const { seconds, meters, speed, kcal, power, heartRate } = ride.totals;
  const [asked, setAsked] = useState(false), [uploaded, setUploaded] = useState(false);
  useEffect(() => { if (!profile.upload) return; const t = setTimeout(() => setUploaded(true), 2500); return () => clearTimeout(t); }, [profile.upload]);
  const watts = Math.round(power ?? 0), zone = powerZone(watts / ride.ftp);
  const bpm = heartRate === null ? null : Math.round(heartRate), pz = bpm === null ? 1 : pulseZone(bpm, pulseStarts(profile));
  const total = Math.max(seconds, ride.workout ? workoutSeconds(ride.workout) : 0);

  return (
    <Page id={back ? 'fahrten' : ''} title={back ? t('Fahrt') : t('Geschafft')} className="seite-zusammenfassung">
      {back && <a className="leise" href="#/fahrten" style={{ alignSelf: 'flex-start', gap: 6, textDecoration: 'none' }}><Icon name="zurueck" />{t('Alle Fahrten')}</a>}
      <div className="kopfzeile"><p className="datum">{dateText(ride.date)}, {timeText(ride.date)}</p><h1>{ride.name}</h1></div>
      <div className="zahlen">
        <div><div className="gross" style={{ color: `var(--z${zone})` }}><b>{watts}</b><span>W</span></div>
          <p style={{ marginTop: 22, fontWeight: 500 }}>{t('Durchschnitt')}, <span style={{ color: `var(--z${zone})`, fontWeight: 600 }}>Z{zone}</span></p></div>
        <div className="werte">
          <div className="wert"><b>{clockText(seconds)}</b><span>{seconds < total ? t('von {time}', { time: clockText(total) }) : t('Zeit')}</span></div>
          <div className="wert"><b>{km(meters)}</b><span>km</span></div>
          <div className="wert"><b>{kmh(speed)}</b><span>{t('Ø km/h')}</span></div>
          <div className="wert"><b>{bpm ?? '–'}</b><span>{bpm === null ? t('Kein Puls') : <>{t('Puls')}, <em style={{ color: `var(--z${pz})` }}>Z{pz}</em></>}</span></div>
          <div className="wert"><b>{Math.round(kcal)}</b><span>kcal</span></div>
        </div>
      </div>
      <RideChart steps={ride.steps} points={ride.points} ftp={ride.ftp} maxWatts={ride.maxWatts} width={Math.max(1, total)} height={narrow ? 80 : 90} />
      {!demo ? <Saved ride={ride} /> : <div className="unten">
        <section className="datei"><h2>{t('Als FIT-Datei')}</h2>
          <div className="reihe"><button className="knopf haupt" type="button" onClick={() => setAsked(true)}><Icon name="laden" stroke={2.4} />{t('FIT-Datei herunterladen')}</button></div>
          <p role="status" className={asked ? undefined : 'soft'}>{asked ? <strong style={{ fontWeight: 600 }}>{t('Es wurde keine Datei erzeugt, damit keine simulierte Fahrt auf einer Plattform landet. Echte Fahrten sicherst du in der Mac-App.')}</strong> : t('In der Demo ohne Funktion. Mit echten Fahrten geht es so:')}</p>
          <ImportSteps /></section>
        <section className="icu"><h2>intervals.icu</h2>
          <div role="status">{!profile.upload ? <><strong style={{ fontWeight: 600 }}>{t('Upload ist aus')}</strong></>
            : uploaded ? <><strong style={{ fontWeight: 600 }}>{t('Bei intervals.icu angekommen')}</strong><p>{t('Nur simuliert, es wurde nichts hochgeladen.')}</p></>
              : <><strong style={{ fontWeight: 600 }}>{t('Wird hochgeladen …')}</strong><p>{t('Du kannst die Seite schon verlassen.')}</p></>}</div>
          <a className="leise" href="#/profil">{t('Im Profil ändern')}</a></section>
      </div>}
      <RemoveRide key={ride.summary.id} ride={ride.summary} />
    </Page>
  );
}
