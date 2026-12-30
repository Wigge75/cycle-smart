import { errorText, t } from '../app/i18n.ts';
import { useRef, useState } from 'react';
import { useApp } from '../app/context.ts';
import { onAppleTouch, onlyInBrowser, saveFile, store, thisDevice } from '../app/platform.ts';
import { NeedsTap } from '../app/share.ts';
import { exportAll, exportName, type ExportResult, type ImportResult } from '../speicher/transfer.ts';
import { Fault } from './ProfilePage.tsx';

export const SHARE_HINT = t('Wähl im Menü „In Dateien sichern“, dann bleibt die Datei auf diesem Gerät.');
/** `null`, wenn die Daten auch woanders sicher liegen. */
export const KEEP_HINT = onlyInBrowser ? t('Deine Daten liegen nur im Browser auf diesem {device}. Er kann sie löschen, etwa wenn der Speicher knapp wird. Exportiere sie deshalb ab und zu.', { device: thisDevice }) : null;
export type ImportData = (file: File) => Promise<ImportResult>;
const rides = (n: number) => t(n === 1 ? '1 Fahrt' : '{n} Fahrten', { n }), workouts = (n: number) => t(n === 1 ? '1 Training' : '{n} Trainings', { n });
function importText({ profiles, rides: r, workouts: w, known, failed }: ImportResult) {
  const added = [profiles && t(profiles === 1 ? '1 Profil' : '{n} Profile', { n: profiles }), w && workouts(w), r && rides(r)].filter(Boolean).join(', ');
  return [added ? t('Dazugekommen: {list}.', { list: added }) : t('Nichts Neues in der Datei.'), known > 0 && t('Was schon da war, ist unverändert.'), failed > 0 && t(failed === 1 ? '1 Eintrag war nicht lesbar.' : '{n} Einträge waren nicht lesbar.', { n: failed })].filter(Boolean).join(' ');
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
    <input ref={input} type="file" hidden aria-label={t('Exportdatei')} onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ''; }} />
    <button className={quiet ? 'leise' : 'knopf'} type="button" disabled={busy} onClick={() => input.current!.click()}>{busy ? t('Lädt …') : t('Daten importieren')}</button>
    <div role="status" style={{ flexBasis: '100%' }}>{note && (note.failed ? <Fault>{note.text}</Fault> : <p>{note.text}</p>)}</div>
  </>;
}

/** Sicherung und Umzug auf einen anderen Rechner, alles in einer Datei. */
export function DataSection() {
  const { importData } = useApp(), [busy, setBusy] = useState(false), [note, setNote] = useState<{ text: string; failed?: boolean } | null>(null);
  /** Fertig gepackt, wartet auf einen zweiten Tipp. */
  const [ready, setReady] = useState<ExportResult | null>(null);
  const run = async () => {
    setBusy(true); setNote(null);
    let all = ready;
    try {
      all ??= await exportAll(store);
      const way = await saveFile(exportName(), all.bytes);
      setReady(null);
      if (way) setNote({ text: `${t('Exportiert: {rides} und {workouts}.', { rides: rides(all.rides), workouts: workouts(all.workouts) })}${all.skipped ? ` ${t('{rides} nicht lesbar oder noch offen und deshalb nicht enthalten.', { rides: rides(all.skipped) })}` : ''}` });
    } catch (e) { if (e instanceof NeedsTap) { setReady(all); setNote({ text: t('Die Datei ist fertig. Tippe noch einmal, um sie zu sichern.') }); } else setNote({ text: t('Der Export hat nicht geklappt: {why}', { why: errorText(e) }), failed: true }); } finally { setBusy(false); }
  };
  return (
    <section className="abschnitt" aria-labelledby="datentitel"><h2 id="datentitel">{t('Daten')}</h2>
      {KEEP_HINT && <p>{KEEP_HINT}</p>}
      <p className="soft">{t('Der Export enthält alle Profile, eigenen Trainings und Fahrten in einer Datei, als Sicherung oder für einen anderen Rechner. Der Schlüssel für intervals.icu ist nicht dabei. Der Import ergänzt nur, was fehlt.')}</p>
      {onAppleTouch && <p className="soft">{SHARE_HINT}</p>}
      <div className="reihe"><button className="knopf" type="button" disabled={busy} onClick={() => void run()}>{busy ? t('Packt …') : ready ? t('Datei sichern') : t('Daten exportieren')}</button><ImportButton onImport={importData} quiet /></div>
      <div role="status">{note && (note.failed ? <Fault>{note.text}</Fault> : <p>{note.text}</p>)}</div>
    </section>
  );
}
