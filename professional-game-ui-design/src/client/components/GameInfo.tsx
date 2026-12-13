import { useEffect, useRef, useState } from 'react';
import type { MutationId } from '../../shared/types';
import { cn } from '../../utils/cn';
import { useReducedMotion } from '../hooks/useReducedMotion';

export interface GameInfoProps {
  movesRemaining: number;
  maxMoves: number;
  score: number;
  /** 0 = no active cascade */
  cascadeDepth: number;
  activeMutations: MutationId[];
  boardBombCountdown: number | null;
  /** true during the game-over score tally */
  tally?: boolean;
}

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

/** Rolling number. Normal updates tween quickly; `tally` counts up from zero with a flourish. */
function useRollingNumber(target: number, tally: boolean, reduced: boolean) {
  const [value, setValue] = useState(target);
  const valueRef = useRef(target);

  useEffect(() => {
    if (reduced) {
      valueRef.current = target;
      setValue(target);
      return;
    }
    const from = tally ? 0 : valueRef.current;
    const duration = tally ? 600 : 380;
    if (from === target) return;
    let raf = 0;
    const start = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const v = Math.round(from + (target - from) * easeOutCubic(p));
      valueRef.current = v;
      setValue(v);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, tally, reduced]);

  return value;
}

export default function GameInfo({
  movesRemaining,
  maxMoves,
  score,
  cascadeDepth,
  activeMutations,
  boardBombCountdown,
  tally = false,
}: GameInfoProps) {
  const reduced = useReducedMotion();
  const shownScore = useRollingNumber(score, tally, reduced);

  // "+N" delta superscript
  const prevScore = useRef(score);
  const deltaId = useRef(0);
  const [delta, setDelta] = useState<{ id: number; amount: number } | null>(null);
  useEffect(() => {
    if (score > prevScore.current && !tally) {
      setDelta({ id: ++deltaId.current, amount: score - prevScore.current });
      const t = setTimeout(() => setDelta(null), 900);
      prevScore.current = score;
      return () => clearTimeout(t);
    }
    prevScore.current = score;
  }, [score, tally]);

  // Combo chip lingers briefly after the cascade resolves
  const [comboShown, setComboShown] = useState(0);
  useEffect(() => {
    if (cascadeDepth > 0) {
      setComboShown(cascadeDepth);
      return;
    }
    const t = setTimeout(() => setComboShown(0), 700);
    return () => clearTimeout(t);
  }, [cascadeDepth]);

  const urgency = movesRemaining <= 3 ? 'critical' : movesRemaining <= 5 ? 'warn' : 'ok';
  const pct = Math.max(0, Math.min(100, (movesRemaining / maxMoves) * 100));
  const showBomb = activeMutations.includes('TIME_BOMB') && boardBombCountdown !== null;
  const bombCritical = boardBombCountdown !== null && boardBombCountdown <= 2;

  return (
    <footer
      className="relative z-10 flex h-12 flex-none items-center justify-between gap-2"
      style={{
        paddingLeft: 'max(16px, env(safe-area-inset-left))',
        paddingRight: 'max(16px, env(safe-area-inset-right))',
      }}
    >
      {/* Moves */}
      <div className="flex w-[84px] flex-col justify-center">
        <span className="text-[9px] font-bold uppercase leading-none tracking-[0.18em] text-white/45">Moves</span>
        <div
          className={cn(
            'mt-0.5 origin-left font-display text-[22px] font-extrabold leading-none tabular',
            urgency === 'ok' && 'text-white',
            urgency === 'warn' && 'text-amber-300',
            urgency === 'critical' && 'pulse-red text-red-400',
          )}
          aria-live="polite"
          aria-label={`${movesRemaining} moves remaining`}
        >
          <span aria-hidden="true">⚡</span> {movesRemaining}
        </div>
        <div className="mt-1 h-[3px] w-full overflow-hidden rounded-full bg-white/10">
          <div
            className={cn(
              'h-full rounded-full transition-[width,background-color] duration-500 ease-out',
              urgency === 'ok' && 'bg-gradient-to-r from-[#8b6cff] to-[#3ad0ff]',
              urgency === 'warn' && 'bg-amber-400',
              urgency === 'critical' && 'bg-red-500',
            )}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Center — combo + bomb */}
      <div className="flex min-w-0 flex-1 items-center justify-center gap-1.5">
        {comboShown > 0 && (
          <span
            key={comboShown}
            className="combo-chip whitespace-nowrap rounded-full bg-gradient-to-b from-[#ffd166] to-[#ff9a3d] px-2.5 py-1 text-[11px] font-extrabold uppercase leading-none tracking-wider text-[#3a1a00] shadow-[0_0_18px_-2px_rgba(255,170,60,0.9)]"
          >
            Combo ×{comboShown + 1}
          </span>
        )}
        {showBomb && (
          <span
            className={cn(
              'whitespace-nowrap rounded-full border px-2 py-1 text-[11px] font-bold leading-none',
              bombCritical
                ? 'pulse-red border-red-400/60 bg-red-500/20 text-red-200'
                : 'border-orange-400/30 bg-orange-400/10 text-orange-200',
            )}
          >
            💣 {boardBombCountdown}
            <span className="hidden min-[380px]:inline"> {boardBombCountdown === 1 ? 'move' : 'moves'}</span>
          </span>
        )}
      </div>

      {/* Score */}
      <div className="relative flex w-[96px] flex-col items-end justify-center">
        <span className="text-[9px] font-bold uppercase leading-none tracking-[0.18em] text-white/45">Score</span>
        <div
          className={cn(
            'mt-0.5 origin-right font-display text-[22px] font-extrabold leading-none tabular',
            tally ? 'tally-glow text-amber-200' : 'text-white',
          )}
          aria-live="off"
        >
          {shownScore.toLocaleString('en-US')}
        </div>
        {/* spacer mirrors the moves bar so both columns share a baseline */}
        <div className="mt-1 h-[3px] w-full" aria-hidden="true" />
        {delta && (
          <span
            key={delta.id}
            className="score-delta pointer-events-none absolute -top-1 right-0 font-display text-[12px] font-extrabold tabular text-emerald-300"
            aria-hidden="true"
          >
            +{delta.amount.toLocaleString('en-US')}
          </span>
        )}
      </div>
    </footer>
  );
}
