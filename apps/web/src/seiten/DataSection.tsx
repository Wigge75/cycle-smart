import { useRef, useState } from 'react';
import { useApp } from '../app/context.ts';
import { saveFile, store } from '../app/platform.ts';
import { exportAll, exportName, type ImportResult } from '../speicher/transfer.ts';
import { Fault } from './ProfilePage.tsx';

export type ImportData = (file: File) => Promise<ImportResult>;
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const counted = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const rides = (n: number) => counted(n, 'Fahrt', 'Fahrten'), workouts = (n: number) => counted(n, 'Training', 'Trainings');
function importText({ profiles, rides: r, workouts: w, known, failed }: ImportResult) {
  const added = [profiles && counted(profiles, 'Profil', 'Profile'), w && workouts(w), r && rides(r)].filter(Boolean).join(', ');
  return [added ? `Dazugekommen: ${added}.` : 'Nichts Neues in der Datei.', known > 0 && 'Was schon da war, ist unverändert.', failed > 0 && `${counted(failed, 'Eintrag war', 'Einträge waren')} nicht lesbar.`].filter(Boolean).join(' ');
}

/** Knopf mit Dateiauswahl. Steht auch beim ersten Start, vor dem Anlegen eines Profils. */
export function ImportButton({ onImport, quiet }: { onImport: ImportData; quiet?: boolean }) {
  const input = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false), [note, setNote] = useState<{ text: string; failed?: boolean } | null>(null);
  const load = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true); setNote(null);
    try { setNote({ text: importText(await onImport(file)) }); } catch (e) { setNote({ text: errorText(e), failed: true }); } finally { setBusy(false); }
  };
  return <>
    <input ref={input} type="file" hidden aria-label="Exportdatei" onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ''; }} />
    <button className={quiet ? 'leise' : 'knopf'} type="button" disabled={busy} onClick={() => input.current!.click()}>{busy ? 'Lädt …' : 'Daten importieren'}</button>
    <div role="status" style={{ flexBasis: '100%' }}>{note && (note.failed ? <Fault>{note.text}</Fault> : <p>{note.text}</p>)}</div>
  </>;
}

/** Sicherung und Umzug auf einen anderen Rechner, alles in einer Datei. */
export function DataSection() {
  const { importData } = useApp(), [busy, setBusy] = useState(false), [note, setNote] = useState<{ text: string; failed?: boolean } | null>(null);
  const run = async () => {
    setBusy(true); setNote(null);
    try {
      const all = await exportAll(store);
      if (await saveFile(exportName(), all.bytes)) setNote({ text: `Exportiert: ${rides(all.rides)} und ${workouts(all.workouts)}.${all.skipped ? ` ${rides(all.skipped)} nicht lesbar oder noch offen und deshalb nicht enthalten.` : ''}` });
    } catch (e) { setNote({ text: `Der Export hat nicht geklappt: ${errorText(e)}`, failed: true }); } finally { setBusy(false); }
  };
  return (
    <section className="abschnitt" aria-labelledby="datentitel"><h2 id="datentitel">Daten</h2>
      <p className="soft">Der Export enthält alle Profile, eigenen Trainings und Fahrten in einer Datei, als Sicherung oder für einen anderen Rechner. Der Schlüssel für intervals.icu ist nicht dabei. Der Import ergänzt nur, was fehlt.</p>
      <div className="reihe"><button className="knopf" type="button" disabled={busy} onClick={() => void run()}>{busy ? 'Packt …' : 'Daten exportieren'}</button><ImportButton onImport={importData} quiet /></div>
      <div role="status">{note && (note.failed ? <Fault>{note.text}</Fault> : <p>{note.text}</p>)}</div>
    </section>
  );
}
