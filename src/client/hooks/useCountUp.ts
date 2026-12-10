/**
 * DRIFT — useCountUp (Phase 8 §8.1)
 * ===================================
 * The results-screen score hero: RAF-driven count from 0 → target with
 * ease-out-cubic deceleration ("settling" feel).
 *
 * Pitfall handled (§8.1): elapsed comes from the RAF timestamp argument,
 * never Date.now() — throttled background timers would otherwise drift.
 * The RAF callback lives in a ref so it is created once, not per render.
 *
 * Duration scales with magnitude: clamp(800, 800 + (score/100)*20, 1500).
 * Reduced motion (and SSR, where RAF does not exist) → the target value
 * immediately: content identical, ceremony removed.
 */
import { useEffect, useRef, useState } from 'react';

/** Spec duration formula — exported for direct unit checks. */
export function countUpDuration(score: number): number {
  return Math.min(1500, Math.max(800, 800 + (score / 100) * 20));
}

/** ease-out-cubic: 1 − (1 − t)³, t clamped to [0, 1]. */
export function easeOutCubic(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - clamped, 3);
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function hasRaf(): boolean {
  return typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function';
}

export function useCountUp(targetValue: number, durationMs?: number): number {
  const duration = durationMs ?? countUpDuration(targetValue);
  // No RAF (SSR / tests) or reduced motion → show the final number at once.
  const instant = !hasRaf() || prefersReducedMotion();
  const [value, setValue] = useState(() => (instant ? targetValue : 0));

  const frameRef = useRef<number | null>(null);
  const startRef = useRef<number | null>(null);

  useEffect(() => {
    if (instant) return; // display = targetValue directly (see return)
    // Closure captures this render's target/duration — no ref writes
    // during render (react-hooks/refs), elapsed from the RAF timestamp.
    const tick = (timestamp: number): void => {
      if (startRef.current === null) startRef.current = timestamp;
      const elapsed = timestamp - startRef.current;
      const t = Math.min(1, elapsed / duration);
      const current = Math.round(easeOutCubic(t) * targetValue);
      setValue(current);
      if (t < 1) frameRef.current = requestAnimationFrame(tick);
      else {
        setValue(targetValue); // exact final value, no off-by-one
        frameRef.current = null;
        startRef.current = null;
      }
    };
    frameRef.current = requestAnimationFrame(tick);
    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      startRef.current = null;
    };
  }, [instant, targetValue, duration]);

  // Instant mode derives straight from the prop — no effect-side setState.
  return instant ? targetValue : value;
}

/** Comma grouping for the hero: 1840 → "1,840". */
export function formatScore(value: number): string {
  return Math.round(value).toLocaleString('en-US');
}
