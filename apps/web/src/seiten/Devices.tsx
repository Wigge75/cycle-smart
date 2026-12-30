import { errorText, label, locale, t, tr } from '../app/i18n.ts';
import { useEffect, useRef, useState } from 'react';
import { NOT_READY, UNSTEADY, type ConnectionState, type Device, type DeviceKind, type FoundDevice } from '@cycling/bluetooth';
import { canRide, devices, realDevices, remoteKeys, useConnection, usePicker, useProblem, useRemoteInfo, useRemoteKeys } from '../app/devices.ts';
import type { RemoteAction } from '../app/remoteKeys.ts';
import { copyText, onAppleTouch, switchDemo, thisDevice } from '../app/platform.ts';
import { logSince } from '../speicher/protocol.ts';
import { Hint } from '../bausteine/Hint.tsx';
import { Page } from '../bausteine/Page.tsx';

const TEXT: Record<ConnectionState, [line: string, text: string, action: string]> = {
  disconnected: ['getrennt', t('Getrennt'), t('Verbinden')], connecting: ['verbindet', t('Verbindet …'), t('Abbrechen')], connected: ['verbunden', t('Verbunden'), t('Trennen')],
  reconnecting: ['verbindet', t('Verbindung verloren, verbindet neu …'), t('Abbrechen')], occupied: ['belegt', t('Von anderer App belegt'), t('Erneut versuchen')],
};
/** Der Klicker schläft nach einer Minute ein. Das ist kein Fehler und klingt auch nicht so. */
const REMOTE_TEXT: typeof TEXT = { ...TEXT, connecting: ['verbindet', t('Wartet auf den Klicker …'), t('Abbrechen')], reconnecting: ['verbindet', t('Klicker schläft'), t('Abbrechen')] };
const WAKE: Record<DeviceKind, string> = { trainer: t('Tritt kurz in die Pedale, damit der Trainer aufwacht.'), heartRate: t('Leg den Gurt an, er sendet nur auf der Haut. Bei trockener Haut die Kontakte anfeuchten.'), remote: t('Drück eine Taste am rechten Klicker, damit er aufwacht. Das ist der mit A, B, Y, Z und Plus.') };
/** Der rechte Klicker zuerst, der linke zuletzt, sonst das nächste Gerät. */
const rank = (d: FoundDevice) => (d.side === 'right' ? 0 : d.side === 'left' ? 2 : 1);
const HOLD = t('Halte zum Wecken eine Taste etwa 4 Sekunden, bis „Verbunden“ erscheint.'), HOLD_WEB = t('Halte zum Wecken eine Taste, bis „Verbunden“ erscheint. Das kann etwa 7 Sekunden dauern.');
const REMOTE_INFO = t('Eine kleine Fernbedienung für den Lenker, du brauchst sie nicht zum Fahren. Es geht nur der rechte Klicker, der mit A, B, Y, Z und Plus. Der linke braucht laut anderen Projekten regelmäßig eine Freischaltung durch Zwift.');
const textFor = (kind: DeviceKind, state: ConnectionState) => (kind === 'remote' ? REMOTE_TEXT : TEXT)[state];
/** So lange suchen, bis ein Hinweis erscheint. Die Suche läuft weiter. */
const PATIENCE_MS = 12_000;

/** Suche nach einem neuen Gerät. Alles steht auf der Seite, kein Fenster hält die App an. */
function useSearch(kind: DeviceKind) {
  const [found, setFound] = useState<FoundDevice[] | null>(null), [late, setLate] = useState(false), [error, setError] = useState('');
  const stop = useRef<(() => void) | null>(null);
  const cancel = () => { stop.current?.(); stop.current = null; setFound(null); setLate(false); };
  const start = () => {
    cancel(); setFound([]); setError('');
    let ended = false, end = () => {};
    const timer = setTimeout(() => setLate(true), PATIENCE_MS);
    stop.current = () => { ended = true; clearTimeout(timer); end(); };
    realDevices!.search(kind, (d) => setFound((all) => [...(all ?? []).filter((x) => x.id !== d.id), d].sort((a, b) => rank(a) - rank(b) || b.signal - a.signal)))
      .then((s) => { end = s.stop; if (ended) end(); })
      .catch((e: unknown) => { if (!ended) { cancel(); setError(errorText(e)); } });
  };
  useEffect(() => () => stop.current?.(), []);
  return { found, late, error, start, cancel };
}

interface RowProps { device: Device; kind: DeviceKind; description: string; value: number | string | null; unit: string }

