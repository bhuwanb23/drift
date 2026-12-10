/**
 * DRIFT — Gravity (Phase 7 §7.7)
 * ================================
 * Logically identical to base fill (survivors pack down, new tiles spawn
 * on top) — Gravity's contribution is FALL INSTRUCTIONS for the UI:
 * per-tile {fromRow, toRow, isNew, columnIndex} so the client can run
 * distance-proportional falls with column stagger and a landing bounce.
 *
 * Returns skipBaseFill: true → the engine must NOT run fillGaps (or
 * tiles would fall twice). Consumes the SESSION rng (passed by the
 * runner) with the same call pattern as fillGaps → determinism holds.
 * renderOverlay: null — the effect is entirely tile animation; the
 * Header pill (⬇️ Gravity) is the persistent indicator.
 */
import { COLORS_COUNT } from '@shared/constants';
import type {
  AfterMatchResult,
  Board,
  FallData,
  Mutation,
  RngLike,
  TileState,
} from '@shared/types';
import { createTile } from '../BoardGenerator';

// Local tileAt — avoids importing GameEngine (keeps the mutation module
// free of engine cycles; identical semantics: bounds + null safe).
const tileAt = (board: Board, row: number, col: number): TileState | null =>
  board.tiles[row]?.[col] ?? null;

export const gravityMutation: Mutation = {
  id: 'gravity',

  onAfterMatch(board, _matches, rng: RngLike): AfterMatchResult {
    const size = board.size;
    const newTiles: (TileState | null)[][] = board.tiles.map((row) => [...row]);
    const fallData: FallData = {};

    for (let col = 0; col < size; col++) {
      // Survivors top → bottom, remembering where each one came from.
      const survivors: { tile: TileState; fromRow: number }[] = [];
      for (let row = 0; row < size; row++) {
        const t = tileAt(board, row, col);
        if (t) survivors.push({ tile: t, fromRow: row });
      }
      const gaps = size - survivors.length;

      // New tiles occupy the top `gaps` rows (mirrors fillGaps order and
      // rng call pattern: nextInt for color, then createTile for id).
      const column: { tile: TileState; fromRow: number; isNew: boolean }[] = [];
      for (let i = 0; i < gaps; i++) {
        const color = rng.nextInt(0, COLORS_COUNT - 1);
        column.push({ tile: createTile(color, i, col, rng), fromRow: -1, isNew: true });
      }
      for (const s of survivors) column.push({ tile: s.tile, fromRow: s.fromRow, isNew: false });

      for (let row = 0; row < size; row++) {
        const slot = column[row];
        const targetRow = newTiles[row];
        if (!targetRow) continue;
        if (!slot) {
          targetRow[col] = null;
          continue;
        }
        targetRow[col] = { ...slot.tile, row, col };
        fallData[slot.tile.id] = {
          fromRow: slot.fromRow,
          toRow: row,
          isNew: slot.isNew,
          columnIndex: col,
        };
      }
    }

    return {
      board: { size, tiles: newTiles },
      skipBaseFill: true,
      fallData,
    };
  },

  renderOverlay() {
    return null; // animation lives on the tiles, not an overlay layer
  },
};
