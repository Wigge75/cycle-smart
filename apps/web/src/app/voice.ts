// Sprachsteuerung während der Fahrt. Es hört der Swift-Teil (Speech.swift), hier kommen nur fertige Befehle an.
import { useEffect, useState } from 'react';
import type { NativeEvent } from '@cycling/bluetooth';
import type { RideController, Spoken } from '../fahrt/controller.ts';
import { errorText } from './i18n.ts';
import { bridge } from './platform.ts';
import { log } from '../speicher/protocol.ts';

/** Nur am Mac. Browser schicken den Ton zum Erkennen teils an Server. */
export const canListen = !!bridge;
/** Fragt nach Mikrofon und Spracherkennung. Scheitert mit einer Erklärung. */
export const allowVoice = () => bridge!.call('voiceAllow');

type VoiceEvent = Extract<NativeEvent, { type: 'voice' | 'voiceState' }>;
let listener: ((e: VoiceEvent) => void) | null = null;
bridge?.onEvent((e) => { if (e.type === 'voice' || e.type === 'voiceState') listener?.(e); });

const SHOWN_MS = 2500;

/** Hört zu, solange der Fahrbildschirm offen ist, auch in der Pause. Sonst käme „Weiter“ nicht an. */
export function useVoice(c: RideController, on: boolean) {
  const [state, setState] = useState<'on' | 'off' | { problem: string }>('off');
  const [said, setSaid] = useState<Spoken | null>(null);
  useEffect(() => {
    if (!bridge || !on) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const failed = (why: string) => { log(`Sprachsteuerung: ${why}`); setState({ problem: errorText(why) }); };
    const mine = (e: VoiceEvent) => {
      if (e.type === 'voiceState') { if (e.problem) failed(e.problem); else setState('on'); return; }
      const spoken = c.command(e.command);
      if (!spoken) return;
      setSaid(spoken); clearTimeout(timer); timer = setTimeout(() => setSaid(null), SHOWN_MS);
      bridge!.call('voiceSound', { name: spoken.limit ? 'limit' : spoken.command }).catch(() => {});
    };
    listener = mine;
    bridge.call('voiceStart').then(() => { if (listener === mine) setState('on'); }, (e: unknown) => { if (listener === mine) failed(e instanceof Error ? e.message : String(e)); });
    return () => { if (listener === mine) listener = null; clearTimeout(timer); setState('off'); setSaid(null); bridge!.call('voiceStop').catch(() => {}); };
  }, [c, on]);
  return { state, said };
}
