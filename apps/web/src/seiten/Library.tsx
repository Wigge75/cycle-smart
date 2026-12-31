import { errorText, label, t, tr } from '../app/i18n.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { groupSteps, hardness, workoutPeak, workoutSeconds, type Step, type Workout } from '@cycling/core';
import { importFiles, isOwn, load, sortedTags, tagsOf, useLibrary } from '../app/library.ts';
import { toggleFavorite } from '../app/profiles.ts';
import { typeOptions } from '../app/types.ts';
import { ownWorkouts } from '../app/platform.ts';
import { seiten } from '../app/zusatzSeiten.tsx';
import type { ImportResult } from '../speicher/workouts.ts';
import { navigate, useApp, useNarrow, usePath } from '../app/context.ts';
import { devices, useConnection } from '../app/devices.ts';
import { durationText, minutes } from '../app/format.ts';
import { Hint } from '../bausteine/Hint.tsx';
import { Icon } from '../bausteine/Icon.tsx';
import { Page } from '../bausteine/Page.tsx';
import { PlanChart } from '../bausteine/WorkoutChart.tsx';

const DURATIONS: Record<string, [string, (s: number) => boolean]> = {
  kurz: [t('Bis 45 min'), (s) => s <= 2700], mittel: [t('45 bis 60 min'), (s) => s > 2700 && s <= 3600],
  lang: [t('60 bis 90 min'), (s) => s > 3600 && s <= 5400], sehrlang: [t('Über 90 min'), (s) => s > 5400],
};
/** So viele Zeilen kommen auf einmal in die Liste, der Rest beim Scrollen. Hunderte kleine Diagramme auf einmal bremsen ein altes iPad. */
const ROWS = 60, AHEAD_PX = 1000;
const EMPTY = { search: '', duration: '', hardness: '', type: '', favorites: false };

