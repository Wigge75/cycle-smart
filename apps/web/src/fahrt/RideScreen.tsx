import { label, t, tr } from '../app/i18n.ts';
import { useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { powerZone, pulseZone, ZONE_NAMES } from '@cycling/core';
import { useApp } from '../app/context.ts';
import { clockText, km, kmh } from '../app/format.ts';
import { pulseStarts } from '../app/profiles.ts';
import { devices, onRemoteStep, realDevices, useConnection, usePicker, useRemoteInfo, useRemoteKeys } from '../app/devices.ts';
import { useVoice } from '../app/voice.ts';
import { screenLock, stopsWhenHidden } from '../app/platform.ts';
import { Dot } from '../bausteine/Dot.tsx';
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
  const remote = useConnection(devices.remote), { restarting } = useRemoteInfo(), { awake } = useRemoteKeys(), keepRemote = awake && c.ride.running;
  useEffect(() => { devices.remote.keepAwake(keepRemote); return () => devices.remote.keepAwake(false); }, [keepRemote]);
  useKeys(c);
  useEffect(() => onRemoteStep((direction) => c.adjust(direction)), [c]);
  const { state: voice, said } = useVoice(c, !!profile.voice);
  // Im Browser muss man die Geräte nach dem Neuladen einmal antippen, auch mitten in einer offenen Fahrt
  const chooser = realDevices?.chooser ?? false, kickrList = usePicker('trainer'), beltList = usePicker('heartRate'), remoteList = usePicker('remote');

  const { ride, question } = c, free = ride.free, done = ride.done, lost = !c.connected && !question && !done;
  const ready = ride.has('ready') && !lost, paused = !ride.running && !lost, riding = ride.running;
  const watts = ride.power, target = riding ? ride.target : ride.fullTarget, zone = powerZone((watts ?? 0) / ride.ftp), diff = (watts ?? 0) - target;
  const totals = ride.totals, speed = ride.speed, bpm = ride.heartRate, pz = bpm === null ? null : pulseZone(bpm, pulseStarts(profile));
  const mustPick = chooser && !realDevices!.trainer.known, pickBelt = chooser && !done && !realDevices!.heartRate.known;
  // Nur wer schon einen Klicker benutzt hat, bekommt ihn angeboten
  const pickRemote = chooser && !done && !realDevices!.remote.known && realDevices!.lastName('remote') !== null;
  const time = clockText(ride.elapsed), current = ride.current;
  const problem = saveError ?? c.recorder?.problem ?? null, saved = clockText(c.recorder?.savedSeconds ?? 0);

  const name = free ? t('Freies Fahren') : stepName(ride.info[current.index]!);
  const message = problem ? t('Speichern klappt gerade nicht ({why}). App offen lassen, sie versucht es weiter', { why: tr(problem) })
    : lost && mustPick && kickrList.ended ? (kickrList.ended === 'nothing' ? t('Kein Gerät ausgewählt. Tritt kurz in die Pedale und versuch es noch einmal') : kickrList.ended.error)
    : lost && mustPick ? t('Verbinde den Trainer, dann geht es an derselben Stelle weiter')
    : lost ? t('Verbindet sich von selbst neu, seit {time}', { time: clockText(ride.heldFor('lost')) })
    : question === 'end' ? t('{time} gefahren', { time })
    : question === 'discard' ? t('{time} gehen endgültig verloren', { time })
    : done ? t('{time} gefahren. Beenden oder frei weiterfahren?', { time })
    : ready ? (stopsWhenHidden && screenLock?.problem ? t('Der Bildschirm kann ausgehen. Stell die automatische Sperre aus') : stopsWhenHidden ? t('Tritt los, dann geht es los. Lass die Seite dabei sichtbar') : t('Tritt los, dann geht es los'))
    : ride.has('user') ? t('Pausiert seit {time}', { time: clockText(ride.heldFor('user')) })
    : ride.has('auto') ? t('Automatisch pausiert. Tritt los, dann geht es weiter')
    : ride.ease ? `${ride.ease.reason === 'lost' ? t('Wieder verbunden') : t('Weiter geht es')}${target < ride.fullTarget ? t('. Ziel steigt sanft auf {watts} W', { watts: ride.fullTarget }) : ''}`
    : Math.abs(diff) <= 5 ? t('Im Ziel') : t(diff < 0 ? '{n} W unter Ziel' : '{n} W über Ziel', { n: Math.abs(diff) });

  const pulse = <><b>{bpm ?? '–'}</b><small>{t('Puls')}{pz && <>, <em style={{ color: `var(--z${pz})` }}>Z{pz}</em></>}</small></>;
  const pulseTop = <><small>{t('Puls')}{pz && <>, <em style={{ color: `var(--z${pz})` }}>Z{pz}</em></>}</small><b>{bpm ?? '–'}</b></>;
  const steps = { small: free ? '5 W' : '1 %', big: free ? '20 W' : '5 %' };
  const adjust = (label: string, value: string, caption?: string): ReactNode => (
    <div className="wahl">
      <StepButton direction={-1} label={label} onStep={(d, big) => c.adjust(d, big)} title={t('Tippen {small}, Halten {big}. Taste: Pfeil runter', steps)} />
      <div><b>{value}</b>{caption && <small>{caption}</small>}</div>
      <StepButton direction={1} label={label} onStep={(d, big) => c.adjust(d, big)} title={t('Tippen {small}, Halten {big}. Taste: Pfeil hoch', steps)} />
    </div>
  );
  const value = free ? `${ride.freeWatts} W` : `${Math.round(ride.intensity * 100)} %`;
  const spoken = !said ? '' : said.command === 'pause' ? t('Pause') : said.command === 'resume' ? t('Weiter')
    : said.limit ? (said.command === 'up' ? t('{value}, höher geht nicht', { value }) : t('{value}, tiefer geht nicht', { value })) : `${said.command === 'up' ? t('Power hoch') : t('Power runter')}, ${value}`;
  const wide = (label: string, onClick: () => void, main = false) => <button key={label} type="button" className={main ? 'breit voll' : 'breit'} onClick={onClick}>{label}</button>;

  return (
    <div className="fahrt" onPointerUp={releaseFocus}>
      <main className={['seite', free && 'frei', lost && 'sucht', paused && 'ruht', !riding || ride.ease ? 'nurmeldung' : ''].filter(Boolean).join(' ')} style={{ '--zone': `var(--z${zone})` }}>
        <header className="kopf">
          <div className="titel"><h1>{name}</h1><div className="geraete">
            {c.connected ? <span><Dot state="connected" />{t('Trainer')}</span> : <span className="weg"><Dot state="reconnecting" />{t('Trainer getrennt')}</span>}
            {belt === 'connected' ? <span><Dot state={belt} />{t('Brustgurt')}</span>
              : pickBelt ? <button type="button" onClick={() => beltList.pick()}>{t('Brustgurt verbinden')}</button> : belt === 'disconnected' ? <span>{t('Ohne Brustgurt')}</span> : <span><Dot state={belt} />{t('Brustgurt getrennt')}</span>}
            {/* Beim Neustart zum Wachhalten wechselt nur der Punkt kurz auf Rot, der Text bleibt ruhig */}
            {remote === 'connected' || restarting ? <span><Dot state={remote} />{t('Klicker')}</span>
              : pickRemote ? !lost && <button type="button" onClick={() => remoteList.pick()}>{t('Klicker verbinden')}</button> : remote !== 'disconnected' && <span><Dot state={remote} />{t('Klicker schläft')}</span>}
            {voice === 'on' ? <span><Icon name="mikrofon" size={20} />{t('Hört zu')}</span> : voice !== 'off' && <span className="weg" title={voice.problem}>{t('Sprachsteuerung aus')}</span>}
          </div></div>
          <button className="rund" type="button" aria-label={dark ? t('Helle Ansicht') : t('Dunkle Ansicht')} onClick={() => updateProfile({ theme: dark ? 'hell' : 'dunkel' })}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2.5" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" /></svg>
          </button>
        </header>

        <section className="haupt">
          {lost ? <p className="wort lang">{t('Trainer\ngetrennt')}</p>
            : question === 'end' ? <p className="wort lang">{t('Fahrt\nbeenden?')}</p>
            : question === 'discard' ? <p className="wort lang eng">{t('Fahrt\nverwerfen?')}</p>
            : done ? <p className="wort lang">{t('Training\ngeschafft')}</p>
            : ready ? <p className="wort">{t('Bereit')}</p>
            : paused ? <p className="wort">{t('Pause')}</p>
            : <p className="watt"><b>{watts ?? '–'}</b><span>W</span></p>}
          <div className="neben">
            {free ? <>
              <div><small>{t('Gefahren')}</small><b>{time}</b></div>
              <div className="mac"><small>{t('Zielwatt')}</small>{riding ? adjust(t('Zielwatt'), String(ride.freeWatts)) : <b>{ride.freeWatts}</b>}</div>
              {!lost && <div className="handy">{pulseTop}</div>}
            </> : <>
              <div><small>{t('Ziel')}</small><b>{target}</b></div>
              <div><small>{t('Noch')}</small><b>{clockText(Math.ceil(current.start + current.step.seconds - ride.elapsed - 1e-6))}</b></div>
              {!lost && <div className="handy">{pulseTop}</div>}
            </>}
          </div>
        </section>

        <section className="linie">
          <div className="pendel"><div className="punkt" style={riding ? { left: `${Math.max(2, Math.min(98, 50 + diff * 1.1))}%` } : undefined} /></div>
          <div className="zeile">
            <div>{riding && !ride.ease && `Z${zone} ${label(ZONE_NAMES[zone])}`}</div>
            <div className="meldung" role="status">{message}</div>
            <div>{riding && !ride.ease && !free && nextText(c)}</div>
          </div>
        </section>

        <section className="fuss">
          {lost ? (
            <div className="hilfe"><p className="sicher"><Icon name="haken" stroke={3} /><span>{t('Bis {time} ist alles gespeichert', { time: saved })}</span></p>
              <ul>{mustPick ? <><li>{t('Tritt kurz in die Pedale, damit der Trainer aufwacht.')}</li><li>{realDevices!.lastName('trainer') ? t('Wähle in der Liste „{name}“.', { name: realDevices!.lastName('trainer')! }) : t('Wähle ihn in der Liste.')}</li></> : <><li>{t('Tritt locker weiter, dein Training wartet.')}</li><li>{t('Dauert es länger? Prüfe das Netzkabel.')}</li></>}<li>{t('Schließe andere Trainer-Apps, etwa Zwift.')}</li></ul></div>
          ) : (
            <div className="werte">
              <div className="mac">{pulse}</div>
              {riding && <div><b>{ride.currentCadence ?? '–'}</b><small>{t('Tritte/min')}</small></div>}
              {free && <div className="mac"><b>{totals.power === null ? '–' : Math.round(totals.power)}</b><small>{t('Ø Watt')}</small></div>}
              <div><b>{km(totals.meters)}</b><small>km</small></div>
              <div><b>{speed === null ? '–' : kmh(speed)}</b><small>km/h</small></div>
              <div><b>{Math.round(totals.kcal)}</b><small>kcal</small></div>
            </div>
          )}
          <div className="steuer">
            {lost ? <>{wide(t('Beenden'), () => c.ask('end'))}{mustPick ? wide(t('Trainer verbinden'), kickrList.pick, true) : <>{chooser && ride.heldFor('lost') > PICK_AFTER_S && wide(t('Neu auswählen'), kickrList.pick)}{wide(t('Jetzt verbinden'), () => c.reconnect(), true)}</>}</>
              : question === 'end' ? <>{wide(t('Verwerfen'), () => c.ask('discard'))}{wide(t('Zurück'), () => c.ask(null))}{wide(t('Speichern'), onSave, true)}</>
              : question === 'discard' ? <>{wide(t('Zurück'), () => c.ask('end'))}{wide(t('Verwerfen'), onDiscard, true)}</>
              : done ? <>{wide(t('Weiterfahren'), () => c.continueFree())}{wide(t('Beenden'), onSave, true)}</>
              : ready ? wide(t('Zurück zum Start'), onDiscard)
              : paused ? <>{wide(t('Beenden'), () => c.ask('end'))}{wide(t('Weiter'), () => c.togglePause(), true)}</>
              : <>{free ? <div className="handy">{adjust(t('Zielwatt'), String(ride.freeWatts), t('Zielwatt'))}</div> : adjust(t('Intensität'), `${Math.round(ride.intensity * 100)} %`, t('Intensität'))}
                <button type="button" className="rund halt" aria-label={t('Pause')} aria-keyshortcuts="Space" title={t('Taste: Leertaste')} onClick={() => c.togglePause()}><Icon name="pause" stroke={3} /></button></>}
          </div>
        </section>

        <section className="profil">
          <div className="pkopf"><div>{!ride.workout ? t('Verlauf') : free ? t('Training geschafft, frei weiter') : t('{time} gefahren, noch {left}', { time, left: clockText(Math.ceil(ride.planned! - ride.elapsed - 1e-6)) })}</div>
            <div className="legende">
              <span><svg viewBox="0 0 26 4"><path d="M0 2h26" stroke="var(--text)" strokeWidth="2.5" /></svg>{t('Watt')}</span>
              <span><svg viewBox="0 0 26 4"><path d="M0 2h26" stroke="var(--neben)" strokeWidth="2.5" strokeDasharray="6 4" /></svg>{t('Puls')}</span>
            </div></div>
          <div className="bild"><RideChart steps={ride.steps} points={ride.points} ftp={ride.ftp} maxWatts={ride.maxWatts} now={ride.elapsed} width={chartSeconds(ride)} /></div>
        </section>
      </main>
      <div className="gesagt" role="status">{spoken && <p>{spoken}</p>}</div>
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
  if (kind === 'warmup') return t('Einfahren');
  if (kind === 'cooldown') return t('Ausfahren');
  if (kind === 'recovery') return t('Erholung');
  return intervals > 1 ? t('Intervall {n} von {all}', { n: interval, all: intervals }) : t('Hauptteil');
}

function nextText({ ride }: RideController) {
  const next = ride.steps[ride.current.index + 1];
  if (!next) return t('Danach geschafft');
  const from = ride.wattsFor(next.from), to = ride.wattsFor(next.to);
  return t('Danach {time} mit {watts} W', { time: clockText(next.seconds), watts: from === to ? from : t('{from} bis {to}', { from, to }) });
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
