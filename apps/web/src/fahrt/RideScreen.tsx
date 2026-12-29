import { useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { powerZone, pulseZone, ZONE_NAMES } from '@cycling/core';
import { useApp } from '../app/context.ts';
import { clockText, km, kmh } from '../app/format.ts';
import { pulseStarts } from '../app/profiles.ts';
import { realDevices, useConnection, usePicker } from '../app/devices.ts';
import { screenLock, stopsWhenHidden } from '../app/platform.ts';
import { Icon } from '../bausteine/Icon.tsx';
import { StepButton } from '../bausteine/StepButton.tsx';
import { RideChart } from '../bausteine/WorkoutChart.tsx';
import type { RideController } from './controller.ts';

/** So lange versucht es die App allein, dann bietet sie im Browser auch die Geräteliste an. */
const PICK_AFTER_S = 20;

/** Trainingsbildschirm mit allen Zuständen. Regeln: design/fahren/grundlagen.md */
export function RideScreen({ controller: c, saveError, onSave, onDiscard }: { controller: RideController; saveError: string | null; onSave: () => void; onDiscard: () => void }) {
  useSyncExternalStore(c.subscribe, c.getVersion);
  const { profile, dark, updateProfile } = useApp();
  const belt = useConnection(c.heartRate);
  useKeys(c);
  // Im Browser muss man die Geräte nach dem Neuladen einmal antippen, auch mitten in einer offenen Fahrt
  const chooser = realDevices?.chooser ?? false, kickrList = usePicker('trainer'), beltList = usePicker('heartRate');

  const { ride, question } = c, free = ride.free, done = ride.done, lost = !c.connected && !question && !done;
  const ready = ride.has('ready') && !lost, paused = !ride.running && !lost, riding = ride.running;
  const watts = ride.power, target = riding ? ride.target : ride.fullTarget, zone = powerZone((watts ?? 0) / ride.ftp), diff = (watts ?? 0) - target;
  const totals = ride.totals, speed = ride.speed, bpm = ride.heartRate, pz = bpm === null ? null : pulseZone(bpm, pulseStarts(profile));
  const mustPick = chooser && !realDevices!.trainer.known, pickBelt = chooser && !done && !realDevices!.heartRate.known;
  const time = clockText(ride.elapsed), current = ride.current;
  const problem = saveError ?? c.recorder?.problem ?? null, saved = clockText(c.recorder?.savedSeconds ?? 0);

  const name = free ? 'Freies Fahren' : stepName(ride.info[current.index]!);
  const message = problem ? `Speichern klappt gerade nicht (${problem}). App offen lassen, sie versucht es weiter`
    : lost && mustPick && kickrList.ended ? (kickrList.ended === 'nothing' ? 'Kein Gerät ausgewählt. Tritt kurz in die Pedale und versuch es noch einmal' : kickrList.ended.error)
    : lost && mustPick ? 'Verbinde den KICKR, dann geht es an derselben Stelle weiter'
    : lost ? `Verbindet sich von selbst neu, seit ${clockText(ride.heldFor('lost'))}`
    : question === 'end' ? `${time} gefahren`
    : question === 'discard' ? `${time} gehen endgültig verloren`
    : done ? `${time} gefahren. Beenden oder frei weiterfahren?`
    : ready ? (stopsWhenHidden && screenLock?.problem ? 'Der Bildschirm kann ausgehen. Stell die automatische Sperre aus' : stopsWhenHidden ? 'Tritt los, dann geht es los. Lass die Seite dabei sichtbar' : 'Tritt los, dann geht es los')
    : ride.has('user') ? `Pausiert seit ${clockText(ride.heldFor('user'))}`
    : ride.has('auto') ? 'Automatisch pausiert. Tritt los, dann geht es weiter'
    : ride.ease ? `${ride.ease.reason === 'lost' ? 'Wieder verbunden' : 'Weiter geht es'}${target < ride.fullTarget ? `. Ziel steigt sanft auf ${ride.fullTarget} W` : ''}`
    : Math.abs(diff) <= 5 ? 'Im Ziel' : `${Math.abs(diff)} W ${diff < 0 ? 'unter' : 'über'} Ziel`;

  const pulse = <><b>{bpm ?? '–'}</b><small>Puls{pz && <>, <em style={{ color: `var(--z${pz})` }}>Z{pz}</em></>}</small></>;
  const pulseTop = <><small>Puls{pz && <>, <em style={{ color: `var(--z${pz})` }}>Z{pz}</em></>}</small><b>{bpm ?? '–'}</b></>;
  const adjust = (label: string, value: string, caption?: string): ReactNode => (
    <div className="wahl">
      <StepButton direction={-1} label={label} onStep={(d, big) => c.adjust(d, big)} title={`Tippen ${free ? '5 W' : '1 %'}, Halten ${free ? '20 W' : '5 %'}. Taste: Pfeil runter`} />
      <div><b>{value}</b>{caption && <small>{caption}</small>}</div>
      <StepButton direction={1} label={label} onStep={(d, big) => c.adjust(d, big)} title={`Tippen ${free ? '5 W' : '1 %'}, Halten ${free ? '20 W' : '5 %'}. Taste: Pfeil hoch`} />
    </div>
  );
  const wide = (label: string, onClick: () => void, main = false) => <button key={label} type="button" className={main ? 'breit voll' : 'breit'} onClick={onClick}>{label}</button>;

  return (
    <div className="fahrt" onPointerUp={releaseFocus}>
      <main className={['seite', free && 'frei', lost && 'sucht', paused && 'ruht', !riding || ride.ease ? 'nurmeldung' : ''].filter(Boolean).join(' ')} style={{ '--zone': `var(--z${zone})` }}>
        <header className="kopf">
          <div className="titel"><h1>{name}</h1><div className="geraete">
            {c.connected ? <span><i />KICKR</span> : <span className="weg"><i />KICKR getrennt</span>}
            {belt === 'connected' ? <span><i />Brustgurt</span>
              : pickBelt ? <button type="button" onClick={beltList.pick}>Brustgurt verbinden</button> : <span>Ohne Brustgurt</span>}
          </div></div>
          <button className="rund" type="button" aria-label={dark ? 'Helle Ansicht' : 'Dunkle Ansicht'} onClick={() => updateProfile({ theme: dark ? 'hell' : 'dunkel' })}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2.5" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" /></svg>
          </button>
        </header>

        <section className="haupt">
          {lost ? <p className="wort lang">KICKR<br />getrennt</p>
            : question === 'end' ? <p className="wort lang">Fahrt<br />beenden?</p>
            : question === 'discard' ? <p className="wort lang eng">Fahrt<br />verwerfen?</p>
            : done ? <p className="wort lang">Training<br />geschafft</p>
            : ready ? <p className="wort">Bereit</p>
            : paused ? <p className="wort">Pause</p>
            : <p className="watt"><b>{watts ?? '–'}</b><span>W</span></p>}
          <div className="neben">
            {free ? <>
              <div><small>Gefahren</small><b>{time}</b></div>
              <div className="mac"><small>Zielwatt</small>{riding ? adjust('Zielwatt', String(ride.freeWatts)) : <b>{ride.freeWatts}</b>}</div>
              {!lost && <div className="handy">{pulseTop}</div>}
            </> : <>
              <div><small>Ziel</small><b>{target}</b></div>
              <div><small>Noch</small><b>{clockText(Math.ceil(current.start + current.step.seconds - ride.elapsed - 1e-6))}</b></div>
              {!lost && <div className="handy">{pulseTop}</div>}
            </>}
          </div>
        </section>

        <section className="linie">
          <div className="pendel"><div className="punkt" style={riding ? { left: `${Math.max(2, Math.min(98, 50 + diff * 1.1))}%` } : undefined} /></div>
          <div className="zeile">
            <div>{riding && !ride.ease && `Z${zone} ${ZONE_NAMES[zone]}`}</div>
            <div className="meldung" role="status">{message}</div>
            <div>{riding && !ride.ease && !free && nextText(c)}</div>
          </div>
        </section>

        <section className="fuss">
          {lost ? (
            <div className="hilfe"><p className="sicher"><Icon name="haken" stroke={3} /><span>Bis {saved} ist alles gespeichert</span></p>
              <ul>{mustPick ? <><li>Tritt kurz in die Pedale, damit der KICKR aufwacht.</li><li>{realDevices!.lastName('trainer') ? `Wähle in der Liste „${realDevices!.lastName('trainer')}“.` : 'Wähle ihn in der Liste.'}</li></> : <><li>Tritt locker weiter, dein Training wartet.</li><li>Dauert es länger? Prüfe das Netzkabel.</li></>}<li>Schließe andere KICKR-Apps, etwa Zwift.</li></ul></div>
          ) : (
            <div className="werte">
              <div className="mac">{pulse}</div>
              {riding && <div><b>{ride.currentCadence ?? '–'}</b><small>Tritte/min</small></div>}
              {free && <div className="mac"><b>{totals.power === null ? '–' : Math.round(totals.power)}</b><small>Ø Watt</small></div>}
              <div><b>{km(totals.meters)}</b><small>km</small></div>
              <div><b>{speed === null ? '–' : kmh(speed)}</b><small>km/h</small></div>
              <div><b>{Math.round(totals.kcal)}</b><small>kcal</small></div>
            </div>
          )}
          <div className="steuer">
            {lost ? <>{wide('Beenden', () => c.ask('end'))}{mustPick ? wide('KICKR verbinden', kickrList.pick, true) : <>{chooser && ride.heldFor('lost') > PICK_AFTER_S && wide('Neu auswählen', kickrList.pick)}{wide('Jetzt verbinden', () => c.reconnect(), true)}</>}</>
              : question === 'end' ? <>{wide('Verwerfen', () => c.ask('discard'))}{wide('Zurück', () => c.ask(null))}{wide('Speichern', onSave, true)}</>
              : question === 'discard' ? <>{wide('Zurück', () => c.ask('end'))}{wide('Verwerfen', onDiscard, true)}</>
              : done ? <>{wide('Weiterfahren', () => c.continueFree())}{wide('Beenden', onSave, true)}</>
              : ready ? wide('Zurück zum Start', onDiscard)
              : paused ? <>{wide('Beenden', () => c.ask('end'))}{wide('Weiter', () => c.togglePause(), true)}</>
              : <>{free ? <div className="handy">{adjust('Zielwatt', String(ride.freeWatts), 'Zielwatt')}</div> : adjust('Intensität', `${Math.round(ride.intensity * 100)} %`, 'Intensität')}
                <button type="button" className="rund halt" aria-label="Pause" aria-keyshortcuts="Space" title="Taste: Leertaste" onClick={() => c.togglePause()}><Icon name="pause" stroke={3} /></button></>}
          </div>
        </section>

        <section className="profil">
          <div className="pkopf"><div>{!ride.workout ? 'Verlauf' : free ? 'Training geschafft, frei weiter' : `${time} gefahren, noch ${clockText(Math.ceil(ride.planned! - ride.elapsed - 1e-6))}`}</div>
            <div className="legende">
              <span><svg viewBox="0 0 26 4"><path d="M0 2h26" stroke="var(--text)" strokeWidth="2.5" /></svg>Watt</span>
              <span><svg viewBox="0 0 26 4"><path d="M0 2h26" stroke="var(--neben)" strokeWidth="2.5" strokeDasharray="6 4" /></svg>Puls</span>
            </div></div>
          <div className="bild"><RideChart steps={ride.steps} points={ride.points} ftp={ride.ftp} maxWatts={ride.maxWatts} now={ride.elapsed} width={chartSeconds(ride)} /></div>
        </section>
      </main>
    </div>
  );
}

/** Breite des Verlaufs: das Training, beim freien Fahren wachsend in Schritten von 15 Minuten. */
function chartSeconds({ planned, free, elapsed }: RideController['ride']) {
  if (!free) return planned!;
  const start = planned ?? 0;
  return start + Math.max(planned ? 900 : 1800, Math.ceil((elapsed - start + 60) / 900) * 900);
}

function stepName({ kind, interval, intervals }: RideController['ride']['info'][number]) {
  if (kind === 'warmup') return 'Einfahren';
  if (kind === 'cooldown') return 'Ausfahren';
  if (kind === 'recovery') return 'Erholung';
  return intervals > 1 ? `Intervall ${interval} von ${intervals}` : 'Hauptteil';
}

function nextText({ ride }: RideController) {
  const next = ride.steps[ride.current.index + 1];
  if (!next) return 'Danach geschafft';
  const from = ride.wattsFor(next.from), to = ride.wattsFor(next.to);
  return `Danach ${clockText(next.seconds)} mit ${from === to ? from : `${from} bis ${to}`} W`;
}

/** Nach Maus oder Finger verliert der Knopf den Fokus, sonst würde die Leertaste ihn noch einmal drücken. */
function releaseFocus() { requestAnimationFrame(() => { if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur(); }); }

function useKeys(c: RideController) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === ' ') {
        if (e.repeat || document.activeElement instanceof HTMLButtonElement) return; // per Tabulator gewählter Knopf
        e.preventDefault(); c.togglePause();
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); c.adjust(e.key === 'ArrowUp' ? 1 : -1, e.shiftKey); }
      else if (e.key === 'Escape' && c.question) c.ask(c.question === 'discard' ? 'end' : null);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [c]);
}