export function Library() {
  const { profile, updateProfile, startRide } = useApp();
  const library = useLibrary(profile.id), path = usePath().split('/')[1];
  const narrow = useNarrow(), chosen = library.find((w) => w.id === path);
  const ready = useConnection(devices.trainer) === 'connected';
  const [filter, setFilter] = useState(EMPTY), [rows, setRows] = useState(ROWS), more = useRef<HTMLLIElement>(null);
  const [result, setResult] = useState<ImportResult | null>(null), [loading, setLoading] = useState(false), picker = useRef<HTMLInputElement>(null), folder = useRef<HTMLInputElement>(null);
  const [importError, setImportError] = useState('');
  const importChosen = async (files: File[]) => {
    if (!files.length) return;
    setLoading(true); setImportError('');
    try {
      const done = await importFiles(files, profile.id);
      setResult(done);
      if (done.added[0]) { setFilter(EMPTY); if (!narrow) navigate(`bibliothek/${done.added[0]}`, true); }
    } catch (e) { setImportError(errorText(e)); } finally { setLoading(false); }
  };
  const sorted = useMemo(() => new Map(library.map((w) => [w, sortedTags(w)])), [library]), kinds = useMemo(() => typeOptions([...sorted.values()]), [sorted]);
  const search = useRef<HTMLInputElement>(null), heading = useRef<HTMLHeadingElement>(null), scroll = useRef(0);

  const favorites = useMemo(() => new Set(profile.favorites), [profile.favorites]);
  const star = (w: Workout) => <button className="stern" type="button" aria-pressed={favorites.has(w.id)} aria-label={t('{name} als Favorit', { name: w.name })} onClick={() => updateProfile({ favorites: toggleFavorite(profile.favorites, w.id) })}><Icon name="stern" filled={favorites.has(w.id)} /></button>;
  const hits = useMemo(() => {
    const words = filter.search.toLowerCase().replaceAll(/(\d)\s*x\s*(\d)/g, '$1 × $2').split(/\s+/).filter(Boolean);
    return library.filter((w) => { const { types, collections } = sorted.get(w)!; return (!filter.favorites || favorites.has(w.id)) && (!filter.duration || DURATIONS[filter.duration]![1](workoutSeconds(w))) && (!filter.hardness || hardness(load(w)) === filter.hardness)
      && (!filter.type || types.includes(filter.type) || collections.includes(filter.type)) && words.every((x) => `${w.name} ${types.join(' ')} ${types.map((x) => label(x)).join(' ')} ${tagsOf(w).join(' ')}`.toLowerCase().includes(x)); });
  }, [filter, library, sorted, favorites]);
  useEffect(() => { setRows(ROWS); }, [filter]);
  // Schon vor dem Ende nachladen. Gerechnet statt beobachtet, damit auch ein schneller Wisch bis ganz unten zählt
  useEffect(() => {
    const check = () => { if (more.current && more.current.getBoundingClientRect().top < innerHeight + AHEAD_PX) setRows((n) => n + ROWS); };
    check();
    addEventListener('scroll', check, { capture: true, passive: true });
    return () => removeEventListener('scroll', check, { capture: true });
  }, [rows, hits]);
  const shown = chosen ?? hits[0], detail = narrow && !!chosen;

  const [editing, setEditing] = useState<string | null>(null);
  /** Trainings, nach deren Löschen gerade gefragt wird. */
  const [removing, setRemoving] = useState<{ workouts: Workout[]; all: boolean } | null>(null);
  // Nur mit Filter: So lässt sich ein versehentlich geladener Ordner entfernen, ohne dass immer ein Knopf für alle dasteht. Favoriten allein zählen nicht, die will niemand auf einmal löschen
  const own = useMemo(() => (Object.values({ ...filter, favorites: false }).some(Boolean) ? hits.filter(isOwn) : []), [filter, hits]);
  useEffect(() => { setRemoving(null); }, [filter, shown?.id]);
  const removed = () => { setRemoving(null); setResult(null); if (chosen) navigate('bibliothek', true); };
  const question = (all: boolean) => removing?.all === all && <RemoveWorkouts workouts={removing.workouts} profileId={profile.id} onDone={removed} onCancel={() => setRemoving(null)} />;
  const change = (f: Partial<typeof EMPTY>) => { setFilter({ ...filter, ...f }); if (chosen) navigate('bibliothek', true); };
  const clear = () => { change(EMPTY); search.current?.focus(); };
  // Am Handy öffnet die Vorschau als eigene Ansicht, zurück geht es an dieselbe Stelle der Liste
  const open = (w: Workout) => { scroll.current = scrollY; navigate(`bibliothek/${w.id}`, !narrow); };
  useEffect(() => { if (detail) { scrollTo(0, 0); heading.current?.focus({ preventScroll: true }); } else if (narrow) scrollTo(0, scroll.current); }, [detail, narrow]);

  const group = (title: string, entries: [string, number][], name = (x: string) => x) => entries.length > 0 && <optgroup label={title}>{entries.map(([x, n]) => <option key={x} value={x}>{name(x)} ({n})</option>)}</optgroup>;
  const select = (key: 'duration' | 'hardness', title: string, options: [string, string][]) => (
    <select aria-label={title} value={filter[key]} onChange={(e) => change({ [key]: e.target.value })}>
      <option value="">{title}</option>{options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
    </select>
  );
  const noFavorites = filter.favorites && !library.some((w) => favorites.has(w.id));
  const peak = shown ? Math.round(workoutPeak(shown) * profile.ftp) : 0;

  return (
    <Page id="bibliothek" title={t('Bibliothek')} className={detail ? 'detail' : ''}>
      <h1 className="nur-vorlesen">{t('Bibliothek')}</h1>
      <div className="filter" role="search">
        <label className="suche"><Icon name="suche" /><span className="nur-vorlesen">{t('Trainings suchen')}</span>
          <input ref={search} type="search" placeholder={t('Suchen, etwa 4 × 8')} autoComplete="off" value={filter.search} onChange={(e) => change({ search: e.target.value })} /></label>
        {select('duration', t('Dauer'), Object.entries(DURATIONS).map(([k, v]) => [k, v[0]]))}
        {select('hardness', t('Intensität'), [['leicht', t('Leicht, bis 45 SP')], ['mittel', t('Mittel, 46 bis 70 SP')], ['hart', t('Hart, über 70 SP')]])}
        <select aria-label={t('Typ')} value={filter.type} onChange={(e) => change({ type: e.target.value })}><option value="">{t('Typ')}</option>{group(t('Typ'), kinds.types, (x) => label(x))}{group(t('Sammlung'), kinds.collections)}</select>
        <button type="button" aria-pressed={filter.favorites} onClick={() => change({ favorites: !filter.favorites })}><Icon name="stern" size={20} filled={filter.favorites} />{t('Favoriten')}</button>
      </div>
      <div className="spalten">
        <div>
          <div className="zeile"><p role="status">{t(hits.length === 1 ? '1 Training' : '{n} Trainings', { n: hits.length })}</p>
            {Object.values(filter).some(Boolean) && <button className="leise" type="button" onClick={clear}>{t('Filter löschen')}</button>}
            {own.length > 1 && !removing && <button className="leise" type="button" onClick={() => setRemoving({ workouts: own, all: true })}>{t('{n} eigene löschen', { n: own.length })}</button>}
            <button className="leise" type="button" disabled={loading} onClick={() => picker.current?.click()}>{loading ? t('Lädt …') : t('MRC-Dateien laden')}</button>
            <button className="leise nur-mac" type="button" disabled={loading} onClick={() => folder.current?.click()}>{t('Ordner laden')}</button>
            <input ref={(el) => { folder.current = el; el?.setAttribute('webkitdirectory', ''); }} type="file" multiple hidden aria-label={t('Ordner mit MRC-Dateien')} onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ''; void importChosen(files); }} />
            <input ref={picker} type="file" multiple accept=".mrc" hidden aria-label={t('MRC-Dateien')} onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ''; void importChosen(files); }} /></div>
          {question(true)}
          {importError && <p role="alert">{t('Laden fehlgeschlagen: {why}', { why: importError })}</p>}
          {result && <ImportNote result={result} onClose={() => setResult(null)} />}
          <div className="liste">
            {hits.length ? <ul>{hits.slice(0, rows).map((w, i) => (
              <li key={w.id} ref={i === rows - 1 ? more : undefined}><button type="button" className="t" aria-current={!narrow && w === shown ? true : undefined} onClick={() => open(w)}>
                <span className="n"><b>{w.name}</b><small>{load(w)} SP, {t(hardness(load(w)))}</small></span><span className="d">{minutes(workoutSeconds(w))} min</span>
                <PlanChart mini steps={w.steps} ftp={profile.ftp} />
              </button>{star(w)}</li>
            ))}</ul> : (
              <div className="leer" style={{ padding: 14 }}><h2 className="titel" style={{ fontSize: 34 }}>{noFavorites ? t('Noch keine Favoriten') : t('Nichts gefunden')}</h2>
                <p>{noFavorites ? t('Tippe bei einem Training auf den Stern, dann findest du es hier wieder.') : filter.search ? t(filter.duration || filter.hardness || filter.type || filter.favorites ? 'Kein Training passt zu „{search}“ und deinen Filtern.' : 'Kein Training passt zu „{search}“.', { search: filter.search }) : t('Kein Training passt zu diesen Filtern.')}</p>
                <button className="knopf" type="button" onClick={clear}>{t('Alle {n} Trainings zeigen', { n: library.length })}</button></div>
            )}
          </div>
        </div>
        <section className="vorschau" aria-label={t('Vorschau')}>{shown && <>
          <button className="zurueck leise" type="button" onClick={() => history.back()}><Icon name="zurueck" />{t('Alle Trainings')}</button>
          <div className="name"><div><p className="soft">{(({ types, collections }) => [...types.map((x) => label(x)), ...collections].join(', ') || t('Eigenes Training'))(sorted.get(shown)!)}</p><h2 ref={heading} tabIndex={-1} style={{ outline: 'none' }}>{shown.name}</h2></div>{star(shown)}</div>
          <div className="zahlen"><div className="gross"><b>{minutes(workoutSeconds(shown))}</b><span>min</span></div>
            <div className="werte"><div className="wert"><b>{peak}</b><span>{t('Watt höchstens')}</span></div><div className="wert"><b>{load(shown)}</b><span>SP, {t(hardness(load(shown)))}</span></div></div></div>
          <PlanChart steps={shown.steps} ftp={profile.ftp} height={120} />
          {peak > profile.maxWatts && <Hint title={t('Wird auf {watts} Watt begrenzt', { watts: profile.maxWatts })}>{t('Das Training fordert bis {watts} Watt. Deine Grenze steht im Profil.', { watts: peak })}</Hint>}
          <ul className="ablauf">{groupSteps(shown.steps).map((b, i) => <li key={i}><b>{b.repeat > 1 && `${b.repeat} ×`}</b><span>{b.steps.map((s) => stepText(s, profile.ftp)).join(t(', dann '))}</span></li>)}</ul>
          <div className="reihe">{ready ? <button className="knopf haupt" type="button" onClick={() => startRide(shown)}>{t('Training starten')}</button>
            : <a className="knopf haupt" href="#/geraete">{t('Trainer verbinden')}</a>}
            {isOwn(shown) && editing !== shown.id && <button className="leise" type="button" onClick={() => { setRemoving(null); setEditing(shown.id); }}>{t('Titel und Schlagworte')}</button>}
            {isOwn(shown) && editing !== shown.id && !removing && <button className="leise" type="button" onClick={() => setRemoving({ workouts: [shown], all: false })}>{t('Training löschen')}</button>}</div>
          {question(false)}
          {isOwn(shown) && editing === shown.id && <EditWorkout key={shown.id} workout={shown} onClose={() => setEditing(null)} />}
        </>}</section>
      </div>
    </Page>
  );
}

