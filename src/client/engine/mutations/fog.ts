/**
 * DRIFT — Fog of War (Phase 7 §7.5)
 * ===================================
 * 3 tiles hidden at generation. Colors are NOT cleared — fog is a
 * visual/interaction constraint only; the client hides `color` while
 * `fogged === true` and reveals the value that was always there on peek.
 *
 * Fog never regenerates: matched fogged tiles leave for good (their
 * replacements spawn unfogged), so the fog count only decreases.
 * No hooks beyond onBoardGenerated + renderOverlay.
 *
 * Note: the runner already applies MUTATION_SEED_OFFSETS.fog (100) —
 * this module uses the seed exactly as given (no second offset).
 */
import { FOG_TILE_COUNT } from '@shared/constants';
import type { Board, Mutation, OverlayDefinition, Position } from '@shared/types';
import { SeededRandom } from '../SeededRandom';

const allPositions = (board: Board): Position[] => {
  const positions: Position[] = [];
  for (let row = 0; row < board.size; row++) {
    for (let col = 0; col < board.size; col++) positions.push({ row, col });
  }
  return positions;
};

export const fogMutation: Mutation = {
  id: 'fog',

  onBoardGenerated(board, seed) {
    const rng = new SeededRandom(seed);
    const picked = rng.pickN(allPositions(board), FOG_TILE_COUNT);
    const tiles = board.tiles.map((row) => row.map((t) => (t ? { ...t } : t)));
    for (const p of picked) {
      const tile = tiles[p.row]?.[p.col];
      if (tile) {
        // Color untouched — fog hides it, never replaces it.
        tiles[p.row]![p.col] = { ...tile, fogged: true };
      }
    }
    return { size: board.size, tiles };
  },

  renderOverlay(board) {
    const tiles: Position[] = [];
    for (let row = 0; row < board.size; row++) {
      for (let col = 0; col < board.size; col++) {
        if (board.tiles[row]?.[col]?.fogged) tiles.push({ row, col });
      }
    }
    const def: OverlayDefinition = {
      mutationId: 'fog',
      type: 'per-tile',
      tiles,
      // Client state (peeking) is merged in by useGame before rendering.
      data: { peekingPositions: [] as string[] },
    };
    return def;
  },
};
