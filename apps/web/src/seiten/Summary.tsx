import { useEffect, useState } from 'react';
import { fitFile, fitName, powerZone, pulseZone, workoutSeconds } from '@cycling/core';
import { copyText, demo, saveFile } from '../app/platform.ts';
import { useApp, useNarrow, type FinishedRide } from '../app/context.ts';
import { clockText, dateText, km, kmh, timeText } from '../app/format.ts';
import { pulseStarts } from '../app/profiles.ts';
import { Icon } from '../bausteine/Icon.tsx';
import { Page } from '../bausteine/Page.tsx';
import { RideChart } from '../bausteine/WorkoutChart.tsx';

/** Protokoll der Fahrt als Text zum Verschicken. */
function protocolText({ journal: { head, log, endedAt }, summary: s }: FinishedRide) {
  const time = (at: number) => new Date(at).toLocaleTimeString('de-DE');
  return [
    `Cycle Smart ${head.app}, Fahrt ${head.id}: ${s.name}`,
    `${dateText(new Date(head.startedAt))}, ${time(head.startedAt)} bis ${endedAt ? time(endedAt) : 'offen'}, gefahren ${clockText(s.seconds)}`,
    `Strecke ${(s.meters / 1000).toFixed(2)} km, Ø ${s.power === null ? '–' : Math.round(s.power)} W, Ø Puls ${s.heartRate === null ? '–' : Math.round(s.heartRate)}`,
    `Geräte: ${head.trainer}, ${head.heartRateMonitor ?? 'ohne Brustgurt'}`, '',
    ...log.map((e) => `${time(e.at)}  ${e.text}`),
  ].join('\n');
}

const GarminSteps = () => <ol><li>Öffne connect.garmin.com im Browser.</li><li>Klick oben rechts auf die Wolke, dann auf „Daten importieren“.</li><li>Wähl die FIT-Datei aus deinen Downloads.</li></ol>;

function Saved({ ride }: { ride: FinishedRide }) {
  const [note, setNote] = useState(''), [file, setFile] = useState<{ text: string; failed?: boolean }>({ text: '' });
  const copy = () => { copyText(protocolText(ride)).then(() => setNote('Kopiert'), () => setNote('Kopieren hat nicht geklappt')); };
  const exportFit = async () => {
    setFile({ text: '' });
    try { if (await saveFile(fitName(ride.journal), fitFile(ride.journal))) setFile({ text: 'FIT-Datei gesichert' }); }
    catch (e) { setFile({ text: `Die FIT-Datei ließ sich nicht sichern: ${e instanceof Error ? e.message : String(e)}`, failed: true }); }
  };
  return (
    <div className="unten">
      <section className="datei"><h2>Zu Garmin Connect</h2>
        <div className="reihe"><button className="knopf haupt" type="button" onClick={() => void exportFit()}><Icon name="laden" stroke={2.4} />FIT-Datei sichern</button></div>
        <p role={file.failed ? 'alert' : 'status'} className={file.text ? undefined : 'soft'}>{file.text ? <strong style={{ fontWeight: 600 }}>{file.text}</strong> : 'Gespeichert ist die Fahrt schon. So kommt sie zu Garmin:'}</p>
        <GarminSteps /></section>
      <section className="icu"><h2>Protokoll</h2><p>Verbindungen, Abbrüche und Fehler dieser Fahrt.</p>
        <div className="reihe"><button className="knopf" type="button" onClick={copy}>Protokoll kopieren</button><span role="status" className="soft">{note}</span></div></section>
    </div>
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
    <Page id={back ? 'fahrten' : ''} title={back ? 'Fahrt' : 'Geschafft'} className="seite-zusammenfassung">
      {back && <a className="leise" href="#/fahrten" style={{ alignSelf: 'flex-start', gap: 6, textDecoration: 'none' }}><Icon name="zurueck" />Alle Fahrten</a>}
      <div className="kopfzeile"><p className="datum">{dateText(ride.date)}, {timeText(ride.date)} Uhr</p><h1>{ride.name}</h1></div>
      <div className="zahlen">
        <div><div className="gross" style={{ color: `var(--z${zone})` }}><b>{watts}</b><span>W</span></div>
          <p style={{ marginTop: 22, fontWeight: 500 }}>Durchschnitt, <span style={{ color: `var(--z${zone})`, fontWeight: 600 }}>Z{zone}</span></p></div>
        <div className="werte">
          <div className="wert"><b>{clockText(seconds)}</b><span>{seconds < total ? `von ${clockText(total)}` : 'Zeit'}</span></div>
          <div className="wert"><b>{km(meters)}</b><span>km</span></div>
          <div className="wert"><b>{kmh(speed)}</b><span>Ø km/h</span></div>
          <div className="wert"><b>{bpm ?? '–'}</b><span>{bpm === null ? 'Kein Puls' : <>Puls, <em style={{ color: `var(--z${pz})` }}>Z{pz}</em></>}</span></div>
          <div className="wert"><b>{Math.round(kcal)}</b><span>kcal</span></div>
        </div>
      </div>
      <RideChart steps={ride.steps} points={ride.points} ftp={ride.ftp} maxWatts={ride.maxWatts} width={Math.max(1, total)} height={narrow ? 80 : 90} />
      {!demo ? <Saved ride={ride} /> : <div className="unten">
        <section className="datei"><h2>Zu Garmin Connect</h2>
          <div className="reihe"><button className="knopf haupt" type="button" onClick={() => setAsked(true)}><Icon name="laden" stroke={2.4} />FIT-Datei herunterladen</button></div>
          <p role="status" className={asked ? undefined : 'soft'}>{asked ? <strong style={{ fontWeight: 600 }}>Es wurde keine Datei erzeugt, damit keine simulierte Fahrt bei Garmin landet. Echte Fahrten sicherst du in der Mac-App.</strong> : 'In der Demo ohne Funktion. Mit echten Fahrten geht es so:'}</p>
          <GarminSteps /></section>
        <section className="icu"><h2>intervals.icu</h2>
          <div role="status">{!profile.upload ? <><strong style={{ fontWeight: 600 }}>Upload ist aus</strong><p>Garmin Connect gibt die Fahrt an intervals.icu weiter.</p></>
            : uploaded ? <><strong style={{ fontWeight: 600 }}>Bei intervals.icu angekommen</strong><p>Nur simuliert, es wurde nichts hochgeladen.</p></>
              : <><strong style={{ fontWeight: 600 }}>Wird hochgeladen …</strong><p>Du kannst die Seite schon verlassen.</p></>}</div>
          <a className="leise" href="#/profil">Im Profil ändern</a></section>
      </div>}
    </Page>
  );
}
