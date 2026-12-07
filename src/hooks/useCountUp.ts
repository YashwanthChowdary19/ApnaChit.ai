import { useEffect, useState } from 'react';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';

/**
 * Animates a numeric count-up only when a real finite target arrives.
 * Immediately snaps to the target when prefers-reduced-motion is enabled.
 */
export function useCountUp(target: number | null, durationMs = 900): number | null {
  const prefersReducedMotion = usePrefersReducedMotion();
  const [displayValue, setDisplayValue] = useState<number | null>(target);

  useEffect(() => {
    if (target === null || !Number.isFinite(target)) {
      setDisplayValue(null);
      return;
    }

    if (prefersReducedMotion || durationMs <= 0) {
      setDisplayValue(target);
      return;
    }

    let animationFrameId = 0;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / durationMs, 1);
      // Smooth ease-out cubic curve
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayValue(Math.round(target * eased));

      if (progress < 1) {
        animationFrameId = requestAnimationFrame(step);
      } else {
        setDisplayValue(target);
      }
    };

    setDisplayValue(0);
    animationFrameId = requestAnimationFrame(step);

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [target, durationMs, prefersReducedMotion]);

  return displayValue;
}
