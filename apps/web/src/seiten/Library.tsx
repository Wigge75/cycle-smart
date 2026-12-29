import { useEffect, useMemo, useRef, useState } from 'react';
import { groupSteps, hardness, workoutPeak, workoutSeconds, type Step, type Workout } from '@cycling/core';
import { importFiles, isOwn, load, sortedTags, tagsOf, useLibrary } from '../app/library.ts';
import { typeOptions } from '../app/types.ts';
import { ownWorkouts } from '../app/platform.ts';
import type { ImportResult } from '../speicher/workouts.ts';
import { navigate, useApp, useNarrow, usePath } from '../app/context.ts';
import { devices, useConnection } from '../app/devices.ts';
import { durationText, minutes } from '../app/format.ts';
import { Hint } from '../bausteine/Hint.tsx';
import { Icon } from '../bausteine/Icon.tsx';
import { Page } from '../bausteine/Page.tsx';
import { PlanChart } from '../bausteine/WorkoutChart.tsx';

const DURATIONS: Record<string, [string, (s: number) => boolean]> = {
  kurz: ['Bis 45 min', (s) => s <= 2700], mittel: ['45 bis 60 min', (s) => s > 2700 && s <= 3600],
  lang: ['60 bis 90 min', (s) => s > 3600 && s <= 5400], sehrlang: ['Über 90 min', (s) => s > 5400],
};
/** So viele Zeilen kommen auf einmal in die Liste, der Rest beim Scrollen. Hunderte kleine Diagramme auf einmal bremsen ein altes iPad. */
const ROWS = 60, AHEAD_PX = 1000;
const EMPTY = { search: '', duration: '', hardness: '', type: '' };

