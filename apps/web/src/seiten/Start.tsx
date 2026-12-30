import { useState, useSyncExternalStore } from 'react';
import type { ConnectionState } from '@cycling/bluetooth';
import { powerZone, workoutPeak, workoutSeconds, type Workout } from '@cycling/core';
import type { Planned } from '../speicher/calendar.ts';
import { load, usePlan } from '../app/library.ts';
import { navigate, useApp, useMedia, useNarrow } from '../app/context.ts';
import { devices, useConnection } from '../app/devices.ts';
import { demo, inBrowserApp, intervals, onlyInBrowser, thisDevice } from '../app/platform.ts';
import { dateText, dayText, minutes, timeText, weekday } from '../app/format.ts';
import { label, t } from '../app/i18n.ts';
import { Linked } from '../bausteine/Linked.tsx';
import { StepButton } from '../bausteine/StepButton.tsx';
import { Page } from '../bausteine/Page.tsx';
import { PlanChart } from '../bausteine/WorkoutChart.tsx';
import { LastRides } from './Rides.tsx';

const STATE: Record<ConnectionState, [string, string]> = {
  connected: ['verbunden', t('verbunden')], disconnected: ['getrennt', t('getrennt')], connecting: ['verbindet', t('verbindet …')],
  reconnecting: ['verbindet', t('verbindet neu …')], occupied: ['belegt', t('belegt')],
};

/** So viele geplante Trainings und letzte Fahrten sind sichtbar. Weitere Trainings erreicht man durch Scrollen in der Liste, weitere Fahrten unter „Fahrten“. */
const VISIBLE = 3;
type Ready = Planned & { workout: Workout };

