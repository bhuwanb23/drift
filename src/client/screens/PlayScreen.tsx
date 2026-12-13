/**
 * DRIFT — PlayScreen
 * --------------------
 * The live game screen (board + HUD), split out of App (which had grown
 * into a single 760-line file). MODULE-LEVEL components on purpose:
 * defining them inside App would create a new component type every
 * render and remount the engine.
 *
 * useGame lives here: the whole pipeline, board, and info bar flow from
 * one snapshot.
 */
import { useMemo } from 'react';
import type { DayConfig, GameResult } from '@shared/types';
import type { MoveRecord } from '../engine/GameEngine';
import { useGame } from '../hooks/useGame';
import type { ScorePopup as ScorePopupData } from '../hooks/useGame';
import { Grid } from '../components/Grid';
import { GameInfo } from '../components/GameInfo';
import { MutationOverlay } from '../components/MutationOverlay';

/** 25 pulsing cells while the day config loads. */
export const SkeletonBoard = () => (
  <div className="board" aria-hidden="true">
    {Array.from({ length: 25 }, (_, i) => (
      <div key={i} className="skeleton-tile" style={{ animationDelay: `${(i % 5) * 60}ms` }} />
    ))}
  </div>
);

/** Floating "+120" score popup — 800ms, owned by useGame's snapshot.
 *  Negative amounts (bomb −100, §7.10) render red with a real minus. */
export const ScorePopup = ({ popup, size }: { popup: ScorePopupData; size: number }) => (
  <span
    className={`score-popup${popup.amount < 0 ? ' score-popup-negative' : ''}`}
    style={{
      left: `${((popup.position.col + 0.5) / size) * 100}%`,
      top: `${((popup.position.row + 0.5) / size) * 100}%`,
    }}
    aria-hidden="true"
  >
    {popup.amount > 0 ? `+${popup.amount}` : popup.amount}
  </span>
);

export interface PlayScreenProps {
  dayConfig: DayConfig;
  submitting: boolean;
  submitFailed: boolean;
  pendingResult: GameResult | null;
  onRetry: () => void;
  onGameOver: (result: GameResult, history: MoveRecord[]) => void;
}

export const PlayScreen = ({
  dayConfig,
  submitting,
  submitFailed,
  pendingResult,
  onRetry,
  onGameOver,
}: PlayScreenProps) => {
  const { snapshot, makeMove, peekTile } = useGame(dayConfig, onGameOver);

  const boardBombCountdown = useMemo(() => {
    let min: number | null = null;
    for (const row of snapshot.board.tiles) {
      for (const t of row) {
        if (t?.isBomb && t.bombCountdown > 0)
          min = min === null ? t.bombCountdown : Math.min(min, t.bombCountdown);
      }
    }
    return min;
  }, [snapshot.board]);

  const locked = snapshot.gridDisabled || submitting || submitFailed;

  return (
    <>
      <main className={`game-zone${snapshot.shaking ? ' is-shaking' : ''}`}>
        <div className="board-frame">
          <Grid
            board={snapshot.board}
            animMap={snapshot.animMap}
            onSwapAttempt={makeMove}
            disabled={locked}
            activeMutationCount={dayConfig.activeMutations.length}
            scanning={snapshot.scanning}
            denied={snapshot.denied}
            onPeek={peekTile}
            peekingKeys={snapshot.peekingKeys}
            fallMap={snapshot.fallMap}
          />
          <MutationOverlay
            overlays={snapshot.overlayDefinitions}
            detonating={snapshot.detonating}
            gridSize={snapshot.board.size}
          />
          {snapshot.scorePopups.map((p) => (
            <ScorePopup key={p.id} popup={p} size={snapshot.board.size} />
          ))}
        </div>

        {submitting && !submitFailed ? (
          <div className="board-overlay" role="status">
            <div className="spinner" />
            <span style={{ fontWeight: 700 }}>Submitting…</span>
          </div>
        ) : null}
        {submitting && submitFailed ? (
          <div className="board-overlay" role="alert">
            <span style={{ color: 'var(--drift-danger)', fontSize: 13.5, textAlign: 'center' }}>
              Score not sent — check your connection. Your{' '}
              <strong className="num">{pendingResult?.score}</strong> is safe.
            </span>
            <button
              type="button"
              className="primary-btn"
              style={{ minHeight: 46 }}
              onClick={onRetry}
            >
              Retry submission
            </button>
          </div>
        ) : null}
      </main>

      <footer className="app-footer">
        <GameInfo
          movesRemaining={snapshot.movesRemaining}
          score={snapshot.score}
          combo={snapshot.combo}
          activeMutations={dayConfig.activeMutations}
          boardBombCountdown={boardBombCountdown}
          tally={snapshot.tally}
        />
      </footer>
    </>
  );
};
