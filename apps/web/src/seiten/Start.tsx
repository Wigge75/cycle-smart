import { useState, useSyncExternalStore } from 'react';
import type { ConnectionState } from '@cycling/bluetooth';
import { powerZone, workoutPeak, workoutSeconds, type Workout } from '@cycling/core';
import type { Planned } from '../speicher/calendar.ts';
import { load, usePlan } from '../app/library.ts';
import { navigate, useApp, useMedia, useNarrow } from '../app/context.ts';
import { devices, useConnection } from '../app/devices.ts';
import { demo, inBrowserApp, intervals, thisDevice } from '../app/platform.ts';
import { dateText, dayText, minutes, timeText, weekday } from '../app/format.ts';
import { StepButton } from '../bausteine/StepButton.tsx';
import { Page } from '../bausteine/Page.tsx';
import { PlanChart } from '../bausteine/WorkoutChart.tsx';
import { LastRides } from './Rides.tsx';

const STATE: Record<ConnectionState, [string, string]> = {
  connected: ['verbunden', 'verbunden'], disconnected: ['getrennt', 'getrennt'], connecting: ['verbindet', 'verbindet …'],
  reconnecting: ['verbindet', 'verbindet neu …'], occupied: ['belegt', 'belegt'],
};

/** So viele geplante Trainings und letzte Fahrten sind sichtbar. Weitere Trainings erreicht man durch Scrollen in der Liste, weitere Fahrten unter „Fahrten“. */
const VISIBLE = 3;
type Ready = Planned & { workout: Workout };

function Refresh() {
  const { profile } = useApp(), running = useSyncExternalStore(intervals!.subscribe, () => intervals!.busy(profile.id));
  return <button className="leise" type="button" disabled={running} onClick={() => void intervals!.refresh(profile.id)}>{running ? 'Lädt …' : 'Aktualisieren'}</button>;
}
/** Sagt, warum im Kalender nichts oder womöglich etwas Altes steht. */
function PlanNote() {
  const { profile } = useApp(), { plan, state } = usePlan(profile.id);
  if (demo) return null;
  if (!state) return <p className="soft" style={{ marginTop: 10 }}>Verbinde im <a href="#/profil">Profil</a> intervals.icu, dann stehen hier deine geplanten Trainings.</p>;
  const stand = state.fetchedAt !== null && ` Stand: ${weekday(new Date(state.fetchedAt))}, ${timeText(new Date(state.fetchedAt))} Uhr.`;
  if (state.problem === 'key') return <p className="soft" style={{ marginTop: 10 }}>intervals.icu nimmt deinen Schlüssel nicht mehr an. Bitte ersetze ihn im <a href="#/profil">Profil</a>.{stand}</p>;
  if (state.problem) return <p className="soft" style={{ marginTop: 10 }}>intervals.icu ist gerade nicht erreichbar.{stand}</p>;
  return plan.length || state.fetchedAt === null ? null : <p className="soft" style={{ marginTop: 10 }}>In den nächsten zwei Wochen ist kein Radtraining geplant.</p>;
}

