// Anschlussstellen für Apps, die auf dieser aufbauen, etwa mit einem eigenen Abgleich zwischen Geräten.
// Sie ersetzen zusatz.ts und zusatzSeiten.tsx beim Bauen durch eigene Dateien (ZUSATZ, siehe vite.config.ts). Hier stehen nur die Formen.
import type { ComponentType } from 'react';
import type { NativeBridge } from '@cycling/bluetooth';
import type { RideSummary } from '@cycling/core';
import type { CalendarState } from '../speicher/intervals.ts';
import type { FileStore } from '../speicher/store.ts';
import type { WorkoutStore } from '../speicher/workouts.ts';
import type { FinishedRide } from './context.ts';
import type { Profile } from './profiles.ts';

/** Geplante Trainings je Profil. Eingebaut ist `Intervals`, das direkt bei intervals.icu fragt. */
export interface Calendar {
  subscribe(listener: () => void): () => void;
  load(): Promise<void>;
  /** `null`: Dieses Profil ist nicht mit intervals.icu verbunden. */
  of(profileId: string): CalendarState | null;
  busy(profileId: string): boolean;
  refresh(profileId: string): Promise<void>;
  /** Prüft den Schlüssel, bevor er gespeichert wird. */
  connect(profileId: string, key: string): Promise<void>;
  disconnect(profileId: string): Promise<void>;
}
/** Was beim Abgleich von einem anderen Gerät ankommt. */
export interface Incoming {
  /** Ein neueres Profil. `sent` ist der Stand, mit dem verglichen wurde. */
  profile(sent: Pick<Profile, 'id' | 'changedAt'>, next: Profile): void;
  /** Fahrten, die schon im Speicher liegen. */
  rides(rides: RideSummary[]): void;
  /** Fahrten, die woanders gelöscht wurden und auch hier schon aus dem Speicher weg sind. */
  removedRides(ids: string[]): void;
}
export interface Sync {
  load(): Promise<void>;
  /** Die App meldet sich einmal beim Start an. */
  listen(incoming: Incoming): void;
  /** Kommt beim Start, nach jeder Fahrt und Änderung, sobald das Netz wieder da ist und alle paar Minuten, nie während einer Fahrt. */
  run(profiles: Profile[], rides: RideSummary[]): void;
  /** Kommt vor dem Löschen einer Fahrt. Der Abgleich merkt sich hier, dass sie nicht zurückkommen darf. Wirft er, bleibt sie. */
  beforeRemoveRide(ride: RideSummary): Promise<void>;
}
export interface Parts { store: FileStore; workouts: WorkoutStore; bridge: NativeBridge | null }
export interface Services {
  sync: Sync | null;
  /** Ersetzt den eingebauten Kalender. Dann lädt die App auch nichts zu intervals.icu hoch. */
  calendar: Calendar | null;
}
export interface Zusatz {
  /** Name der App in Titel, Protokoll und Export. */
  name: string;
  /** Name der Datenbank im Browser. Ändert er sich, startet die App dort leer. */
  database: string;
  /** Anfang der Merker im Browser, etwa für das gewählte Profil. */
  prefix: string;
  /** Voreinstellung für „Klicker wachhalten“. */
  keepRemoteAwake: boolean;
  /** Nur mit echten Daten, nie im Demo-Modus. */
  start: ((parts: Parts) => Services) | null;
}

/** Ein vorhandenes Profil holen, statt ein neues anzulegen. */
export interface ConnectPage {
  Page: ComponentType<{ onReady: (p: Profile) => void; onCancel?: () => void }>;
  label: string;
  /** Hier gibt es Profile nur auf diesem Weg. */
  only: boolean;
}
export interface ZusatzSeiten {
  connect: ConnectPage | null;
  /** Steht im Profil an der Stelle von `IntervalsSection`. */
  ProfileSections: ComponentType | null;
  /** Steht in der Zusammenfassung an der Stelle des Uploads. */
  SummarySection: ComponentType<{ ride: FinishedRide }> | null;
  /** Zusatz in der Rückfrage vor dem Löschen von Trainings, etwa dass es auch für andere Geräte gilt. */
  removeWorkoutsNote: string | null;
  /** Dasselbe vor dem Löschen einer Fahrt. */
  removeRideNote: string | null;
}
