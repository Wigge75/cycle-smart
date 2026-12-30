// Einstellungen für den Klicker, vor allem die Belegung der Tasten. Ein Druck ist ein kleiner Schritt, wie bei den Pfeiltasten.
import { zusatz } from './zusatz.ts';

export interface RemoteKeys {
  up: string;
  down: string;
  /** Während der Fahrt wachhalten. Voreingestellt aus, denn der Befehl ist nicht offiziell dokumentiert und kostet Batterie. */
  awake: boolean;
}
export type RemoteAction = 'up' | 'down';
export const DEFAULT_KEYS: RemoteKeys = { up: 'A', down: 'Z', awake: zusatz.keepRemoteAwake };

/** Legt eine Taste auf eine Aktion. Gehört sie schon der anderen, tauschen beide. */
export function assignKey(keys: RemoteKeys, action: RemoteAction, key: string): RemoteKeys {
  const other = action === 'up' ? 'down' : 'up';
  return { ...keys, [action]: key, ...(keys[other] === key && { [other]: keys[action] }) };
}
export const directionOf = (keys: RemoteKeys, key: string): 1 | -1 | null => (key === keys.up ? 1 : key === keys.down ? -1 : null);
