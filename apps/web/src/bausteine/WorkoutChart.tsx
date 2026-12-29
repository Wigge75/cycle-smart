// Workout-Profil: Flächen sind Zielwatt in Zonenfarbe, darüber laufen Watt (durchgezogen) und Puls (gestrichelt).
import { t } from '../app/i18n.ts';
import { powerZone, workoutPeak, workoutSeconds, type RidePoint, type RideStep, type Step } from '@cycling/core';

const line = (points: readonly RidePoint[], x: (t: number) => string, y: (p: RidePoint) => string | null) => {
  let d = '', open = false;
  points.forEach((p, i) => {
    if (i % 6 && i !== points.length - 1) return;
    const v = y(p);
    if (v === null) { open = false; return; }
    d += `${open ? 'L' : 'M'}${x(p.t)} ${v}`;
    open = true;
  });
  return d;
};
const pulseY = (p: RidePoint) => (p.heartRate === null ? null : (100 - (p.heartRate - 60) * 0.75).toFixed(1));

/** Nur der Plan, groß oder als Miniatur in Listen. */
export function PlanChart({ steps, ftp, height, mini }: { steps: readonly Step[]; ftp: number; height?: number; mini?: boolean }) {
  const total = workoutSeconds({ steps: [...steps] }), peak = workoutPeak({ steps: [...steps] }), top = Math.max(1.283, peak * 1.06);
  const gap = mini || steps.length > 40 ? 0 : 0.8;
  const x = (s: number) => (1000 * s) / total, y = (p: number) => (100 - (100 * p) / top).toFixed(2);
  let end = 0;
  return (
    <svg
      className={mini ? 'profil mini' : 'profil'} style={mini ? undefined : { height }} viewBox="0 0 1000 100" preserveAspectRatio="none"
      {...(mini ? { 'aria-hidden': true } : { role: 'img', 'aria-label': t('Workout-Profil: {minutes} Minuten, höchstens {watts} Watt', { minutes: Math.round(total / 60), watts: Math.round(peak * ftp) }) })}
    >
      {steps.map((s, i) => {
        const a = (x(end) + gap).toFixed(2), b = (x((end += s.seconds)) - gap).toFixed(2);
        return <path key={i} d={`M${a} 100V${y(s.from)}L${b} ${y(s.to)}V100Z`} fill={`var(--z${powerZone((s.from + s.to) / 2)})`} />;
      })}
    </svg>
  );
}

/** Gefahrenes mit Verlauf. `now` markiert die laufende Fahrt, ohne `now` ist es die fertige Fahrt. */
export function RideChart({ steps, points, ftp, maxWatts, now, width, height }: {
  steps: readonly RideStep[]; points: readonly RidePoint[]; ftp: number; maxWatts: number;
  now?: number; width: number; height?: number;
}) {
  const watts = (share: number, s: RideStep) => Math.min(maxWatts, share * s.intensity * ftp);
  const top = Math.max(ftp * 1.12, ...steps.map((s) => Math.max(watts(s.from, s), watts(s.to, s)) * 1.06));
  const x = (s: number) => ((1000 * s) / width).toFixed(1), y = (w: number) => (100 - (100 * Math.min(w, top)) / top).toFixed(1);
  const ridden = now ?? points.length;
  let end = 0;
  return (
    <svg className="profil" style={{ height }} viewBox="0 0 1000 100" preserveAspectRatio="none" role="img" aria-label={t('Verlauf der Fahrt mit Watt und Puls')}>
      <path d="M0 100H1000" stroke="var(--neben)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      {steps.map((s, i) => {
        const start = end; end += s.seconds;
        if (s.seconds < 1) return null;
        const from = watts(s.from, s), to = watts(s.to, s), color = `var(--z${powerZone((from + to) / 2 / ftp)})`;
        const a = (Number(x(start)) + 0.8).toFixed(1), b = Math.max(Number(a), Number(x(end)) - 0.8).toFixed(1);
        const current = now !== undefined && ridden >= start && (ridden < end || i === steps.length - 1);
        const opacity = current ? 0.9 : start < ridden ? 0.5 : 0.26;
        return (
          <g key={i}>
            <path d={`M${a} 100V${y(from)}L${b} ${y(to)}V100Z`} fill={color} fillOpacity={opacity} />
            <path d={`M${a} ${y(from)}L${b} ${y(to)}`} stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
          </g>
        );
      })}
      <path d={line(points, x, pulseY)} fill="none" stroke="var(--neben)" strokeWidth="2" strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
      <path d={line(points, x, (p) => (p.power === null ? null : y(p.power)))} fill="none" stroke="var(--text)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      {now !== undefined && <path d={`M${x(now)} -8V100`} stroke="var(--text)" strokeWidth="3" vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}