function Refresh() {
  const { profile } = useApp(), running = useSyncExternalStore(intervals!.subscribe, () => intervals!.busy(profile.id));
  return <button className="leise" type="button" disabled={running} onClick={() => void intervals!.refresh(profile.id)}>{running ? t('Lädt …') : t('Aktualisieren')}</button>;
}
/** Sagt, warum im Kalender nichts oder womöglich etwas Altes steht. */
function PlanNote() {
  const { profile } = useApp(), { plan, state } = usePlan(profile.id);
  if (demo) return null;
  if (!state) return <p className="soft" style={{ marginTop: 10 }}><Linked href="#/profil" text={t('Verbinde im [Profil] intervals.icu, dann stehen hier deine geplanten Trainings.')} /></p>;
  const stand = state.fetchedAt !== null && ` ${t('Stand: {day}, {time}.', { day: weekday(new Date(state.fetchedAt)), time: timeText(new Date(state.fetchedAt)) })}`;
  if (state.problem === 'key') return <p className="soft" style={{ marginTop: 10 }}><Linked href="#/profil" text={t('intervals.icu nimmt deinen Schlüssel nicht mehr an. Bitte ersetze ihn im [Profil].')} />{stand}</p>;
  if (state.problem) return <p className="soft" style={{ marginTop: 10 }}>{t('intervals.icu ist gerade nicht erreichbar.')}{stand}</p>;
  return plan.length || state.fetchedAt === null ? null : <p className="soft" style={{ marginTop: 10 }}>{t('In den nächsten zwei Wochen ist kein Radtraining geplant.')}</p>;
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
    <Page id="start" title={t('Start')} status="handy">
      <div className="aufteilung">
        {shown ? (
          <section className="heute">
            <div><p className="datum">{dateText(shown.date)}</p><h1>{shown.name}</h1></div>
            <div className="zahlen">
              <div className="gross"><b>{minutes(workoutSeconds(shown.workout))}</b><span>min</span></div>
              <div className="werte">
                <div className="wert"><b>{Math.round(workoutPeak(shown.workout) * profile.ftp)}</b><span>{t('Watt höchstens')}</span></div>
                <div className="wert"><b>{load(shown.workout)}</b><span>SP</span></div>
              </div>
            </div>
            <div className="plan"><PlanChart steps={shown.workout.steps} ftp={profile.ftp} height={narrow ? 96 : 140} /></div>
            <div className="reihe">
              {ready ? <button className="knopf haupt" type="button" onClick={() => startRide(shown.workout)}>{shown.today ? t('Training starten') : t('Heute schon fahren')}</button>
                : <><a className="knopf haupt" href="#/geraete">{t('Trainer verbinden')}</a><p className="soft">{t('Danach kannst du starten.')}</p></>}
            </div>
          </section>
        ) : (
          <section className="heute" style={{ justifyContent: 'center' }}><div className="leer">
            <p className="datum">{dateText(new Date())}</p>
            <h1 className="titel" style={{ margin: 0 }}>{outside ? outside.name : known ? t('Heute ist nichts geplant') : t('Hallo {name}', { name: profile.name.split(' ')[0]! })}</h1>
            <p>{outside && `${t('Dieses Training hat keine Wattvorgaben, die App kann es nicht steuern.')} `}{next && `${t('Dein nächstes Training ist am {day}.', { day: dayText(next.date) })} `}{known && !outside ? t('Wenn du trotzdem fahren willst, nimm etwas aus der Bibliothek oder fahr frei.') : t('Nimm etwas aus der Bibliothek oder fahr frei.')}</p>
            <div className="reihe" style={{ alignSelf: 'stretch' }}><button className="knopf haupt" type="button" onClick={() => navigate('bibliothek')}>{t('Training aussuchen')}</button></div>
          </div></section>
        )}
        <div className="rechts-spalte">
          <section className="geplant">
            <div className="kopfzeile"><h2>{t('Geplant')}{plan.length > VISIBLE && ` (${plan.length})`}</h2>{state && <Refresh />}</div>
            <PlanNote />
            <ul className={plan.length > VISIBLE ? 'tage rollt' : 'tage'}>{plan.map((p) => (
              <li key={p.id}><button type="button" aria-pressed={shown?.id === p.id} onClick={() => { select(p.id); if (stacked) scrollTo({ top: 0, behavior: 'smooth' }); }}>
                <small>{p.today ? t('Heute') : dayText(p.date)}, {minutes(workoutSeconds(p.workout))} min</small>
                <PlanChart mini steps={p.workout.steps} ftp={profile.ftp} /><b>{p.name}</b>
              </button></li>
            ))}</ul>
            {unreadable.length > 0 && <p className="hilfe ohne">{t('Ohne Wattvorgaben, deshalb hier nicht fahrbar: {list}', { list: unreadable.map((p) => `${p.name} (${p.today ? t('heute') : dayText(p.date)})`).join(', ') })}</p>}
          </section>
          {!demo && <section><h2>{t('Letzte Fahrten')}</h2>{rides.length ? <><LastRides rides={rides.slice(0, VISIBLE)} />{onlyInBrowser && <p className="hilfe"><Linked href="#/profil" text={t('Nur auf diesem {device} gespeichert. Sichere sie ab und zu im [Profil].', { device: thisDevice })} /></p>}</> : <p className="soft" style={{ marginTop: 10 }}>{inBrowserApp ? t('Auf diesem {device} noch keine.', { device: thisDevice }) : t('Noch keine. Jede beendete Fahrt landet hier.')}</p>}</section>}
          <section className="frei">
            <h2>{t('Frei fahren')}</h2>
            <div className="steller">
              <StepButton direction={-1} label={t('Zielwatt')} onStep={changeWatts} />
              <output aria-live="polite" style={{ color: `var(--z${powerZone(freeWatts / profile.ftp)})` }}>{freeWatts}<small>W</small></output>
              <StepButton direction={1} label={t('Zielwatt')} onStep={changeWatts} />
            </div>
            {ready ? <button className="knopf" type="button" onClick={() => startRide(null, freeWatts)}>{t('Mit {watts} Watt losfahren', { watts: freeWatts })}</button>
              : <a className="knopf" href="#/geraete">{t('Erst Trainer verbinden')}</a>}
          </section>
        </div>
      </div>
      <a className="geraete" href="#/geraete">
        {([[label(devices.trainer.name), kickr], [t('Brustgurt'), belt]] as const).map(([name, state]) => (
          <div key={name}><p><b>{name}</b><span className="soft">{STATE[state][1]}</span></p><div className={`linie ${STATE[state][0]}`}>{state === 'occupied' && <u />}<i /></div></div>
        ))}
      </a>
    </Page>
  );
}
