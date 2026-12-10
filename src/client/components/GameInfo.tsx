/**
 * DRIFT — GameInfo (Phase 6 §6.7)
 * ---------------------------------
 * 48px bar under the board: moves remaining (⚡ amber ≤5, red + pulse
 * ≤3), live score (tabular numerals, comma-formatted, +N delta flash),
 * COMBO ×N chip during cascades, bomb countdown strip, running tally
 * count-up. Layout is CSS only — JS just renders the numbers.
 */
import { useEffect, useState } from 'react';
import type { MutationId } from '@shared/types';
import { MUTATION_META } from '@shared/mutation-meta';

export interface GameInfoProps {
  movesRemaining: number;
  score: number;
  combo: number;
  activeMutations: MutationId[];
  /** Smallest bomb countdown on the board, or null when no bombs exist. */
  boardBombCountdown: number | null;
  /** Running tally during game-over, else null. */
  tally: { from: number; to: number } | null;
}

/**
 * Interpolates the running tally over ~600ms (instant under reduced
 * motion). All setState happens inside the rAF callback (async), never
 * synchronously in the effect body — keeps react-hooks/set-state-in-
 * effect quiet. When `tally` is null the last tick is simply ignored.
 */
function useTallyDisplay(tally: { from: number; to: number } | null): number | null {
  const [value, setValue] = useState<number | null>(null);
  useEffect(() => {
    if (!tally) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number): void => {
      const t =
        reduced || tally.from === tally.to ? 1 : Math.min((now - start) / 600, 1);
      setValue(Math.round(tally.from + (tally.to - tally.from) * t));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [tally]);
  return value;
}

export const GameInfo = ({
  movesRemaining,
  score,
  combo,
  activeMutations,
  boardBombCountdown,
  tally,
}: GameInfoProps) => {
  const movesClass =
    movesRemaining <= 3
      ? 'moves moves-critical'
      : movesRemaining <= 5
        ? 'moves moves-low'
        : 'moves';
  const hasTimebomb = activeMutations.includes('timebomb');
  const bombMeta = MUTATION_META['timebomb'];
  const tallyValue = useTallyDisplay(tally);
  const displayScore = tally ? (tallyValue ?? tally.from) : score;

  return (
    <footer className="game-info" aria-live="polite">
      <span className={movesClass}>
        <span aria-hidden="true">⚡</span> {movesRemaining}
        <span className="visually-hidden"> moves remaining</span>
      </span>

      <span className="score-display" aria-label={`Score: ${displayScore}`}>
        {displayScore.toLocaleString('en-US')}
      </span>

      {combo > 1 ? <span className="combo-chip">COMBO ×{combo}</span> : null}

      {hasTimebomb && boardBombCountdown !== null ? (
        <span className="bomb-strip" title={`${bombMeta.emoji} ${bombMeta.name}`}>
          <span aria-hidden="true">{bombMeta.emoji}</span> {boardBombCountdown}
          <span className="visually-hidden"> moves until bombs detonate</span>
        </span>
      ) : null}
    </footer>
  );
};
