import { t } from '../app/i18n.ts';
import { useEffect, useRef } from 'react';
import { Icon } from './Icon.tsx';

/** Runder Plus- oder Minusknopf: Tippen ist ein kleiner Schritt, Halten wiederholt große Schritte. */
export function StepButton({ direction, label, onStep, title }: { direction: 1 | -1; label: string; onStep: (direction: 1 | -1, big: boolean) => void; title?: string }) {
  const timer = useRef<number | undefined>(undefined), held = useRef(false), step = useRef(onStep);
  useEffect(() => { step.current = onStep; });
  const stop = () => clearInterval(timer.current);
  useEffect(() => stop, []);
  return (
    <button
      type="button" className="rund" aria-label={t(direction > 0 ? '{label} erhöhen' : '{label} senken', { label })} title={title}
      onPointerDown={(e) => {
        stop(); held.current = false;
        if (e.button === 0) timer.current = window.setInterval(() => { held.current = true; step.current(direction, true); }, 500);
      }}
      onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={(e) => e.preventDefault()}
      onClick={() => { if (!held.current) step.current(direction, false); held.current = false; }}
    >
      <Icon name={direction > 0 ? 'plus' : 'minus'} stroke={3} />
    </button>
  );
}