/** Im Browser: Der zeigt seine eigene Liste, nach jedem Laden der Seite muss man jedes Gerät einmal antippen. */
function PickRow({ device, kind, description, value, unit }: RowProps) {
  const state = useConnection(device), problem = useProblem(device), { open, ended, pick } = usePicker(kind);
  const { known } = realDevices![kind], last = realDevices!.lastName(kind), idle = state === 'disconnected' || state === 'occupied';
  const [line, text, action] = open ? ['verbindet', t('Wähle dein Gerät in der Liste'), t('Liste neu öffnen')] : known ? textFor(kind, state) : ['getrennt', t('Nicht verbunden'), t('Verbinden')];
  const act = () => { if (open || !known) pick(); else (idle ? device.connect() : device.disconnect()).catch(() => {}); };
  const error = ended && ended !== 'nothing' ? ended.error : null;
  return (
    <section className="geraet" aria-label={label(device.name)}>
      <div><h2>{label(device.name)}</h2><p className="soft">{description}</p></div>
      <div className="mitte"><div className={`linie ${line}`}>{state === 'occupied' && !open && <u />}<i /></div><p role="status">{text}</p></div>
      <div className="live">{state === 'connected' && value !== null && <>{value}<small>{unit}</small></>}</div>
      <div className="tun"><button className="knopf" type="button" aria-label={`${label(device.name)}: ${action}`} onClick={act}>{action}</button></div>
      {error ? <div className="rat"><Hint title={t('Verbinden klappt nicht')}>{error}</Hint></div>
        : ended === 'nothing' && !known ? <div className="rat"><Hint title={t('Kein Gerät ausgewählt')}>{t('Stand es nicht in der Liste?')} {WAKE[kind]} {t('Trenne es auch in anderen Apps, etwa auf dem Handy.')}</Hint></div>
        : !known && <div className="rat"><p className="soft">{WAKE[kind]} {last ? t('Tippe dann auf „Verbinden“ und wähle „{name}“.', { name: last }) : t('Tippe dann auf „Verbinden“ und wähle das Gerät in der Liste.')}</p></div>}
      {kind === 'remote' && !open && !known && <div className="rat"><p className="soft">{REMOTE_INFO}</p></div>}
      {kind === 'remote' && !open && ended === 'nothing' && !known && <div className="rat"><button className="leise" type="button" onClick={() => pick(true)}>{t('Alle Geräte zeigen')}</button></div>}
      {kind === 'remote' && !open && known && !idle && state !== 'connected' && !problem && <div className="rat"><p className="soft">{HOLD_WEB}</p></div>}
      {!open && known && gaveUp(problem) && <Unsteady problem={problem!} />}
      {!open && known && state !== 'connected' && state !== 'occupied' && problem && !gaveUp(problem) && <div className="rat"><Hint title={`${label(device.name)}: ${tr(problem)}`}>{idle ? t('Wähle das Gerät neu aus oder versuch es noch einmal.') : `${t('Die App versucht es weiter.')} ${WAKE[kind]}`}</Hint></div>}
      {!open && state === 'occupied' && <Occupied />}
      {known && !open && state !== 'connected' && <div className="rat"><button className="leise" type="button" onClick={() => pick()}>{t('Neu auswählen')}</button></div>}
    </section>
  );
}
const gaveUp = (problem: string | null) => problem === UNSTEADY || problem === NOT_READY;
/** Der Klicker legt immer wieder auf. Das Protokoll hilft beim Suchen, denn ohne Fahrt gibt es sonst keins. */
function Unsteady({ problem }: { problem: string }) {
  const [note, setNote] = useState('');
  const copy = () => { copyText(logSince(0).map((e) => `${new Date(e.at).toLocaleTimeString(locale)}  ${tr(e.text)}`).join('\n')).then(() => setNote(t('Kopiert')), () => setNote(t('Kopieren hat nicht geklappt'))); };
  return <div className="rat">{problem === UNSTEADY ? <Hint title={t('Der Klicker trennt sich immer wieder sofort')}>{t('Ist es der linke? Er funktioniert hier nicht. Nimm den rechten mit A, B, Y, Z und Plus und trenne ihn in anderen Apps.')}</Hint>
    : <Hint title={t('Der Klicker lässt sich nicht einrichten')}>{t('Versuch es noch einmal. Klappt es wieder nicht, hilft das Protokoll beim Suchen.')}</Hint>}
    <button className="leise" type="button" onClick={copy}>{t('Protokoll kopieren')}</button> <span className="soft" role="status">{note}</span></div>;
}
const Occupied = () => <div className="rat"><Hint title={t('Eine andere App ist mit dem Trainer verbunden')}>{t('Schließe Zwift, icTrainer oder die Wahoo-App, auch auf dem Handy. Dann versuch es noch einmal.')}</Hint></div>;

