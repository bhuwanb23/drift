import { useCallback, useMemo, useState } from 'react';
import type { AnimationMap, Board, Position, TileState } from '../../shared/types';
import Tile from './Tile';

export interface GridProps {
  board: Board;
  /** "row,col" → animState, owned by the animation orchestrator in useGame */
  animatingPositions: AnimationMap;
  /** Fired when a second, adjacent tile completes a swap gesture */
  onSwapAttempt: (a: Position, b: Position) => void;
  /** Optional: every raw tap bubbles up (sound, analytics…) */
  onTileTap?: (row: number, col: number) => void;
  disabled: boolean;
  /** number of active mutations — widens the gap to let busy boards breathe */
  mutationCount?: number;
}

interface Placed {
  tile: TileState;
  row: number;
  col: number;
}

export default function Grid({
  board,
  animatingPositions,
  onSwapAttempt,
  onTileTap,
  disabled,
  mutationCount = 0,
}: GridProps) {
  // Selection is a pure UI concern → lives here, never in the engine or useGame
  const [selectedPos, setSelectedPos] = useState<Position | null>(null);

  // Clear selection the moment the grid gets disabled (cascade / submission)
  const [prevDisabled, setPrevDisabled] = useState(disabled);
  if (prevDisabled !== disabled) {
    setPrevDisabled(disabled);
    if (disabled) setSelectedPos(null);
  }

  const handleTap = useCallback(
    (row: number, col: number) => {
      if (disabled) return;
      onTileTap?.(row, col);
      const tapPos: Position = { row, col };

      // Case 1 — nothing selected
      if (!selectedPos) {
        setSelectedPos(tapPos);
        return;
      }
      // Case 2 — same tile again → deselect
      if (selectedPos.row === row && selectedPos.col === col) {
        setSelectedPos(null);
        return;
      }
      // Case 3 — orthogonal neighbour → attempt swap, always clear selection
      if (Math.abs(selectedPos.row - row) + Math.abs(selectedPos.col - col) === 1) {
        const first = selectedPos;
        setSelectedPos(null);
        onSwapAttempt(first, tapPos);
        return;
      }
      // Case 4 — non-adjacent → the new tap becomes the selection
      setSelectedPos(tapPos);
    },
    [disabled, selectedPos, onTileTap, onSwapAttempt],
  );

  // Keys are tile.id (NOT position). Sorting by id keeps DOM order stable, so tiles are never
  // re-inserted (which would restart CSS animations) — they simply glide to new coordinates.
  const placed = useMemo<Placed[]>(() => {
    const list: Placed[] = [];
    board.tiles.forEach((rowTiles, row) =>
      rowTiles.forEach((tile, col) => {
        if (tile) list.push({ tile, row, col });
      }),
    );
    return list.sort((a, b) => (a.tile.id < b.tile.id ? -1 : a.tile.id > b.tile.id ? 1 : 0));
  }, [board]);

  const gap = mutationCount >= 3 ? 6 : mutationCount >= 1 ? 5 : 4;
  const n = board.size;

  return (
    <div
      className="board"
      role="group"
      aria-label="Game board"
      style={{ '--gap': `${gap}px` } as React.CSSProperties}
    >
      {/* Sockets double as the "empty placeholder" for cleared cells so the grid never collapses */}
      <div aria-hidden="true">
        {Array.from({ length: n * n }, (_, i) => {
          const row = Math.floor(i / n);
          const col = i % n;
          return (
            <div
              key={i}
              className="socket"
              data-empty={board.tiles[row][col] ? undefined : 'true'}
              style={{ '--row': row, '--col': col } as React.CSSProperties}
            />
          );
        })}
      </div>

      {placed.map(({ tile, row, col }) => {
        const key = `${row},${col}`;
        const mapped = animatingPositions[key] ?? 'idle';
        const isSelected = !!selectedPos && selectedPos.row === row && selectedPos.col === col;
        const animState = mapped === 'idle' && isSelected ? 'selected' : mapped;
        return (
          <Tile
            key={tile.id}
            color={tile.displayColor}
            selected={isSelected}
            matched={mapped === 'match-explode'}
            fogged={tile.fogged}
            frozen={tile.frozen}
            isBomb={tile.isBomb}
            bombCountdown={tile.bombCountdown}
            isGhost={tile.isGhost}
            justFallen={mapped === 'fall-in' || mapped === 'spawn'}
            row={row}
            col={col}
            onTap={handleTap}
            disabled={disabled}
            animState={animState}
          />
        );
      })}
    </div>
  );
}
