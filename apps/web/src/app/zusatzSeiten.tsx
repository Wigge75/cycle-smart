// Cycle Smart selbst: keine zusätzlichen Seiten (anschluss.ts). Getrennt von zusatz.ts, weil Seiten die ganze App brauchen.
import type { ZusatzSeiten } from './anschluss.ts';

export const seiten: ZusatzSeiten = { connect: null, ProfileSections: null, SummarySection: null, removeWorkoutsNote: null, removeRideNote: null };