function DeviceRow({ device, kind, description, value, unit }: RowProps) {
  const state = useConnection(device), problem = useProblem(device), search = useSearch(kind);
  const known = realDevices ? realDevices[kind].known : true, searching = search.found !== null;
  const [line, text, action] = searching ? ['verbindet', t('Sucht …'), t('Suche beenden')] : known ? textFor(kind, state) : ['getrennt', t('Noch nicht ausgewählt'), t('Suchen')];
  const act = () => {
    if (searching) search.cancel();
    else if (!known) search.start();
    else (state === 'disconnected' || state === 'occupied' ? device.connect() : device.disconnect()).catch(() => {});
  };
  const pick = (d: FoundDevice) => { search.cancel(); realDevices!.pick(kind, d).catch(() => {}); };
  const waiting = state === 'connecting' || state === 'reconnecting' || state === 'disconnected';
  return (
    <section className="geraet" aria-label={label(device.name)}>
      <div><h2>{label(device.name)}</h2><p className="soft">{description}</p></div>
      <div className="mitte"><div className={`linie ${line}`}>{state === 'occupied' && !searching && <u />}<i /></div><p role="status">{text}</p></div>
      <div className="live">{state === 'connected' && value !== null && <>{value}<small>{unit}</small></>}</div>
      <div className="tun"><button className="knopf" type="button" aria-label={`${label(device.name)}: ${action}`} onClick={act}>{action}</button></div>
      {searching && (
        <div className="rat funde">
          {search.found!.length > 0 && <p>{t('Welches Gerät ist deins?')}</p>}
          <ul>{search.found!.map((d, i) => <li key={d.id}><button className="knopf" type="button" onClick={() => pick(d)}>{label(d.name)}</button><span className="soft">{d.signal < 0 && t('Signal {n} dBm', { n: d.signal })}{i === 0 && search.found!.length > 1 && !d.side && t(', am nächsten')}{d.side === 'right' && t(', der rechte')}</span>
            {d.side === 'left' && <span>{t('Das ist wohl der linke Klicker, er funktioniert hier nicht. Nimm den mit A, B, Y und Z.')}</span>}</li>)}</ul>
          {!search.found!.length && <p className="soft">{WAKE[kind]}{search.late && ` ${t('Noch nichts gefunden: Ist das Gerät in anderen Apps getrennt, auch auf dem Handy?')}`}</p>}
        </div>
      )}
      {!searching && search.error && <div className="rat"><Hint title={t('Suchen klappt nicht')}>{search.error}</Hint></div>}
      {kind === 'remote' && !searching && !known && <div className="rat"><p className="soft">{REMOTE_INFO}</p></div>}
      {kind === 'remote' && !searching && known && (state === 'connecting' || state === 'reconnecting') && !problem && <div className="rat"><p className="soft">{HOLD}</p></div>}
      {!searching && known && gaveUp(problem) && <Unsteady problem={problem!} />}
      {!searching && known && waiting && problem && !gaveUp(problem) && <div className="rat"><Hint title={`${label(device.name)}: ${tr(problem)}`}>{state === 'disconnected' ? t('Wähle das Gerät neu aus oder versuch es noch einmal.') : `${t('Die App versucht es weiter.')} ${WAKE[kind]}`}</Hint></div>}
      {!searching && state === 'occupied' && <Occupied />}
      {realDevices && known && !searching && state !== 'connected' && <div className="rat"><button className="leise" type="button" onClick={search.start}>{t('Anderes Gerät suchen')}</button></div>}
    </section>
  );
}

const ACTIONS: [RemoteAction, string][] = [['up', t('Hoch')], ['down', t('Runter')]];
/** Taste antippen, dann am Klicker die gewünschte drücken. */
function RemoteKeySection() {
  const keys = useRemoteKeys(), state = useConnection(devices.remote), [asked, ask] = useState<RemoteAction | null>(null), [failed, setFailed] = useState(false);
  useEffect(() => { if (!asked) return; return devices.remote.onPress((key) => { ask(null); setFailed(false); remoteKeys.assign(asked, key).catch(() => setFailed(true)); }); }, [asked]);
  if (realDevices && !realDevices.remote.known) return null; // ohne Klicker gibt es nichts einzustellen
  return (
    <section className="belegung">
      <div><h2>{t('Tasten am Klicker')}</h2><p className="soft">{t('Ein Druck ändert im Training 1 %, beim freien Fahren 5 W. Halten zählt einmal.')}</p></div>
      <div className="tasten">
        {ACTIONS.map(([action, name]) => <button key={action} className="knopf" type="button" aria-pressed={asked === action} onClick={() => ask(asked === action ? null : action)}>{name}: {asked === action ? t('Taste drücken …') : tr(keys[action])}</button>)}
        <p className="soft" role="status">{failed ? t('Die Einstellung gilt, ließ sich aber nicht speichern.') : !asked ? t('Zum Ändern anklicken.') : state === 'connected' ? t('Drück jetzt am Klicker die gewünschte Taste.') : state === 'disconnected' ? t('Verbinde zuerst den Klicker.') : t('Der Klicker schläft. Halte die gewünschte Taste, bis sie hier erscheint.')}</p>
        <label className="schalter"><b>{t('Während der Fahrt wachhalten (experimentell)')}</b><input type="checkbox" role="switch" aria-describedby="wachhilfe" checked={keys.awake} onChange={(e) => { setFailed(false); remoteKeys.save({ ...keys, awake: e.target.checked }).catch(() => setFailed(true)); }} /></label>
        <div className="soft" id="wachhilfe"><p>{t('Ohne Druck schläft der Klicker nach etwa einer Minute ein. Deine Fahrt läuft normal weiter. Zum Wecken hältst du eine Taste, bis er wieder verbunden ist.')}</p>
          <p>{t('Mit Wachhalten startet die App ihn nach 45 Sekunden ohne Druck neu, er ist dann ein paar Sekunden weg. Der Befehl dafür ist nicht offiziell dokumentiert und kostet Batterie.')}</p>
          {onAppleTouch && <p>{t('Bluefy blendet dabei jedes Mal eine Meldung über die Trennung ein. Die App kann das nicht verhindern. Stört sie dich, lass das Wachhalten aus.')}</p>}</div>
      </div>
    </section>
  );
}

