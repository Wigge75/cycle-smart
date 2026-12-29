import { errorText, label, t, tr } from '../app/i18n.ts';
import { useEffect, useRef, useState } from 'react';
import type { ConnectionState, Device, DeviceKind, FoundDevice } from '@cycling/bluetooth';
import { canRide, devices, realDevices, useConnection, usePicker, useProblem } from '../app/devices.ts';
import { switchDemo, thisDevice } from '../app/platform.ts';
import { Hint } from '../bausteine/Hint.tsx';
import { Page } from '../bausteine/Page.tsx';

const TEXT: Record<ConnectionState, [line: string, text: string, action: string]> = {
  disconnected: ['getrennt', t('Getrennt'), t('Verbinden')], connecting: ['verbindet', t('Verbindet …'), t('Abbrechen')], connected: ['verbunden', t('Verbunden'), t('Trennen')],
  reconnecting: ['verbindet', t('Verbindung verloren, verbindet neu …'), t('Abbrechen')], occupied: ['belegt', t('Von anderer App belegt'), t('Erneut versuchen')],
};
const WAKE: Record<DeviceKind, string> = { trainer: t('Tritt kurz in die Pedale, damit der Trainer aufwacht.'), heartRate: t('Leg den Gurt an, er sendet nur auf der Haut. Bei trockener Haut die Kontakte anfeuchten.') };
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
    realDevices!.search(kind, (d) => setFound((all) => [...(all ?? []).filter((x) => x.id !== d.id), d].sort((a, b) => b.signal - a.signal)))
      .then((s) => { end = s.stop; if (ended) end(); })
      .catch((e: unknown) => { if (!ended) { cancel(); setError(errorText(e)); } });
  };
  useEffect(() => () => stop.current?.(), []);
  return { found, late, error, start, cancel };
}

interface RowProps { device: Device; kind: DeviceKind; description: string; value: number | null; unit: string }

/** Im Browser: Der zeigt seine eigene Liste, nach jedem Laden der Seite muss man jedes Gerät einmal antippen. */
function PickRow({ device, kind, description, value, unit }: RowProps) {
  const state = useConnection(device), problem = useProblem(device), { open, ended, pick } = usePicker(kind);
  const { known } = realDevices![kind], last = realDevices!.lastName(kind), idle = state === 'disconnected' || state === 'occupied';
  const [line, text, action] = open ? ['verbindet', t('Wähle dein Gerät in der Liste'), t('Liste neu öffnen')] : known ? TEXT[state] : ['getrennt', t('Nicht verbunden'), t('Verbinden')];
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
      {!open && known && state !== 'connected' && state !== 'occupied' && problem && <div className="rat"><Hint title={`${label(device.name)}: ${tr(problem)}`}>{idle ? t('Wähle das Gerät neu aus oder versuch es noch einmal.') : `${t('Die App versucht es weiter.')} ${WAKE[kind]}`}</Hint></div>}
      {!open && state === 'occupied' && <Occupied />}
      {known && !open && state !== 'connected' && <div className="rat"><button className="leise" type="button" onClick={pick}>{t('Neu auswählen')}</button></div>}
    </section>
  );
}
const Occupied = () => <div className="rat"><Hint title={t('Eine andere App ist mit dem Trainer verbunden')}>{t('Schließe Zwift, icTrainer oder die Wahoo-App, auch auf dem Handy. Dann versuch es noch einmal.')}</Hint></div>;

function DeviceRow({ device, kind, description, value, unit }: RowProps) {
  const state = useConnection(device), problem = useProblem(device), search = useSearch(kind);
  const known = realDevices ? realDevices[kind].known : true, searching = search.found !== null;
  const [line, text, action] = searching ? ['verbindet', t('Sucht …'), t('Suche beenden')] : known ? TEXT[state] : ['getrennt', t('Noch nicht ausgewählt'), t('Suchen')];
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
          <ul>{search.found!.map((d, i) => <li key={d.id}><button className="knopf" type="button" onClick={() => pick(d)}>{label(d.name)}</button><span className="soft">{d.signal < 0 && t('Signal {n} dBm', { n: d.signal })}{i === 0 && search.found!.length > 1 && t(', am nächsten')}</span></li>)}</ul>
          {!search.found!.length && <p className="soft">{WAKE[kind]}{search.late && ` ${t('Noch nichts gefunden: Ist das Gerät in anderen Apps getrennt, auch auf dem Handy?')}`}</p>}
        </div>
      )}
      {!searching && search.error && <div className="rat"><Hint title={t('Suchen klappt nicht')}>{search.error}</Hint></div>}
      {!searching && known && waiting && problem && <div className="rat"><Hint title={`${label(device.name)}: ${tr(problem)}`}>{state === 'disconnected' ? t('Wähle das Gerät neu aus oder versuch es noch einmal.') : `${t('Die App versucht es weiter.')} ${WAKE[kind]}`}</Hint></div>}
      {!searching && state === 'occupied' && <Occupied />}
      {realDevices && known && !searching && state !== 'connected' && <div className="rat"><button className="leise" type="button" onClick={search.start}>{t('Anderes Gerät suchen')}</button></div>}
    </section>
  );
}

const KEYS = [[t('Leertaste'), t('Pause und weiter'), t('Pause und weiter')], [t('Pfeil hoch, runter'), '1 %', '5 W'], [t('Umschalt + Pfeil'), '5 %', '20 W']];

export function Devices() {
  const chooser = realDevices?.chooser ?? false, Row = chooser ? PickRow : DeviceRow;
  const [power, setPower] = useState<number | null>(null), [bpm, setBpm] = useState<number | null>(null);
  useEffect(() => {
    const stop = [devices.trainer.onData((d) => { if (d.power !== undefined) setPower(d.power); }), devices.heartRate.onData((d) => setBpm(d.bpm))];
    return () => stop.forEach((s) => s());
  }, []);
  return (
    <Page id="geraete" title={t('Geräte')} status="nie">
      <h1 className="nur-vorlesen">{t('Geräte')}</h1>
      {canRide() ? <div>
        <Row device={devices.trainer} kind="trainer" description={t('Leistung und Trittfrequenz')} value={power} unit="W" />
        <Row device={devices.heartRate} kind="heartRate" description={t('Puls')} value={bpm} unit="bpm" />
      </div> : <Hint title={t('Dieser Browser kann kein Bluetooth')}>{t('Nimm Chrome oder Edge.')}</Hint>}
      {chooser && canRide() && (
        <section className="belegung"><div><h2>{t('Während der Fahrt')}</h2></div>
          <div><p><b>{t('Lass die Seite sichtbar.')}</b> {t('In einem anderen Tab oder bei gesperrtem {device} kommen keine Werte an. Die Fahrt hält dann an und geht weiter, sobald du zurück bist und trittst.', { device: thisDevice })}</p>
            <p className="soft">{t('Beide Geräte tippst du nach jedem Öffnen der Seite einmal an. Reißt die Verbindung unterwegs ab, verbinden sie sich von selbst neu.')}</p></div></section>
      )}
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
