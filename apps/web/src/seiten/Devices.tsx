import { useEffect, useRef, useState } from 'react';
import type { ConnectionState, Device, DeviceKind, FoundDevice } from '@cycling/bluetooth';
import { canRide, devices, realDevices, useConnection, usePicker, useProblem } from '../app/devices.ts';
import { switchDemo, thisDevice } from '../app/platform.ts';
import { Hint } from '../bausteine/Hint.tsx';
import { Page } from '../bausteine/Page.tsx';

const TEXT: Record<ConnectionState, [line: string, text: string, action: string]> = {
  disconnected: ['getrennt', 'Getrennt', 'Verbinden'], connecting: ['verbindet', 'Verbindet …', 'Abbrechen'], connected: ['verbunden', 'Verbunden', 'Trennen'],
  reconnecting: ['verbindet', 'Verbindung verloren, verbindet neu …', 'Abbrechen'], occupied: ['belegt', 'Von anderer App belegt', 'Erneut versuchen'],
};
const WAKE: Record<DeviceKind, string> = { trainer: 'Tritt kurz in die Pedale, damit der KICKR aufwacht.', heartRate: 'Leg den Gurt an, er sendet nur auf der Haut. Bei trockener Haut die Kontakte anfeuchten.' };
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
      .catch((e: unknown) => { if (!ended) { cancel(); setError(e instanceof Error ? e.message : String(e)); } });
  };
  useEffect(() => () => stop.current?.(), []);
  return { found, late, error, start, cancel };
}

interface RowProps { device: Device; kind: DeviceKind; description: string; value: number | null; unit: string }

/** Im Browser: Der zeigt seine eigene Liste, nach jedem Laden der Seite muss man jedes Gerät einmal antippen. */
function PickRow({ device, kind, description, value, unit }: RowProps) {
  const state = useConnection(device), problem = useProblem(device), { open, ended, pick } = usePicker(kind);
  const { known } = realDevices![kind], last = realDevices!.lastName(kind), idle = state === 'disconnected' || state === 'occupied';
  const [line, text, action] = open ? ['verbindet', 'Wähle dein Gerät in der Liste', 'Liste neu öffnen'] : known ? TEXT[state] : ['getrennt', 'Nicht verbunden', 'Verbinden'];
  const act = () => { if (open || !known) pick(); else (idle ? device.connect() : device.disconnect()).catch(() => {}); };
  const error = ended && ended !== 'nothing' ? ended.error : null;
  return (
    <section className="geraet" aria-label={device.name}>
      <div><h2>{device.name}</h2><p className="soft">{description}</p></div>
      <div className="mitte"><div className={`linie ${line}`}>{state === 'occupied' && !open && <u />}<i /></div><p role="status">{text}</p></div>
      <div className="live">{state === 'connected' && value !== null && <>{value}<small>{unit}</small></>}</div>
      <div className="tun"><button className="knopf" type="button" aria-label={`${device.name}: ${action}`} onClick={act}>{action}</button></div>
      {error ? <div className="rat"><Hint title="Verbinden klappt nicht">{error}</Hint></div>
        : ended === 'nothing' && !known ? <div className="rat"><Hint title="Kein Gerät ausgewählt">Stand es nicht in der Liste? {WAKE[kind]} Trenne es auch in anderen Apps, etwa auf dem Handy.</Hint></div>
        : !known && <div className="rat"><p className="soft">{WAKE[kind]} {last ? `Tippe dann auf „Verbinden“ und wähle „${last}“.` : 'Tippe dann auf „Verbinden“ und wähle das Gerät in der Liste.'}</p></div>}
      {!open && known && state !== 'connected' && state !== 'occupied' && problem && <div className="rat"><Hint title={`${device.name}: ${problem}`}>{idle ? 'Wähle das Gerät neu aus oder versuch es noch einmal.' : `Die App versucht es weiter. ${WAKE[kind]}`}</Hint></div>}
      {!open && state === 'occupied' && <Occupied />}
      {known && !open && state !== 'connected' && <div className="rat"><button className="leise" type="button" onClick={pick}>Neu auswählen</button></div>}
    </section>
  );
}
const Occupied = () => <div className="rat"><Hint title="Eine andere App ist mit dem KICKR verbunden">Schließe Zwift, icTrainer oder die Wahoo-App, auch auf dem Handy. Dann versuch es noch einmal.</Hint></div>;

