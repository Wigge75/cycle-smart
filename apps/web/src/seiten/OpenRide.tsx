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
  const run = (f: (j: Journal) => Promise<void>) => () => { f(journal).catch((e: unknown) => setError(e instanceof Error ? e.message : String(e))); };
  return (
    <div className="app"><div className="seite"><main style={{ justifyContent: 'center' }}><div className="leer">
      <p>{dateText(date)}, {timeText(date)} Uhr, {journal.head.rider.name}</p>
      <h1 className="titel">{asked ? 'Fahrt verwerfen?' : 'Deine Fahrt ist noch offen'}</h1>
      <p>{asked ? `${time} und ${km(s.meters)} km gehen endgültig verloren.` : `${s.name}: ${time} und ${km(s.meters)} km sind gespeichert. Beim Fortsetzen geht es an derselben Stelle weiter, sobald du trittst.${stopsWhenHidden ? ' KICKR und Brustgurt tippst du dann einmal neu an.' : ''}`}</p>
      <div className="reihe">
        {asked ? <>
          <button className="knopf haupt" type="button" onClick={() => setAsked(false)}>Zurück</button>
          <button className="knopf" type="button" onClick={run(onDiscard)}>Verwerfen</button>
        </> : <>
          <button className="knopf haupt" type="button" onClick={() => onResume(journal)}>Fortsetzen</button>
          <button className="knopf" type="button" onClick={run(onFinish)}>Beenden und speichern</button>
          <button className="leise" type="button" onClick={() => setAsked(true)}>Verwerfen</button>
        </>}
      </div>
      {error && <p role="alert">Das hat nicht geklappt: {error}</p>}
    </div></main></div></div>
  );
}
