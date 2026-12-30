import { useState, type FormEvent } from 'react';
import { POWER_ZONE_LIMITS, PULSE_ZONE_LIMITS, ZONE_NAMES, zoneRanges, zoneStarts } from '@cycling/core';
import { useApp } from '../app/context.ts';
import { withComma } from '../app/format.ts';
import { label, languageChoice, t, type LanguageChoice } from '../app/i18n.ts';
import { demo, intervals, switchLanguage } from '../app/platform.ts';
import type { Theme } from '../app/profiles.ts';
import { seiten } from '../app/zusatzSeiten.tsx';
import { Icon } from '../bausteine/Icon.tsx';
import { Page } from '../bausteine/Page.tsx';
import { canListen } from '../app/voice.ts';
import { DataSection } from './DataSection.tsx';
import { IntervalsSection } from './IntervalsSection.tsx';
import { VoiceSection } from './VoiceSection.tsx';

export type Field = 'ftp' | 'maxHeartRate' | 'weight' | 'maxWatts';
export const FIELDS: [Field, string, string][] = [['ftp', t('FTP'), 'W'], ['maxHeartRate', t('Maximalpuls'), 'bpm'], ['weight', t('Gewicht'), 'kg'], ['maxWatts', t('Wattgrenze'), 'W']];
const RANGES: Record<Field, [number, number, string]> = { ftp: [50, 600, 'W'], maxHeartRate: [120, 230, 'bpm'], weight: [30, 200, 'kg'], maxWatts: [100, 2000, 'W'] };
/** Eigennamen der Sprachen bleiben, damit jeder seine findet. */
const LANGUAGES: [LanguageChoice, string][] = [['auto', t('Wie das Gerät')], ['de', 'Deutsch'], ['en', 'English']];
const THEMES: [Theme, string][] = [['hell', t('Hell')], ['dunkel', t('Dunkel')], ['geraet', t('Wie das Gerät')]];

export const parse = (s: string) => (/^\d+([.,]\d+)?$/.test(s.trim()) ? Number(s.trim().replace(',', '.')) : NaN);
const text = (n: number) => withComma(String(n));
export function fieldError(k: Field, value: string) {
  const [a, b, unit] = RANGES[k], v = parse(value);
  if (!(v >= a && v <= b)) return t('Bitte {a} bis {b} {unit}', { a, b, unit });
  return k !== 'weight' && !Number.isInteger(v) ? t('Bitte eine ganze Zahl') : '';
}
export const Fault = ({ children }: { children: string }) => <p className="fehler"><Icon name="achtung" size={20} stroke={2.4} /><span>{children}</span></p>;

function Zones({ starts, unit, names }: { starts: number[]; unit: string; names?: boolean }) {
  return (
    <table className="zonen"><tbody>{zoneRanges(starts).map(([a, b], i) => (
      <tr key={i}><td><i style={{ background: `var(--z${i + 1})` }} /></td><th scope="row">Z{i + 1}</th>{names && <td>{label(ZONE_NAMES[i + 1]!)}</td>}
        <td>{a === null ? t('bis {b} {unit}', { b: b!, unit }) : b === null ? t('ab {a} {unit}', { a, unit }) : t('{a} bis {b} {unit}', { a, b, unit })}</td></tr>
    ))}</tbody></table>
  );
}

