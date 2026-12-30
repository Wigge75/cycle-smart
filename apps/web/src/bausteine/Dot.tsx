import type { ConnectionState } from '@cycling/bluetooth';
import { t } from '../app/i18n.ts';

/** Verbindungspunkt vor einem Gerät: grün verbunden, rot getrennt, leerer Ring ohne eingerichtetes Gerät. */
export function Dot({ state }: { state: ConnectionState }) {
  const text = state === 'connected' ? t('verbunden') : t('getrennt');
  return <i className={state === 'connected' ? 'licht an' : state === 'disconnected' ? 'licht' : 'licht weg'} role="img" aria-label={text} title={text} />;
}
