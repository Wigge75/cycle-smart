import { errorText, locale, t } from '../app/i18n.ts';
import { useEffect, useState } from 'react';
import type { RideSummary } from '@cycling/core';
import { finishedRide, rideName, useApp, usePath, type FinishedRide } from '../app/context.ts';
import { clockText, km, timeText } from '../app/format.ts';
import { Page } from '../bausteine/Page.tsx';
import type { RideArchive } from '../speicher/archive.ts';
import { RemoveRide, Summary } from './Summary.tsx';

const shortDate = (d: Date) => d.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });

/** Die letzten Fahrten in je einer Zeile, für die Startseite. Alles Weitere steht unter „Fahrten“. */
export function LastRides({ rides }: { rides: RideSummary[] }) {
  return (
    <ul className="letzte">{rides.map((r) => (
      <li key={r.id}><a href={`#/fahrten/${r.id}`}><small>{new Date(r.startedAt).toLocaleDateString(locale, { day: '2-digit', month: '2-digit' })}</small><b>{rideName(r.name)}</b><span>{km(r.meters)} km</span></a></li>
    ))}</ul>
  );
}

export function RideList({ rides }: { rides: RideSummary[] }) {
  return (
    <ul className="fahrten">{rides.map((r) => {
      const d = new Date(r.startedAt);
      return (
        <li key={r.id}><a href={`#/fahrten/${r.id}`}>
          <span><b>{rideName(r.name)}</b><small>{shortDate(d)}, {timeText(d)}</small></span>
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
    archive.read(id).then((j) => { if (current) setShown({ id, ride: j && finishedRide(j), error: j ? undefined : t('Die Datei ist leer oder beschädigt') }); })
      .catch((e: unknown) => { if (current) setShown({ id, ride: null, error: errorText(e) }); });
    return () => { current = false; };
  }, [id, archive]);
  if (id && shown?.id === id && shown.ride) return <Summary ride={shown.ride} back />;

  const broken = id && shown?.id === id && shown.error ? rides.find((r) => r.id === id) : undefined;
  const year = new Date().getFullYear(), thisYear = rides.filter((r) => new Date(r.startedAt).getFullYear() === year);
  const meters = thisYear.reduce((a, r) => a + r.meters, 0);
  return (
    <Page id="fahrten" title={t('Fahrten')}>
      <h1 className="nur-vorlesen">{t('Fahrten')}</h1>
      {id && shown?.error && <p role="alert">{t('Diese Fahrt lässt sich nicht öffnen: {why}', { why: shown.error })}</p>}
      {broken && <RemoveRide key={broken.id} ride={broken} />}
      {rides.length ? <>
        <div className="jahr"><div className="gross"><b>{meters < 100_000 ? km(meters) : Math.round(meters / 1000).toLocaleString(locale)}</b><span>km</span></div>
          <p className="soft">{t('{year} mit dieser App gefahren, {rides}', { year, rides: t(thisYear.length === 1 ? '1 Fahrt' : '{n} Fahrten', { n: thisYear.length }) })}</p></div>
        <RideList rides={rides} />
      </> : <div className="leer"><h2 className="titel">{t('Noch keine Fahrten')}</h2><p>{t('Jede beendete Fahrt landet hier und bleibt gespeichert.')}</p></div>}
    </Page>
  );
}
