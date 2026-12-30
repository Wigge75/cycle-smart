import { useState } from 'react';
import { useApp } from '../app/context.ts';
import { errorText, t } from '../app/i18n.ts';
import { allowVoice } from '../app/voice.ts';
import { Fault } from './ProfilePage.tsx';

/** Schalter für die Sprachsteuerung. Erst beim Einschalten fragt macOS nach Mikrofon und Spracherkennung. */
export function VoiceSection() {
  const { profile, updateProfile } = useApp();
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const change = async (on: boolean) => {
    setError('');
    if (!on) return updateProfile({ voice: false });
    setBusy(true);
    try { await allowVoice(); updateProfile({ voice: true }); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <section className="abschnitt" aria-labelledby="sprachtitel"><h2 id="sprachtitel">{t('Sprachsteuerung')}</h2>
      <label className="schalter"><b>{t('Während der Fahrt auf Befehle hören')}</b><input type="checkbox" role="switch" disabled={busy} checked={!!profile.voice} aria-describedby="sprachhilfe" onChange={(e) => void change(e.target.checked)} /></label>
      <div id="sprachhilfe" className="soft">
        <p>{t('Sag „Power hoch“, „Power runter“, „Pause“ oder „Weiter“. Power ändert die Intensität um 5 %, beim freien Fahren das Ziel um 20 W.')}</p>
        <p>{t('Das Mikrofon läuft nur, solange der Fahrbildschirm offen ist. Dein Mac erkennt die Befehle selbst, nichts wird gespeichert oder gesendet.')}</p></div>
      <div role="status">{error && <Fault>{error}</Fault>}</div>
    </section>
  );
}