const KEYS = [[t('Leertaste'), t('Pause und weiter'), t('Pause und weiter')], [t('Pfeil hoch, runter'), '1 %', '5 W'], [t('Umschalt + Pfeil'), '5 %', '20 W']];

export function Devices() {
  const chooser = realDevices?.chooser ?? false, Row = chooser ? PickRow : DeviceRow, { battery } = useRemoteInfo();
  const [power, setPower] = useState<number | null>(null), [bpm, setBpm] = useState<number | null>(null), [pressed, setPressed] = useState<string | null>(null);
  useEffect(() => {
    const stop = [devices.trainer.onData((d) => { if (d.power !== undefined) setPower(d.power); }), devices.heartRate.onData((d) => setBpm(d.bpm)), devices.remote.onPress((key) => setPressed(tr(key)))];
    return () => stop.forEach((s) => s());
  }, []);
  return (
    <Page id="geraete" title={t('Geräte')} status="nie">
      <h1 className="nur-vorlesen">{t('Geräte')}</h1>
      {canRide() ? <div>
        <Row device={devices.trainer} kind="trainer" description={t('Leistung und Trittfrequenz')} value={power} unit="W" />
        <Row device={devices.heartRate} kind="heartRate" description={t('Puls')} value={bpm} unit="bpm" />
        <Row device={devices.remote} kind="remote" description={battery === null ? t('Zwift Click v2, nur der rechte') : t('Zwift Click v2, nur der rechte, Batterie {n} %', { n: battery })} value={pressed} unit="" />
      </div> : <Hint title={t('Dieser Browser kann kein Bluetooth')}>{onAppleTouch ? t('Öffne diese Seite auf dem {device} in der App Bluefy.', { device: thisDevice }) : t('Nimm Chrome oder Edge.')}</Hint>}
      {chooser && canRide() && (
        <section className="belegung"><div><h2>{t('Während der Fahrt')}</h2></div>
          <div><p><b>{t('Lass die Seite sichtbar.')}</b> {t('In einem anderen Tab oder bei gesperrtem {device} kommen keine Werte an. Die Fahrt hält dann an und geht weiter, sobald du zurück bist und trittst.', { device: thisDevice })}</p>
            <p className="soft">{t('Jedes Gerät tippst du nach jedem Öffnen der Seite einmal an. Reißt die Verbindung unterwegs ab, verbinden sie sich von selbst neu.')}</p></div></section>
      )}
      {canRide() && <RemoteKeySection />}
      <section className="belegung nur-mac">
        <div><h2>{t('Tasten am Mac')}</h2><p className="soft">{t('Während der Fahrt geht alles auch mit der Maus.')}</p></div>
        <table className="tabelle"><thead><tr><th scope="col">{t('Taste')}</th><th scope="col">{t('Im Training')}</th><th scope="col">{t('Beim freien Fahren')}</th></tr></thead>
          <tbody>{KEYS.map(([k, a, b]) => <tr key={k}><th scope="row">{k}</th><td>{a}</td><td>{b}</td></tr>)}</tbody></table>
      </section>
      {realDevices && (
        <section className="belegung"><div><h2>{t('Demo-Modus')}</h2></div>
          <div><p className="soft">{t('Zum Ausprobieren ohne Rad, mit erfundenen Geräten und Personen. Deine Fahrten bleiben unberührt.')}</p>
            <button className="leise" type="button" onClick={() => switchDemo(true)}>{t('Demo starten')}</button></div></section>
      )}
    </Page>
  );
}
