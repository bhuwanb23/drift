/**
 * DRIFT — GameInfo (Phase 6 §6.7)
 * ---------------------------------
 * 48px HUD under the board: moves remaining with a depletion meter
 * (⚡ amber ≤5, red + pulse ≤3), a live score with a "+N" delta flash
 * and tally count-up, COMBO ×N chip during cascades, and the bomb
 * countdown strip. Layout is CSS only — JS just renders the numbers.
 */
import { useEffect, useRef, useState } from 'react';
import { MAX_MOVES } from '@shared/constants';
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

/** "+N" flash above the score after every scoring move (900ms). */
function useScoreDelta(
  score: number,
  tally: boolean
): { id: number; amount: number } | null {
  const prevScore = useRef(score);
  const deltaId = useRef(0);
  const [delta, setDelta] = useState<{ id: number; amount: number } | null>(null);
  useEffect(() => {
    if (score > prevScore.current && !tally) {
      setDelta({ id: ++deltaId.current, amount: score - prevScore.current });
      const timer = setTimeout(() => setDelta(null), 900);
      prevScore.current = score;
      return () => clearTimeout(timer);
    }
    prevScore.current = score;
  }, [score, tally]);
  return delta;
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
  const urgency = movesRemaining <= 3 ? 'critical' : movesRemaining <= 5 ? 'warn' : 'ok';
  const movePct = Math.max(0, Math.min(100, (movesRemaining / MAX_MOVES) * 100));
  const hasTimebomb = activeMutations.includes('timebomb');
  const bombMeta = MUTATION_META['timebomb'];
  const tallyValue = useTallyDisplay(tally);
  const displayScore = tally ? (tallyValue ?? tally.from) : score;
  const delta = useScoreDelta(score, tally !== null);

  return (
    <footer className="game-info" aria-live="polite">
      <div className="info-block info-moves">
        <span className="info-label">Moves</span>
        <span className={movesClass}>
          <span aria-hidden="true">⚡</span> {movesRemaining}
          <span className="visually-hidden"> moves remaining</span>
        </span>
        <span className="moves-track" aria-hidden="true">
          <span className={`moves-fill moves-fill-${urgency}`} style={{ width: `${movePct}%` }} />
        </span>
      </div>

      <div className="info-center">
        {combo > 1 ? <span className="combo-chip">COMBO ×{combo}</span> : null}
        {hasTimebomb && boardBombCountdown !== null ? (
          <span className="bomb-strip" title={`${bombMeta.emoji} ${bombMeta.name}`}>
            <span aria-hidden="true">{bombMeta.emoji}</span> {boardBombCountdown}
            <span className="visually-hidden"> moves until bombs detonate</span>
          </span>
        ) : null}
      </div>

      <div className="info-block info-score">
        <span className="info-label">Score</span>
        <span className="score-display" aria-label={`Score: ${displayScore}`}>
          {displayScore.toLocaleString('en-US')}
        </span>
        {delta ? (
          <span key={delta.id} className="score-delta" aria-hidden="true">
            +{delta.amount.toLocaleString('en-US')}
          </span>
        ) : null}
      </div>
    </footer>
  );
};
