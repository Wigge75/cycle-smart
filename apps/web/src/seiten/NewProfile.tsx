import { t } from '../app/i18n.ts';
import { useState, type FormEvent } from 'react';
import { newProfile, type Profile } from '../app/profiles.ts';
import { ImportButton, KEEP_HINT, type ImportData } from './DataSection.tsx';
import { Fault, fieldError, FIELDS, parse, type Field } from './ProfilePage.tsx';

/** Erstes Anlegen eines Profils. `connect`: stattdessen ein vorhandenes holen. Alles andere steht danach auf der Seite „Profil“. */
export function NewProfile({ onCreate, onCancel, onImport, connect, note, busy = false }: { onCreate: (p: Profile) => void; onCancel?: () => void; onImport?: ImportData; connect?: { label: string; open: () => void }; note?: string; busy?: boolean }) {
  const [name, setName] = useState(''), [checked, setChecked] = useState(false);
  const [values, setValues] = useState<Record<Field, string>>({ ftp: '', maxHeartRate: '', weight: '', maxWatts: '' });
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    setChecked(true);
    if (!name.trim() || FIELDS.some(([k]) => fieldError(k, values[k]))) { requestAnimationFrame(() => form.querySelector<HTMLElement>('[aria-invalid=true]')?.focus()); return; }
    onCreate(newProfile({ name: name.trim(), ftp: parse(values.ftp), maxHeartRate: parse(values.maxHeartRate), weight: parse(values.weight), maxWatts: parse(values.maxWatts) }));
  };
  return (
    <div className="app"><div className="seite"><main className="seite-profil seite-neu">
      <h1>{t('Wer bist du?')}</h1>
      {note && <p className="soft">{note}</p>}
      <form className="links" noValidate onSubmit={submit}>
        <div className="feld"><label htmlFor="name">{t('Name')}</label><div className="eingabe"><input id="name" type="text" autoComplete="off" autoFocus value={name} aria-invalid={checked && !name.trim()} onChange={(e) => setName(e.target.value)} /></div>
          {checked && !name.trim() && <Fault>{t('Bitte einen Namen eintragen')}</Fault>}</div>
        <div className="vier">{FIELDS.map(([k, label, unit]) => {
          const error = checked ? fieldError(k, values[k]) : '';
          return (
            <div className="feld" key={k}><label htmlFor={k}>{label}</label>
              <div className="eingabe zahl"><input id={k} type="text" inputMode={k === 'weight' ? 'decimal' : 'numeric'} autoComplete="off" value={values[k]} aria-invalid={!!error} onChange={(e) => setValues({ ...values, [k]: e.target.value })} /><span>{unit}</span></div>
              {error && <Fault>{error}</Fault>}</div>
          );
        })}</div>
        <p className="hilfe">{t('Die Wattgrenze schützt dich: Ein höheres Ziel bekommt der Trainer nie. Trainings mit härteren Sprints werden darauf gekürzt.')}</p>
        {KEEP_HINT && <p className="hilfe">{KEEP_HINT}</p>}
        <div className="reihe"><button className="knopf haupt" type="submit" disabled={busy}>{t('Profil anlegen')}</button>{onCancel && <button className="leise" type="button" onClick={onCancel}>{t('Abbrechen')}</button>}{connect && <button className="leise" type="button" onClick={connect.open}>{connect.label}</button>}{onImport && <ImportButton onImport={onImport} quiet />}</div>
      </form>
    </main></div></div>
  );
}