function ImportNote({ result: { added, known, failed, renamed }, onClose }: { result: ImportResult; onClose: () => void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const parts = [known && t('{n} schon vorhanden', { n: known }), failed.length && t('{n} nicht lesbar', { n: failed.length })].filter(Boolean).join(', ');
  const rename = async () => {
    setBusy(true); setError('');
    try { await ownWorkouts.applyNames(renamed); onClose(); } catch (e) { setError(t('Fehlgeschlagen: {why}', { why: errorText(e) })); setBusy(false); }
  };
  return (
    <Hint title={t(added.length === 1 ? '1 Training geladen' : '{n} Trainings geladen', { n: added.length })} action={<div className="reihe">
      {renamed.length > 0 && <button className="knopf" type="button" disabled={busy} onClick={() => void rename()}>{busy ? t('Ersetzt …') : t('Titel ersetzen')}</button>}
      <button className="knopf" type="button" onClick={onClose}>{renamed.length ? t('Alte behalten') : t('OK')}</button></div>}>
      {parts && <>{parts}. </>}{failed.slice(0, 3).map((f) => `${f.name}: ${tr(f.why)}`).join('. ')}{failed.length > 3 && ' …'}
      {renamed.length > 0 && <>{t(renamed.length === 1 ? '1 vorhandenes Training hat in den neuen Dateien einen anderen Titel.' : '{n} vorhandene Trainings haben in den neuen Dateien einen anderen Titel.', { n: renamed.length })} </>}{error}
    </Hint>
  );
}

function RemoveWorkouts({ workouts, profileId, onDone, onCancel }: { workouts: Workout[]; profileId: string; onDone: () => void; onCancel: () => void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const run = async () => {
    setBusy(true); setError('');
    try { await ownWorkouts.remove(workouts.map((w) => w.id), profileId); onDone(); } catch (e) { setError(t('Fehlgeschlagen: {why}', { why: errorText(e) })); setBusy(false); }
  };
  return (
    <Hint title={workouts.length === 1 ? t('„{name}“ löschen?', { name: workouts[0]!.name }) : t('{n} eigene Trainings löschen?', { n: workouts.length })} action={<div className="reihe">
      <button className="knopf" type="button" disabled={busy} onClick={() => void run()}>{busy ? t('Löscht …') : t('Ja, löschen')}</button>
      <button className="leise" type="button" disabled={busy} onClick={onCancel}>{t('Abbrechen')}</button></div>}>
      {t('Deine Fahrten bleiben erhalten.')} {seiten.removeWorkoutsNote} {error}
    </Hint>
  );
}

function EditWorkout({ workout, onClose }: { workout: Workout; onClose: () => void }) {
  const [title, setTitle] = useState(workout.name), [tags, setTags] = useState(tagsOf(workout).join(', ')), [error, setError] = useState('');
  return (
    <form className="aendern" onSubmit={(e) => { e.preventDefault(); ownWorkouts.edit(workout.id, title, tags.split(',')).then(onClose, (x: unknown) => setError(errorText(x))); }}>
      <div className="feld"><label htmlFor="titel">{t('Titel')}</label><div className="eingabe"><input id="titel" type="text" autoComplete="off" autoFocus maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} /></div></div>
      <div className="feld"><label htmlFor="schlagworte">{t('Schlagworte, mit Komma getrennt')}</label><div className="eingabe"><input id="schlagworte" type="text" autoComplete="off" value={tags} onChange={(e) => setTags(e.target.value)} /></div></div>
      {error && <p role="alert">{t('Nicht gespeichert: {why}', { why: error })}</p>}
      <div className="reihe"><button className="knopf" type="submit">{t('Speichern')}</button><button className="leise" type="button" onClick={onClose}>{t('Abbrechen')}</button></div>
    </form>
  );
}

const stepText = (s: Step, ftp: number) => {
  const a = Math.round(s.from * ftp), b = Math.round(s.to * ftp);
  const time = durationText(s.seconds);
  return (a === b ? t('{time} mit {watts} W', { time, watts: a }) : t('{time} von {from} auf {to} W', { time, from: a, to: b })).replace(/ W$/, '\u00a0W');
};