export function ProfilePage() {
  const { profile, updateProfile, switchProfile } = useApp();
  const [name, setName] = useState(profile.name);
  const [values, setValues] = useState<Record<Field, string>>({ ftp: text(profile.ftp), maxHeartRate: text(profile.maxHeartRate), weight: text(profile.weight), maxWatts: text(profile.maxWatts) });
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [custom, setCustom] = useState(profile.pulseStarts !== null);
  const [pulse, setPulse] = useState<string[] | null>(profile.pulseStarts?.map(String) ?? null);
  const [checked, setChecked] = useState(false);
  const [upload, setUpload] = useState(profile.upload);
  const [replacing, setReplacing] = useState(false);
  const [note, setNote] = useState('');
  const [unsaved, setUnsaved] = useState(false), dirty = () => { setUnsaved(true); setNote(t('Noch nicht gespeichert')); };

  const ftp = fieldError('ftp', values.ftp) ? null : parse(values.ftp);
  const max = fieldError('maxHeartRate', values.maxHeartRate) ? null : parse(values.maxHeartRate);
  const pulseValues = (pulse ?? ['', '', '', '']).map(parse), limit = max ?? 230;
  const pulseOk = pulseValues.map((v, i) => Number.isInteger(v) && v >= 40 && v < limit && (!i || v > pulseValues[i - 1]!));

  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    setTouched({ ftp: true, maxHeartRate: true, weight: true, maxWatts: true });
    setChecked(true);
    if (FIELDS.some(([k]) => fieldError(k, values[k])) || (custom && !pulseOk.every(Boolean)) || !name.trim()) {
      setNote(name.trim() ? t('Bitte die markierten Werte prüfen') : t('Bitte einen Namen eintragen'));
      requestAnimationFrame(() => form.querySelector<HTMLElement>('[aria-invalid=true]')?.focus());
      return;
    }
    updateProfile({ name: name.trim(), ftp: parse(values.ftp), maxHeartRate: parse(values.maxHeartRate), weight: parse(values.weight), maxWatts: parse(values.maxWatts), pulseStarts: custom ? pulseValues : null, ...(demo && { upload }) });
    setReplacing(false); setUnsaved(false);
    setNote(t('Gespeichert'));
  };

  return (
    <Page id="profil" title={t('Profil')}>
      <h1 className="nur-vorlesen">{t('Profil')}</h1>
      <form className="aufteilung" noValidate onSubmit={save}>
        <div className="links">
          <div className="feld"><label htmlFor="name">{t('Name')}</label><div className="eingabe"><input id="name" type="text" autoComplete="off" value={name} aria-invalid={checked && !name.trim()} onChange={(e) => { setName(e.target.value); dirty(); }} /></div></div>
          <div className="vier">{FIELDS.map(([k, label, unit]) => {
            const error = touched[k] ? fieldError(k, values[k]) : '';
            return (
              <div className="feld" key={k}><label htmlFor={k}>{label}</label>
                <div className="eingabe zahl"><input id={k} type="text" inputMode={k === 'weight' ? 'decimal' : 'numeric'} autoComplete="off" value={values[k]} aria-invalid={!!error} aria-describedby={`${k}-f`}
                  onChange={(e) => { setValues({ ...values, [k]: e.target.value }); dirty(); }} onBlur={() => setTouched((t) => ({ ...t, [k]: true }))} /><span>{unit}</span></div>
                <div id={`${k}-f`}>{error && <Fault>{error}</Fault>}</div></div>
            );
          })}</div>
          {/* Nur zum Ausprobieren. Mit echten Daten steht hier IntervalsSection */}
          {demo && <section className="block"><h2>intervals.icu</h2>
            {replacing ? (
              <div className="feld"><label htmlFor="key">{t('Schlüssel')}</label><div className="eingabe"><input id="key" type="password" autoComplete="off" placeholder={t('Hier einfügen')} aria-describedby="keyhilfe" autoFocus /></div>
                <p className="hilfe" id="keyhilfe">{t('Im Prototyp bitte keinen echten Schlüssel eintragen. Die Eingabe wird nicht gespeichert.')}</p></div>
            ) : (
              <div className="reihe" style={{ justifyContent: 'space-between' }}><div><p className="feldname">{t('Schlüssel')}</p><p className="soft">{t('Beispiel, ohne echte Verbindung')}</p></div>
                <button className="knopf" type="button" onClick={() => setReplacing(true)}>{t('Ersetzen')}</button></div>
            )}
            <label className="schalter"><b>{t('Durchgeführte Fahrten zu intervals.icu automatisch hochladen')}</b><input type="checkbox" role="switch" checked={upload} onChange={(e) => { setUpload(e.target.checked); dirty(); }} /></label>
          </section>}
          <fieldset style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}><legend style={{ padding: 0, fontSize: 20, fontWeight: 500 }}>{t('Darstellung')}</legend>
            <div className="wahl">{THEMES.map(([v, label]) => <label key={v}><input type="radio" name="thema" checked={profile.theme === v} onChange={() => updateProfile({ theme: v })} /><span>{label}</span></label>)}</div></fieldset>
          <fieldset style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}><legend style={{ padding: 0, fontSize: 20, fontWeight: 500 }}>{t('Sprache')}</legend>
            <div className="wahl">{LANGUAGES.map(([v, name]) => <label key={v}><input type="radio" name="sprache" checked={languageChoice === v} onChange={() => { if (unsaved) setNote(t('Bitte erst speichern')); else void switchLanguage(v); /* lädt neu, Eingaben gingen verloren */ }} /><span>{name}</span></label>)}</div></fieldset>
          {!demo && seiten.ProfileSections ? <seiten.ProfileSections key={profile.id} /> : intervals && <IntervalsSection key={profile.id} intervals={intervals} />}
          {canListen && <VoiceSection key={`stimme-${profile.id}`} />}
          {!demo && <DataSection />}
        </div>
        <div className="rechts-spalte"><div className="block" style={{ gap: 26 }}>
          <section><h2>{t('Leistungszonen')}</h2>{ftp ? <Zones starts={zoneStarts(ftp, POWER_ZONE_LIMITS)} unit="W" names /> : <p className="soft" style={{ marginTop: 8 }}>{t('Trag deine FTP ein, dann stehen hier deine Zonen.')}</p>}</section>
          <section><h2 id="pztitel">{t('Pulszonen')}</h2>
            <div className="wahl" role="radiogroup" aria-labelledby="pztitel">{([[false, t('Automatisch')], [true, t('Selbst eintragen')]] as const).map(([v, label]) => (
              <label key={label}><input type="radio" name="pulsart" checked={custom === v} onChange={() => { setCustom(v); setPulse((p) => p ?? (max ? zoneStarts(max, PULSE_ZONE_LIMITS).map(String) : ['', '', '', ''])); setChecked(false); dirty(); }} /><span>{label}</span></label>
            ))}</div>
            {custom ? <>
              <table className="zonen"><tbody>{[0, 1, 2, 3, 4].map((i) => (
                <tr key={i}><td><i style={{ background: `var(--z${i + 1})` }} /></td><th scope="row">Z{i + 1}</th>
                  <td>{i > 0 && <label className="start">{t('ab')} <input type="text" inputMode="numeric" autoComplete="off" aria-label={t('Z{n} beginnt bei, Schläge pro Minute', { n: i + 1 })} aria-describedby="pzfehler" aria-invalid={checked && !pulseOk[i - 1]} value={pulse?.[i - 1] ?? ''}
                    onChange={(e) => { setPulse((p) => (p ?? ['', '', '', '']).map((x, k) => (k === i - 1 ? e.target.value : x))); dirty(); }} /></label>}</td>
                  <td>{i === 4 ? 'bpm' : Number.isNaN(pulseValues[i]) ? '' : t('bis {b} {unit}', { b: pulseValues[i]! - 1, unit: 'bpm' })}</td></tr>
              ))}</tbody></table>
              <div id="pzfehler" role="status">{checked && !pulseOk.every(Boolean) && <Fault>{t('Jede Zone muss höher beginnen als die davor und unter {limit} bpm liegen.', { limit })}</Fault>}</div>
            </> : max ? <><Zones starts={zoneStarts(max, PULSE_ZONE_LIMITS)} unit="bpm" /><p className="hilfe" style={{ marginTop: 6 }}>{t('Berechnet aus deinem Maximalpuls.')}</p></>
              : <p className="soft" style={{ marginTop: 8 }}>{t('Trag deinen Maximalpuls ein, dann stehen hier deine Zonen.')}</p>}
          </section>
        </div></div>
        <div className="reihe" style={{ gridColumn: '1/-1', justifyContent: 'space-between' }}>
          <div className="reihe"><button className="knopf haupt" type="submit">{t('Speichern')}</button><p role="status" className="soft">{note}</p></div>
          <button className="leise" type="button" onClick={switchProfile}>{t('Profil wechseln')}</button>
        </div>
      </form>
    </Page>
  );
}
