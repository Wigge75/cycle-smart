import { rideName } from '../app/context.ts';
import { errorText, t } from '../app/i18n.ts';
import { useState } from 'react';
import { summarize, type Journal } from '@cycling/core';
import { stopsWhenHidden } from '../app/platform.ts';
import { clockText, dateText, km, timeText } from '../app/format.ts';

/** Nach Absturz, Neuladen oder Schließen: Was soll mit der offenen Fahrt passieren? */
export function OpenRide({ journal, onResume, onFinish, onDiscard }: {
  journal: Journal; onResume: (j: Journal) => void; onFinish: (j: Journal) => Promise<void>; onDiscard: (j: Journal) => Promise<void>;
}) {
  const [asked, setAsked] = useState(false), [error, setError] = useState('');
  const s = summarize(journal), date = new Date(s.startedAt), time = clockText(s.seconds);
  const run = (f: (j: Journal) => Promise<void>) => () => { f(journal).catch((e: unknown) => setError(errorText(e))); };
  return (
    <div className="app"><div className="seite"><main style={{ justifyContent: 'center' }}><div className="leer">
      <p>{dateText(date)}, {timeText(date)}, {journal.head.rider.name}</p>
      <h1 className="titel">{asked ? t('Fahrt verwerfen?') : t('Deine Fahrt ist noch offen')}</h1>
      <p>{asked ? t('{time} und {km} km gehen endgültig verloren.', { time, km: km(s.meters) }) : `${t('{name}: {time} und {km} km sind gespeichert. Beim Fortsetzen geht es an derselben Stelle weiter, sobald du trittst.', { name: rideName(s.name), time, km: km(s.meters) })}${stopsWhenHidden ? ` ${t('Trainer und Brustgurt tippst du dann einmal neu an.')}` : ''}`}</p>
      <div className="reihe">
        {asked ? <>
          <button className="knopf haupt" type="button" onClick={() => setAsked(false)}>{t('Zurück')}</button>
          <button className="knopf" type="button" onClick={run(onDiscard)}>{t('Verwerfen')}</button>
        </> : <>
          <button className="knopf haupt" type="button" onClick={() => onResume(journal)}>{t('Fortsetzen')}</button>
          <button className="knopf" type="button" onClick={run(onFinish)}>{t('Beenden und speichern')}</button>
          <button className="leise" type="button" onClick={() => setAsked(true)}>{t('Verwerfen')}</button>
        </>}
      </div>
      {error && <p role="alert">{t('Das hat nicht geklappt: {why}', { why: error })}</p>}
    </div></main></div></div>
  );
}