function DeviceRow({ device, kind, description, value, unit }: RowProps) {
  const state = useConnection(device), problem = useProblem(device), search = useSearch(kind);
  const known = realDevices ? realDevices[kind].known : true, searching = search.found !== null;
  const [line, text, action] = searching ? ['verbindet', 'Sucht …', 'Suche beenden'] : known ? TEXT[state] : ['getrennt', 'Noch nicht ausgewählt', 'Suchen'];
  const act = () => {
    if (searching) search.cancel();
    else if (!known) search.start();
    else (state === 'disconnected' || state === 'occupied' ? device.connect() : device.disconnect()).catch(() => {});
  };
  const pick = (d: FoundDevice) => { search.cancel(); realDevices!.pick(kind, d).catch(() => {}); };
  const waiting = state === 'connecting' || state === 'reconnecting' || state === 'disconnected';
  return (
    <section className="geraet" aria-label={device.name}>
      <div><h2>{device.name}</h2><p className="soft">{description}</p></div>
      <div className="mitte"><div className={`linie ${line}`}>{state === 'occupied' && !searching && <u />}<i /></div><p role="status">{text}</p></div>
      <div className="live">{state === 'connected' && value !== null && <>{value}<small>{unit}</small></>}</div>
      <div className="tun"><button className="knopf" type="button" aria-label={`${device.name}: ${action}`} onClick={act}>{action}</button></div>
      {searching && (
        <div className="rat funde">
          {search.found!.length > 0 && <p>Welches Gerät ist deins?</p>}
          <ul>{search.found!.map((d, i) => <li key={d.id}><button className="knopf" type="button" onClick={() => pick(d)}>{d.name}</button><span className="soft">{d.signal < 0 && `Signal ${d.signal} dBm`}{i === 0 && search.found!.length > 1 && ', am nächsten'}</span></li>)}</ul>
          {!search.found!.length && <p className="soft">{WAKE[kind]}{search.late && ' Noch nichts gefunden: Ist das Gerät in anderen Apps getrennt, auch auf dem Handy?'}</p>}
        </div>
      )}
      {!searching && search.error && <div className="rat"><Hint title="Suchen klappt nicht">{search.error}</Hint></div>}
      {!searching && known && waiting && problem && <div className="rat"><Hint title={`${device.name}: ${problem}`}>{state === 'disconnected' ? 'Wähle das Gerät neu aus oder versuch es noch einmal.' : `Die App versucht es weiter. ${WAKE[kind]}`}</Hint></div>}
      {!searching && state === 'occupied' && <Occupied />}
      {realDevices && known && !searching && state !== 'connected' && <div className="rat"><button className="leise" type="button" onClick={search.start}>Anderes Gerät suchen</button></div>}
    </section>
  );
}

const KEYS = [['Leertaste', 'Pause und weiter', 'Pause und weiter'], ['Pfeil hoch, runter', '1 %', '5 W'], ['Umschalt + Pfeil', '5 %', '20 W']];

export function Devices() {
  const chooser = realDevices?.chooser ?? false, Row = chooser ? PickRow : DeviceRow;
  const [power, setPower] = useState<number | null>(null), [bpm, setBpm] = useState<number | null>(null);
  useEffect(() => {
    const stop = [devices.trainer.onData((d) => { if (d.power !== undefined) setPower(d.power); }), devices.heartRate.onData((d) => setBpm(d.bpm))];
    return () => stop.forEach((s) => s());
  }, []);
  return (
    <Page id="geraete" title="Geräte" status="nie">
      <h1 className="nur-vorlesen">Geräte</h1>
      {canRide() ? <div>
        <Row device={devices.trainer} kind="trainer" description="Leistung und Trittfrequenz" value={power} unit="W" />
        <Row device={devices.heartRate} kind="heartRate" description="Puls" value={bpm} unit="Puls" />
      </div> : <Hint title="Dieser Browser kann kein Bluetooth">Nimm Chrome oder Edge.</Hint>}
      {chooser && canRide() && (
        <section className="belegung"><div><h2>Während der Fahrt</h2></div>
          <div><p><b>Lass die Seite sichtbar.</b> In einem anderen Tab oder bei gesperrtem {thisDevice} kommen keine Werte an. Die Fahrt hält dann an und geht weiter, sobald du zurück bist und trittst.</p>
            <p className="soft">Beide Geräte tippst du nach jedem Öffnen der Seite einmal an. Reißt die Verbindung unterwegs ab, verbinden sie sich von selbst neu.</p></div></section>
      )}
      <section className="belegung nur-mac">
        <div><h2>Tasten am Mac</h2><p className="soft">Während der Fahrt geht alles auch mit der Maus.</p></div>
        <table className="tabelle"><thead><tr><th scope="col">Taste</th><th scope="col">Im Training</th><th scope="col">Beim freien Fahren</th></tr></thead>
          <tbody>{KEYS.map(([k, a, b]) => <tr key={k}><th scope="row">{k}</th><td>{a}</td><td>{b}</td></tr>)}</tbody></table>
      </section>
      {realDevices && (
        <section className="belegung"><div><h2>Demo-Modus</h2></div>
          <div><p className="soft">Zum Ausprobieren ohne Rad, mit erfundenen Geräten und Personen. Deine Fahrten bleiben unberührt.</p>
            <button className="leise" type="button" onClick={() => switchDemo(true)}>Demo starten</button></div></section>
      )}
    </Page>
  );
}