export function Library() {
  const { profile, startRide } = useApp();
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
    } catch (e) { setImportError(e instanceof Error ? e.message : String(e)); } finally { setLoading(false); }
  };
  const sorted = useMemo(() => new Map(library.map((w) => [w, sortedTags(w)])), [library]), kinds = useMemo(() => typeOptions([...sorted.values()]), [sorted]);
  const search = useRef<HTMLInputElement>(null), heading = useRef<HTMLHeadingElement>(null), scroll = useRef(0);

  const hits = useMemo(() => {
    const words = filter.search.toLowerCase().replaceAll(/(\d)\s*x\s*(\d)/g, '$1 × $2').split(/\s+/).filter(Boolean);
    return library.filter((w) => { const { types, collections } = sorted.get(w)!; return (!filter.duration || DURATIONS[filter.duration]![1](workoutSeconds(w))) && (!filter.hardness || hardness(load(w)) === filter.hardness)
      && (!filter.type || types.includes(filter.type) || collections.includes(filter.type)) && words.every((x) => `${w.name} ${types.join(' ')} ${tagsOf(w).join(' ')}`.toLowerCase().includes(x)); });
  }, [filter, library, sorted]);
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
  const change = (f: Partial<typeof EMPTY>) => { setFilter({ ...filter, ...f }); if (chosen) navigate('bibliothek', true); };
  const clear = () => { change(EMPTY); search.current?.focus(); };
  // Am Handy öffnet die Vorschau als eigene Ansicht, zurück geht es an dieselbe Stelle der Liste
  const open = (w: Workout) => { scroll.current = scrollY; navigate(`bibliothek/${w.id}`, !narrow); };
  useEffect(() => { if (detail) { scrollTo(0, 0); heading.current?.focus({ preventScroll: true }); } else if (narrow) scrollTo(0, scroll.current); }, [detail, narrow]);

  const group = (label: string, entries: [string, number][]) => entries.length > 0 && <optgroup label={label}>{entries.map(([t, n]) => <option key={t} value={t}>{t} ({n})</option>)}</optgroup>;
  const select = (key: 'duration' | 'hardness', label: string, options: [string, string][]) => (
    <select aria-label={label} value={filter[key]} onChange={(e) => change({ [key]: e.target.value })}>
      <option value="">{label}</option>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
    </select>
  );
  const peak = shown ? Math.round(workoutPeak(shown) * profile.ftp) : 0;

  return (
    <Page id="bibliothek" title="Bibliothek" className={detail ? 'detail' : ''}>
      <h1 className="nur-vorlesen">Bibliothek</h1>
      <div className="filter" role="search">
        <label className="suche"><Icon name="suche" /><span className="nur-vorlesen">Trainings suchen</span>
          <input ref={search} type="search" placeholder="Suchen, etwa 4 × 8" autoComplete="off" value={filter.search} onChange={(e) => change({ search: e.target.value })} /></label>
        {select('duration', 'Dauer', Object.entries(DURATIONS).map(([k, v]) => [k, v[0]]))}
        {select('hardness', 'Intensität', [['leicht', 'Leicht, bis 45 SP'], ['mittel', 'Mittel, 46 bis 70 SP'], ['hart', 'Hart, über 70 SP']])}
        <select aria-label="Typ" value={filter.type} onChange={(e) => change({ type: e.target.value })}><option value="">Typ</option>{group('Typ', kinds.types)}{group('Sammlung', kinds.collections)}</select>
      </div>
      <div className="spalten">
        <div>
          <div className="zeile"><p role="status">{hits.length === 1 ? '1 Training' : `${hits.length} Trainings`}</p>
            {Object.values(filter).some(Boolean) && <button className="leise" type="button" onClick={clear}>Filter löschen</button>}
            <button className="leise" type="button" disabled={loading} onClick={() => picker.current?.click()}>{loading ? 'Lädt …' : 'MRC-Dateien laden'}</button>
            <button className="leise nur-mac" type="button" disabled={loading} onClick={() => folder.current?.click()}>Ordner laden</button>
            <input ref={(el) => { folder.current = el; el?.setAttribute('webkitdirectory', ''); }} type="file" multiple hidden aria-label="Ordner mit MRC-Dateien" onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ''; void importChosen(files); }} />
            <input ref={picker} type="file" multiple accept=".mrc" hidden aria-label="MRC-Dateien" onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ''; void importChosen(files); }} /></div>
          {importError && <p role="alert">Laden fehlgeschlagen: {importError}</p>}
          {result && <ImportNote result={result} onClose={() => setResult(null)} />}
          <div className="liste">
            {hits.length ? <ul>{hits.slice(0, rows).map((w, i) => (
              <li key={w.id} ref={i === rows - 1 ? more : undefined}><button type="button" className="t" aria-current={!narrow && w === shown ? true : undefined} onClick={() => open(w)}>
                <span className="n"><b>{w.name}</b><small>{load(w)} SP, {hardness(load(w))}</small></span><span className="d">{minutes(workoutSeconds(w))} min</span>
                <PlanChart mini steps={w.steps} ftp={profile.ftp} />
              </button></li>
            ))}</ul> : (
              <div className="leer" style={{ padding: 14 }}><h2 className="titel" style={{ fontSize: 34 }}>Nichts gefunden</h2>
                <p>{filter.search ? `Kein Training passt zu „${filter.search}“${filter.duration || filter.hardness || filter.type ? ' und deinen Filtern' : ''}.` : 'Kein Training passt zu diesen Filtern.'}</p>
                <button className="knopf" type="button" onClick={clear}>Alle {library.length} Trainings zeigen</button></div>
            )}
          </div>
        </div>
        <section className="vorschau" aria-label="Vorschau">{shown && <>
          <button className="zurueck leise" type="button" onClick={() => history.back()}><Icon name="zurueck" />Alle Trainings</button>
          <div><p className="soft">{(({ types, collections }) => [...types, ...collections].join(', ') || 'Eigenes Training')(sorted.get(shown)!)}</p><h2 ref={heading} tabIndex={-1} style={{ outline: 'none' }}>{shown.name}</h2></div>
          <div className="zahlen"><div className="gross"><b>{minutes(workoutSeconds(shown))}</b><span>min</span></div>
            <div className="werte"><div className="wert"><b>{peak}</b><span>Watt höchstens</span></div><div className="wert"><b>{load(shown)}</b><span>SP, {hardness(load(shown))}</span></div></div></div>
          <PlanChart steps={shown.steps} ftp={profile.ftp} height={120} />
          {peak > profile.maxWatts && <Hint title={`Wird auf ${profile.maxWatts} Watt begrenzt`}>Das Training fordert bis {peak} Watt. Deine Grenze steht im Profil.</Hint>}
          <ul className="ablauf">{groupSteps(shown.steps).map((b, i) => <li key={i}><b>{b.repeat > 1 && `${b.repeat} ×`}</b><span>{b.steps.map((s) => stepText(s, profile.ftp)).join(', dann ')}</span></li>)}</ul>
          <div className="reihe">{ready ? <button className="knopf haupt" type="button" onClick={() => startRide(shown)}>Training starten</button>
            : <a className="knopf haupt" href="#/geraete">KICKR verbinden</a>}
            {isOwn(shown) && editing !== shown.id && <button className="leise" type="button" onClick={() => setEditing(shown.id)}>Titel und Schlagworte</button>}</div>
          {isOwn(shown) && editing === shown.id && <EditWorkout key={shown.id} workout={shown} onClose={() => setEditing(null)} />}
        </>}</section>
      </div>
    </Page>
  );
}

