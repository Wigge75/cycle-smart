// Geplante Trainings mit Datum. Sie kommen aus intervals.icu (intervals.ts) oder im Demo-Modus aus library.ts.
import { MrcError, parseMrc, type Workout } from '@cycling/core';

/** `text` ist die MRC-Datei, `null` ohne Wattvorgaben. `date`: Kalendertag. */
export interface PlannedEvent { id: string; date: string; name: string; text: string | null }
/** `workout` `null`: ohne lesbare Wattvorgaben, lässt sich also nicht im ERG-Modus fahren. */
export interface Planned { id: string; date: Date; today: boolean; name: string; workout: Workout | null }

const DAYS = 14;
/** Trainings ab heute, nach der Uhr dieses Geräts. */
export function upcoming(events: readonly PlannedEvent[], now: Date): Planned[] {
  const day = (offset: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  return events.flatMap((e) => {
    const [y, m, d] = e.date.split('-').map(Number), date = new Date(y!, m! - 1, d);
    return date >= day(0) && date <= day(DAYS) ? [{ id: e.id, date, today: date.getTime() === day(0).getTime(), name: e.name, workout: read(e) }] : [];
  });
}
function read({ id, name, text }: PlannedEvent): Workout | null {
  if (!text) return null;
  try { return { ...parseMrc(text, { id: `intervals-${id}`, fileName: 'plan.mrc', type: 'Geplant' }), name }; } catch (e) { if (e instanceof MrcError) return null; throw e; }
}
