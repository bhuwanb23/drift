import { useEffect, useMemo, useRef, useState } from 'react';
import type { DayConfig, GameOverReason, GameResult, MutationId, MutationMeta } from '../../shared/types';
import { cn } from '../../utils/cn';
import { useGame } from '../hooks/useGame';
import { sfx } from '../utils/sfx';
import GameInfo from './GameInfo';
import Grid from './Grid';
import Header from './Header';
import ScorePopup from './ScorePopup';

interface PlayScreenProps {
  dayConfig: DayConfig;
  mutations: MutationMeta[];
  streak: number;
  /** fades the board while the submit overlay is up */
  dimmed: boolean;
  /** fires once, after: (scan →) board freeze → score tally */
  onFinished: (result: GameResult) => void;
}

const TIPS: Record<MutationId, string> = {
  FROZEN: '❄️ Frozen tiles can’t move — match them in place',
  FOG_OF_WAR: '🌫️ Tap a fogged tile to peek for one second',
  GHOST: '👻 Shimmering tiles lie about their colour',
  TIME_BOMB: '💣 Match the bomb before it hits zero',
  GRAVITY_SHIFT: '🌀 Gravity changes — plan your cascades',
  WILDCARD: '🃏 Catch the rainbow tile',
  RUSH: '⏱️ Every swap counts',
};
const END_TEXT: Record<GameOverReason, string> = {
  no_moves_left: '⚡ Out of moves',
  no_valid_moves: '🔍 No valid moves left',
  bomb_exploded: '💥 The bomb detonated',
};

/** One quiet line under the board. Only rendered when the screen is tall enough to spare the room. */
function StatusLine({ tips, endText }: { tips: string[]; endText: string | null }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (tips.length < 2) return;
    const id = setInterval(() => setI((n) => (n + 1) % tips.length), 4200);
    return () => clearInterval(id);
  }, [tips.length]);
  const text = endText ?? tips[i % tips.length];
  return (
    <div className="mt-8 hidden h-6 flex-none items-center justify-center [@media(min-height:700px)]:flex" aria-live="polite">
      <span
        key={text}
        className={cn(
          'rise-in rounded-full px-3.5 py-1 text-center text-[12px] font-medium',
          endText ? 'bg-white/12 font-bold text-white' : 'text-white/45',
        )}
      >
        {text}
      </span>
    </div>
  );
}

export default function PlayScreen({ dayConfig, mutations, streak, dimmed, onFinished }: PlayScreenProps) {
  const game = useGame(dayConfig, mutations);
  const [soundOn, setSoundOn] = useState(sfx.isEnabled());
  const tips = useMemo(
    () => (mutations.length ? mutations.map((m) => TIPS[m.id]) : ['Tap a tile, then a neighbour to swap']),
    [mutations],
  );

  // Game over → hand the pending result up. The App owns the single-submit guard.
  const onFinishedRef = useRef(onFinished);
  onFinishedRef.current = onFinished;
  useEffect(() => {
    if (game.endPhase === 'done' && game.pendingResultRef.current) {
      onFinishedRef.current(game.pendingResultRef.current);
    }
  }, [game.endPhase, game.pendingResultRef]);

  const frozenBoard = game.isGameOver;

  return (
    <div
      className={cn(
        'relative z-10 mx-auto flex min-h-dvh w-full max-w-[560px] flex-col transition-all duration-500',
        dimmed && 'pointer-events-none opacity-40 blur-[1.5px] saturate-50',
      )}
      style={{ paddingBottom: 'max(8px, env(safe-area-inset-bottom))' }}
    >
      {/* Landscape nudge (MVP) */}
      <div className="rotate-nudge items-center justify-center gap-2 bg-amber-400/15 px-3 py-1.5 text-[12px] font-semibold text-amber-200">
        <span aria-hidden="true">📱</span> Rotate for the best experience
      </div>

      {/* Row 1 — Header (56px) */}
      <Header
        dayNumber={dayConfig.dayNumber}
        activeMutations={mutations}
        streak={streak}
        isExtinction={dayConfig.isExtinction}
      />

      {/* Row 2 — Game zone: flex:1 with a safe floor so the 275px minimum board always fits */}
      <main
        className="relative flex min-h-[315px] min-w-0 flex-1 flex-col items-center justify-center"
        style={{
          paddingTop: 8,
          paddingLeft: 'max(16px, env(safe-area-inset-left))',
          paddingRight: 'max(16px, env(safe-area-inset-right))',
        }}
      >
        <button
          type="button"
          onClick={() => {
            const next = !soundOn;
            sfx.setEnabled(next);
            setSoundOn(next);
          }}
          className="btn-ghost absolute right-3 top-1 z-20 grid h-8 w-8 place-items-center text-[14px]"
          aria-label={soundOn ? 'Mute sound effects' : 'Unmute sound effects'}
          aria-pressed={!soundOn}
        >
          {soundOn ? '🔊' : '🔇'}
        </button>

        {/* Square board: min(width, height-available), clamped to 275–400px. No padding on the Grid itself. */}
        <div className="board-wrap" style={{ width: 'clamp(275px, min(100%, calc(100dvh - 200px)), 400px)' }}>
          <div className={cn('board-chrome', game.cascadeDepth > 0 && 'is-hot')} aria-hidden="true" />
          <Grid
            board={game.board}
            animatingPositions={game.animMap}
            onSwapAttempt={game.makeMove}
            onTileTap={() => sfx.select()}
            disabled={game.gridDisabled || frozenBoard}
            mutationCount={mutations.length}
          />
          <div className="pointer-events-none absolute inset-0 z-20" aria-hidden="true">
            {game.popups.map((p) => (
              <ScorePopup key={p.id} popup={p} onDone={game.removePopup} />
            ))}
          </div>
        </div>

        <StatusLine tips={tips} endText={game.isGameOver ? END_TEXT[game.gameOverReason ?? 'no_moves_left'] : null} />
      </main>

      {/* Row 3 — GameInfo (48px) */}
      <GameInfo
        movesRemaining={game.movesRemaining}
        maxMoves={game.maxMoves}
        score={game.score}
        cascadeDepth={game.cascadeDepth}
        activeMutations={dayConfig.mutations}
        boardBombCountdown={game.bombCountdown}
        tally={game.endPhase === 'tally' || game.endPhase === 'done'}
      />
    </div>
  );
}