function ImportNote({ result: { added, known, failed, renamed }, onClose }: { result: ImportResult; onClose: () => void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const parts = [known && `${known} schon vorhanden`, failed.length && `${failed.length} nicht lesbar`].filter(Boolean).join(', ');
  const rename = async () => {
    setBusy(true); setError('');
    try { await ownWorkouts.applyNames(renamed); onClose(); } catch (e) { setError(`Fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}`); setBusy(false); }
  };
  return (
    <Hint title={added.length === 1 ? '1 Training geladen' : `${added.length} Trainings geladen`} action={<div className="reihe">
      {renamed.length > 0 && <button className="knopf" type="button" disabled={busy} onClick={() => void rename()}>{busy ? 'Ersetzt …' : 'Titel ersetzen'}</button>}
      <button className="knopf" type="button" onClick={onClose}>{renamed.length ? 'Alte behalten' : 'OK'}</button></div>}>
      {parts && <>{parts}. </>}{failed.slice(0, 3).map((f) => `${f.name}: ${f.why}`).join('. ')}{failed.length > 3 && ' …'}
      {renamed.length > 0 && <>{renamed.length === 1 ? '1 vorhandenes Training hat' : `${renamed.length} vorhandene Trainings haben`} in den neuen Dateien einen anderen Titel. </>}{error}
    </Hint>
  );
}

function EditWorkout({ workout, onClose }: { workout: Workout; onClose: () => void }) {
  const [title, setTitle] = useState(workout.name), [tags, setTags] = useState(tagsOf(workout).join(', ')), [error, setError] = useState('');
  return (
    <form className="aendern" onSubmit={(e) => { e.preventDefault(); ownWorkouts.edit(workout.id, title, tags.split(',')).then(onClose, (x: unknown) => setError(x instanceof Error ? x.message : String(x))); }}>
      <div className="feld"><label htmlFor="titel">Titel</label><div className="eingabe"><input id="titel" type="text" autoComplete="off" autoFocus maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} /></div></div>
      <div className="feld"><label htmlFor="schlagworte">Schlagworte, mit Komma getrennt</label><div className="eingabe"><input id="schlagworte" type="text" autoComplete="off" value={tags} onChange={(e) => setTags(e.target.value)} /></div></div>
      {error && <p role="alert">Nicht gespeichert: {error}</p>}
      <div className="reihe"><button className="knopf" type="submit">Speichern</button><button className="leise" type="button" onClick={onClose}>Abbrechen</button></div>
    </form>
  );
}

const stepText = (s: Step, ftp: number) => {
  const a = Math.round(s.from * ftp), b = Math.round(s.to * ftp);
  return `${durationText(s.seconds)} ${a === b ? `mit ${a}` : `von ${a} auf ${b}`}\u00a0W`;
};
