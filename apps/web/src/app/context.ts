import { createContext, useContext, useSyncExternalStore } from 'react';
import { FREE_RIDE, Ride, summarize, type Journal, type RidePoint, type RideStep, type RideSummary, type RideTotals, type Workout } from '@cycling/core';
import type { ImportResult } from '../speicher/transfer.ts';
import { t } from './i18n.ts';
import type { Profile } from './profiles.ts';

/** Eine gespeicherte Fahrt mit allen Werten, Grundlage der Zusammenfassung. */
export interface FinishedRide {
  journal: Journal;
  summary: RideSummary;
  name: string;
  date: Date;
  ftp: number;
  maxWatts: number;
  workout: Workout | null;
  steps: RideStep[];
  points: RidePoint[];
  totals: RideTotals;
}
/** Baut die Ansicht aus dem, was wirklich gespeichert ist, nicht aus der laufenden Fahrt. */
export function finishedRide(journal: Journal): FinishedRide {
  const { head, points } = journal, { ftp, maxWatts } = head.rider;
  const ride = restoreRide(journal, maxWatts, Date.now());
  return { journal, summary: summarize(journal), name: rideName(head.workout?.name), date: new Date(head.startedAt), ftp, maxWatts, workout: head.workout, steps: ride.steps, points, totals: ride.totals };
}
/** Ohne Training heißt die Fahrt in jeder Sprache anders, gespeichert ist der deutsche Name. */
export const rideName = (name = FREE_RIDE) => (name === FREE_RIDE ? t('Freies Fahren') : name);
export const SILENCE_MS = 5000;
export const restoreRide = ({ head, points, state }: Journal, maxWatts: number, now: number, silenceMs?: number) =>
  Ride.restore({ workout: head.workout, ftp: head.rider.ftp, maxWatts, riderKg: head.rider.weight, silenceMs }, { startedAt: head.startedAt, points, state }, now);


export interface AppState {
  profile: Profile;
  updateProfile: (changes: Partial<Profile>) => void;
  switchProfile: () => void;
  dark: boolean;
  startRide: (workout: Workout | null, freeWatts?: number) => void;
  lastRide: FinishedRide | null;
  /** Ergänzt Profile, Trainings und Fahrten aus einer Exportdatei. */
  importData: (file: File) => Promise<ImportResult>;
  /** Beendete Fahrten dieses Profils, neueste zuerst. */
  rides: RideSummary[];
  /** Löscht eine beendete Fahrt endgültig und zeigt danach die Liste. */
  removeRide: (ride: RideSummary) => Promise<void>;
}
export const AppContext = createContext<AppState | null>(null);
export function useApp() {
  const app = useContext(AppContext);
  if (!app) throw new Error('AppContext fehlt');
  return app;
}

// Adressen stehen hinter dem #, damit die App ohne eigene Regeln auf dem Webserver und in der Mac-App läuft
export function navigate(path: string, replace = false) {
  if (replace) { history.replaceState(null, '', `#/${path}`); dispatchEvent(new HashChangeEvent('hashchange')); }
  else location.hash = `/${path}`;
}
const readPath = () => location.hash.replace(/^#\/?/, '');
export const usePath = () => useSyncExternalStore((l) => { addEventListener('hashchange', l); return () => removeEventListener('hashchange', l); }, readPath);

export function useMedia(query: string) {
  return useSyncExternalStore((l) => { const m = matchMedia(query); m.addEventListener('change', l); return () => m.removeEventListener('change', l); }, () => matchMedia(query).matches);
}
export const useNarrow = () => useMedia('(max-width:700px)');
