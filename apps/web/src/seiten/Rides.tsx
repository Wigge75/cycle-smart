import { useEffect, useState } from 'react';
import type { RideSummary } from '@cycling/core';
import { finishedRide, useApp, usePath, type FinishedRide } from '../app/context.ts';
import { clockText, km, timeText } from '../app/format.ts';
import { Page } from '../bausteine/Page.tsx';
import type { RideArchive } from '../speicher/archive.ts';
import { Summary } from './Summary.tsx';

const shortDate = (d: Date) => d.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });

/** Die letzten Fahrten in je einer Zeile, für die Startseite. Alles Weitere steht unter „Fahrten“. */
export function LastRides({ rides }: { rides: RideSummary[] }) {
  return (
    <ul className="letzte">{rides.map((r) => (
      <li key={r.id}><a href={`#/fahrten/${r.id}`}><small>{new Date(r.startedAt).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}</small><b>{r.name}</b><span>{km(r.meters)} km</span></a></li>
    ))}</ul>
  );
}

export function RideList({ rides }: { rides: RideSummary[] }) {
  return (
    <ul className="fahrten">{rides.map((r) => {
      const d = new Date(r.startedAt);
      return (
        <li key={r.id}><a href={`#/fahrten/${r.id}`}>
          <span><b>{r.name}</b><small>{shortDate(d)}, {timeText(d)} Uhr</small></span>
          <span className="z">{clockText(r.seconds)}</span><span className="z">{km(r.meters)} km</span><span className="z">{r.power === null ? '–' : Math.round(r.power)} W</span>
        </a></li>
      );
    })}</ul>
  );
}

/** Alle gespeicherten Fahrten, dazu die Kilometer des Jahres. */
export function Rides({ archive }: { archive: RideArchive }) {
  const { rides } = useApp(), id = usePath().split('/')[1];
  const [shown, setShown] = useState<{ id: string; ride: FinishedRide | null; error?: string } | null>(null);
  useEffect(() => {
    if (!id) return;
    let current = true;
    archive.read(id).then((j) => { if (current) setShown({ id, ride: j && finishedRide(j), error: j ? undefined : 'Die Datei ist leer oder beschädigt' }); })
      .catch((e: unknown) => { if (current) setShown({ id, ride: null, error: String(e) }); });
    return () => { current = false; };
  }, [id, archive]);
  if (id && shown?.id === id && shown.ride) return <Summary ride={shown.ride} back />;

  const year = new Date().getFullYear(), thisYear = rides.filter((r) => new Date(r.startedAt).getFullYear() === year);
  const meters = thisYear.reduce((a, r) => a + r.meters, 0);
  return (
    <Page id="fahrten" title="Fahrten">
      <h1 className="nur-vorlesen">Fahrten</h1>
      {id && shown?.error && <p role="alert">Diese Fahrt lässt sich nicht öffnen: {shown.error}</p>}
      {rides.length ? <>
        <div className="jahr"><div className="gross"><b>{meters < 100_000 ? km(meters) : Math.round(meters / 1000).toLocaleString('de-DE')}</b><span>km</span></div>
          <p className="soft">{year} mit dieser App gefahren, {thisYear.length === 1 ? '1 Fahrt' : `${thisYear.length} Fahrten`}</p></div>
        <RideList rides={rides} />
      </> : <div className="leer"><h2 className="titel">Noch keine Fahrten</h2><p>Jede beendete Fahrt landet hier und bleibt gespeichert.</p></div>}
    </Page>
  );
}