export function Start() {
  const { profile, startRide, rides } = useApp();
  const { plan: all, state } = usePlan(profile.id), plan = all.filter((p): p is Ready => p.workout !== null), unreadable = all.filter((p) => !p.workout);
  const [selected, select] = useState<string | null>(null);
  const outside = unreadable.find((p) => p.today), known = demo || !!state?.fetchedAt;
  const [freeWatts, setFreeWatts] = useState(() => Math.round((profile.ftp * 0.57) / 5) * 5);
  const kickr = useConnection(devices.trainer), belt = useConnection(devices.heartRate), ready = kickr === 'connected';
  const narrow = useNarrow(), stacked = useMedia('(max-width:1000px)');
  const shown = plan.find((p) => p.id === selected) ?? plan.find((p) => p.today), next = plan[0];
  const changeWatts = (d: number, big: boolean) => setFreeWatts((w) => Math.max(50, Math.min(profile.maxWatts, w + d * (big ? 20 : 5))));

  return (
    <Page id="start" title="Start" status="handy">
      <div className="aufteilung">
        {shown ? (
          <section className="heute">
            <div><p className="datum">{dateText(shown.date)}</p><h1>{shown.name}</h1></div>
            <div className="zahlen">
              <div className="gross"><b>{minutes(workoutSeconds(shown.workout))}</b><span>min</span></div>
              <div className="werte">
                <div className="wert"><b>{Math.round(workoutPeak(shown.workout) * profile.ftp)}</b><span>Watt höchstens</span></div>
                <div className="wert"><b>{load(shown.workout)}</b><span>SP</span></div>
              </div>
            </div>
            <div className="plan"><PlanChart steps={shown.workout.steps} ftp={profile.ftp} height={narrow ? 96 : 140} /></div>
            <div className="reihe">
              {ready ? <button className="knopf haupt" type="button" onClick={() => startRide(shown.workout)}>{shown.today ? 'Training starten' : 'Heute schon fahren'}</button>
                : <><a className="knopf haupt" href="#/geraete">KICKR verbinden</a><p className="soft">Danach kannst du starten.</p></>}
            </div>
          </section>
        ) : (
          <section className="heute" style={{ justifyContent: 'center' }}><div className="leer">
            <p className="datum">{dateText(new Date())}</p>
            <h1 className="titel" style={{ margin: 0 }}>{outside ? outside.name : known ? 'Heute ist nichts geplant' : `Hallo ${profile.name.split(' ')[0]}`}</h1>
            <p>{outside && 'Dieses Training hat keine Wattvorgaben, die App kann es nicht steuern. '}{next && `Dein nächstes Training ist am ${dayText(next.date)}. `}{known && !outside ? 'Wenn du trotzdem fahren willst, nimm' : 'Nimm'} etwas aus der Bibliothek oder fahr frei.</p>
            <div className="reihe" style={{ alignSelf: 'stretch' }}><button className="knopf haupt" type="button" onClick={() => navigate('bibliothek')}>Training aussuchen</button></div>
          </div></section>
        )}
        <div className="rechts-spalte">
          <section className="geplant">
            <div className="kopfzeile"><h2>Geplant{plan.length > VISIBLE && ` (${plan.length})`}</h2>{state && <Refresh />}</div>
            <PlanNote />
            <ul className={plan.length > VISIBLE ? 'tage rollt' : 'tage'}>{plan.map((p) => (
              <li key={p.id}><button type="button" aria-pressed={shown?.id === p.id} onClick={() => { select(p.id); if (stacked) scrollTo({ top: 0, behavior: 'smooth' }); }}>
                <small>{p.today ? 'Heute' : dayText(p.date)}, {minutes(workoutSeconds(p.workout))} min</small>
                <PlanChart mini steps={p.workout.steps} ftp={profile.ftp} /><b>{p.name}</b>
              </button></li>
            ))}</ul>
            {unreadable.length > 0 && <p className="hilfe ohne">Ohne Wattvorgaben, deshalb hier nicht fahrbar: {unreadable.map((p) => `${p.name} (${p.today ? 'heute' : dayText(p.date)})`).join(', ')}</p>}
          </section>
          {!demo && <section><h2>Letzte Fahrten</h2>{rides.length ? <LastRides rides={rides.slice(0, VISIBLE)} /> : <p className="soft" style={{ marginTop: 10 }}>{inBrowserApp ? `Auf diesem ${thisDevice} noch keine.` : 'Noch keine. Jede beendete Fahrt landet hier.'}</p>}</section>}
          <section className="frei">
            <h2>Frei fahren</h2>
            <div className="steller">
              <StepButton direction={-1} label="Zielwatt" onStep={changeWatts} />
              <output aria-live="polite" style={{ color: `var(--z${powerZone(freeWatts / profile.ftp)})` }}>{freeWatts}<small>W</small></output>
              <StepButton direction={1} label="Zielwatt" onStep={changeWatts} />
            </div>
            {ready ? <button className="knopf" type="button" onClick={() => startRide(null, freeWatts)}>Mit {freeWatts} Watt losfahren</button>
              : <a className="knopf" href="#/geraete">Erst KICKR verbinden</a>}
          </section>
        </div>
      </div>
      <a className="geraete" href="#/geraete">
        {([['KICKR CORE', kickr], ['Brustgurt', belt]] as const).map(([name, state]) => (
          <div key={name}><p><b>{name}</b><span className="soft">{STATE[state][1]}</span></p><div className={`linie ${STATE[state][0]}`}>{state === 'occupied' && <u />}<i /></div></div>
        ))}
      </a>
    </Page>
  );
}
