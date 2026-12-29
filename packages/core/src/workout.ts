// Gemeinsames Workout-Format. Leistung steht immer als Anteil vom FTP (0,95 = 95 %), nie in Watt.
import { normalizedPower } from './metrics.ts';

export interface Step {
  seconds: number;
  from: number;
  /** Ungleich `from` ergibt eine Rampe. */
  to: number;
}

export interface Workout {
  id: string;
  name: string;
  /** Schlagwort aus dem Ordner, etwa „Schwelle“. */
  type: string;
  steps: Step[];
  /** Belastungswert aus dem Dateinamen (`…_SP81.mrc`), nur bei Trainings aus der Bibliothek. */
  sp: number | null;
}

export type StepKind = 'warmup' | 'work' | 'recovery' | 'cooldown';
export interface StepInfo {
  kind: StepKind;
  /** Nummer des Intervalls ab 1. Direkt aufeinander folgende Belastungen zählen als ein Intervall. */
  interval: number;
  intervals: number;
}

export const stepMean = (s: Step) => (s.from + s.to) / 2;
export const workoutSeconds = (w: Pick<Workout, 'steps'>) => w.steps.reduce((a, s) => a + s.seconds, 0);
export const workoutPeak = (w: Pick<Workout, 'steps'>) => Math.max(...w.steps.map((s) => Math.max(s.from, s.to)));

/** Schritt zu einem Zeitpunkt. Auf einer Grenze gilt schon der nächste Schritt. */
export function stepAt(steps: readonly Step[], seconds: number) {
  let start = 0;
  for (let index = 0; index < steps.length; index++) {
    const step = steps[index]!;
    if (seconds < start + step.seconds || index === steps.length - 1) return { step, index, start };
    start += step.seconds;
  }
  throw new Error('Workout ohne Schritte');
}

/** Zielleistung als Anteil vom FTP, in Rampen linear. */
export function powerAt(steps: readonly Step[], seconds: number) {
  const { step, start } = stepAt(steps, seconds);
  const x = Math.min(1, Math.max(0, (seconds - start) / step.seconds));
  return step.from + (step.to - step.from) * x;
}

/** Geschätzter TSS aus dem Plan. */
export function plannedTss(w: Pick<Workout, 'steps'>) {
  const total = workoutSeconds(w);
  const np = normalizedPower(Array.from({ length: Math.round(total) }, (_, t) => powerAt(w.steps, t)));
  return Math.round((total * np * np) / 36);
}

export type Hardness = 'leicht' | 'mittel' | 'hart';
export const hardness = (sp: number): Hardness => (sp <= 45 ? 'leicht' : sp <= 70 ? 'mittel' : 'hart');

/** Benennt die Schritte: Einfahren, Intervall, Erholung, Ausfahren. MRC-Dateien enthalten nur Zeit und Prozent. */
export function describeSteps(steps: readonly Step[]): StepInfo[] {
  const means = steps.map(stepMean);
  // Ab Tempo (76 %) ist es immer Belastung. In ruhigen Trainings zählt, was über der Mitte liegt.
  const limit = Math.min(0.76, (Math.min(...means) + Math.max(...means)) / 2);
  const last = steps.length - 1;
  const work = steps.map((s, i) => {
    if (last > 0 && ((i === 0 && s.to > s.from) || (i === last && s.to < s.from))) return false;
    return means[i]! >= limit - 1e-9;
  });
  const first = work.indexOf(true), end = work.lastIndexOf(true);
  let n = 0;
  const numbers = work.map((w, i) => (w && !work[i - 1] ? ++n : n));
  return steps.map((_, i) => ({
    kind: work[i] ? 'work' : i < first ? 'warmup' : i > end ? 'cooldown' : 'recovery',
    interval: Math.max(1, numbers[i]!),
    intervals: n,
  }));
}

export interface Block { repeat: number; steps: Step[] }
const same = (a: Step, b: Step) => a.seconds === b.seconds && a.from === b.from && a.to === b.to;

/** Fasst Wiederholungen zusammen, damit aus zwölf Zeilen „6 × 4 min, dann 3 min“ wird. */
export function groupSteps(steps: readonly Step[]): Block[] {
  const blocks: Block[] = [];
  let i = 0;
  while (i < steps.length) {
    let best: Block = { repeat: 1, steps: [steps[i]!] };
    for (let size = 1; size <= 4 && i + size * 2 <= steps.length; size++) {
      const unit = steps.slice(i, i + size);
      let repeat = 1;
      while (i + size * (repeat + 1) <= steps.length && unit.every((s, k) => same(s, steps[i + size * repeat + k]!))) repeat++;
      if (repeat > 1 && repeat * size > best.repeat * best.steps.length) best = { repeat, steps: unit };
    }
    blocks.push(best);
    i += best.repeat * best.steps.length;
  }
  return blocks;
}
