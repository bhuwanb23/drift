/**
 * DRIFT — Grid (Phase 6 §6.3)
 * -----------------------------
 * Owns the two-tap selection machine (pure `nextSelection`, unit-tested
 * headlessly) and renders the board. Selection is a UI concern — the
 * engine never learns about it; only a completed adjacent pair fires
 * `onSwapAttempt` upward to useGame.
 *
 * Keys are tile `id`s (stable across swaps) so React MOVES tile
 * components instead of remounting them — that's what makes the swap
 * transform smooth. Empty (null) cells render same-size placeholders so
 * the grid never collapses mid-animation.
 */
import { useState } from 'react';
import type { CSSProperties } from 'react';
import type { Board, Position } from '@shared/types';
import { Tile } from './Tile';
import type { AnimationMap, FallVars } from '../hooks/useGame';

export interface GridProps {
  board: Board;
  animMap: AnimationMap;
  onSwapAttempt: (pos1: Position, pos2: Position) => void;
  disabled: boolean;
  /** Wider gap when mutations are active (more crowded = more breathing room). */
  activeMutationCount?: number;
  /** Extra class for the no-valid-moves scan wave. */
  scanning?: boolean;
  /** Keys flashing the frozen-denied red border. */
  denied?: Record<string, true>;
  /** Fogged-tap routing (§7.4): peek instead of selection. */
  onPeek?: (row: number, col: number) => void;
  /** Currently peeked cells ("row,col") — those taps select normally. */
  peekingKeys?: string[];
  /** Gravity fall variables per cell (Phase 7 §7.8). */
  fallMap?: Record<string, FallVars>;
}

/**
 * The selection state machine (§6.3) — pure so all four cases are
 * testable without a DOM:
 *  1. nothing selected      → select the tap
 *  2. same tile             → deselect
 *  3. orthogonally adjacent → fire swap, clear selection
 *  4. non-adjacent          → reselect the new tap (single-tap reselect)
 *
 * Exported from a component file for the headless ui-verify suite —
 * the react-refresh rule only cares about HMR, and this is test API.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function nextSelection(
  current: Position | null,
  tap: Position
): { select: Position | null; swap: [Position, Position] | null } {
  if (!current) return { select: tap, swap: null };
  if (current.row === tap.row && current.col === tap.col) {
    return { select: null, swap: null };
  }
  const adjacent =
    Math.abs(current.row - tap.row) + Math.abs(current.col - tap.col) === 1;
  if (adjacent) return { select: null, swap: [current, tap] };
  return { select: tap, swap: null };
}

const key = (pos: Position): string => `${pos.row},${pos.col}`;

export const Grid = ({
  board,
  animMap,
  onSwapAttempt,
  disabled,
  activeMutationCount = 0,
  scanning = false,
  denied = {},
  onPeek,
  peekingKeys = [],
  fallMap = {},
}: GridProps) => {
  const [selectedPos, setSelectedPos] = useState<Position | null>(null);
  // The live swap pair — Grid knows it (it fired the attempt) and uses it
  // to compute each tile's translate delta during swap-out.
  const [swapPair, setSwapPair] = useState<[Position, Position] | null>(null);

  // No effect needed to clear on disable: selection is cleared the
  // moment a swap attempt fires (nextSelection returns null), and
  // disable only ever follows an attempt — plus the rendered `selected`
  // prop is gated on !disabled below, so a stale value can never show.

  const peekSet = new Set(peekingKeys);

  const handleTap = (row: number, col: number): void => {
    if (disabled) return;
    const key = `${row},${col}`;
    // §7.4: a fogged tile that is NOT currently peeking peeks instead of
    // selecting. While peeking (visible) the tap runs the normal path —
    // re-tapping never restarts the peek timer.
    const tile = board.tiles[row]?.[col];
    if (tile?.fogged && !peekSet.has(key)) {
      onPeek?.(row, col);
      return;
    }
    const tap: Position = { row, col };
    const { select, swap } = nextSelection(selectedPos, tap);
    if (swap) {
      setSwapPair(swap);
      onSwapAttempt(swap[0], swap[1]);
    }
    setSelectedPos(select);
  };

  const gap = activeMutationCount > 0 ? 6 : 4;
  const gridStyle = { '--grid-gap': `${gap}px` } as CSSProperties;

  return (
    <div
      className={`grid${scanning ? ' is-scanning' : ''}`}
      role="grid"
      aria-label="Puzzle board"
      style={gridStyle}
    >
      {board.tiles.map((row, r) =>
        row.map((tile, c) => {
          const pos: Position = { row: r, col: c };
          const posKey = key(pos);
          if (!tile) {
            return <div key={`empty-${posKey}`} className="tile-empty" aria-hidden="true" />;
          }
          const animState = animMap[posKey] ?? 'idle';
          let swapDelta: { dc: number; dr: number } | undefined;
          if (swapPair && animState === 'swap-out') {
            const [a, b] = swapPair;
            if (a.row === r && a.col === c) swapDelta = { dc: b.col - a.col, dr: b.row - a.row };
            else if (b.row === r && b.col === c)
              swapDelta = { dc: a.col - b.col, dr: a.row - b.row };
          }
          return (
            <Tile
              key={tile.id}
              color={tile.color}
              selected={!disabled && selectedPos?.row === r && selectedPos?.col === c}
              matched={animState === 'match-explode'}
              fogged={tile.fogged}
              frozen={tile.frozen}
              isBomb={tile.isBomb}
              bombCountdown={tile.bombCountdown}
              isGhost={tile.isGhost}
              justFallen={tile.justFallen}
              row={r}
              col={c}
              onTap={handleTap}
              disabled={disabled}
              animState={animState}
              {...(swapDelta ? { swapDelta } : {})}
              scanDelayMs={c * 40}
              denied={denied[posKey] === true}
              {...(fallMap[posKey] ? { fall: fallMap[posKey] } : {})}
            />
          );
        })
      )}
    </div>
  );
};
