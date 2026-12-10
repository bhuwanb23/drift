/**
 * DRIFT — BoardGenerator (Phase 3 §3.2)
 * ---------------------------------------
 * One job: seed → valid starting board. "Valid" means:
 *   1. every tile color ∈ [0, colorCount)
 *   2. NO pre-existing matches anywhere (single pass, no re-rolls)
 *   3. at least one valid move exists (seed+1 retry, bounded)
 *   4. 100% deterministic from the seed
 *
 * Zero side effects: no Math.random, no Date.now, no console.
 */
import type { Board, TileColor, TileState } from '@shared/types';
import { findMatches, hasValidMoves } from './GameEngine';
import { SeededRandom } from './SeededRandom';

/**
 * Bounded seed+1 retries when a seed yields a board with no valid moves.
 * Probability ≈ 0 on 5×5/5-color; the cap exists so the engine can never
 * loop forever. (No console warning here — §3 non-negotiable #3 wins over
 * the deep dive's "log a warning": zero side effects.)
 */
const MAX_GENERATE_ATTEMPTS = 10;

/** Fresh tile with every mutation/animation flag at rest.
 *  `rng` is structural ({callCount}) so mutation hooks can pass their
 *  RngLike (the session prng) without importing SeededRandom. */
export function createTile(
  color: TileColor,
  row: number,
  col: number,
  rng: { readonly callCount: number }
): TileState {
  return {
    color,
    row,
    col,
    // Unique within a game session AND deterministic: position + PRNG call
    // index (deep dive's `tile-{row}-{col}-{day}` can't carry day inside a
    // pure function — callCount fills the same role). Survivors keep their
    // ids across falls so React keys follow tiles.
    id: `tile-${row}-${col}-${rng.callCount}`,
    fogged: false,
    frozen: false,
    isBomb: false,
    bombCountdown: 0,
    isGhost: false,
    ghostTrueColor: null,
    matched: false,
    selected: false,
    justFallen: false,
  };
}

/**
 * Generate a deterministic board for a seed.
 * On the (vanishingly rare) no-valid-moves board, retries with seed+1.
 */
export function generate(seed: number, gridSize: number, colorCount: number): Board {
  let attemptSeed = seed >>> 0;
  let board = buildBoard(attemptSeed, gridSize, colorCount);
  let attempts = 1;
  while (!hasValidMoves(board) && attempts < MAX_GENERATE_ATTEMPTS) {
    attemptSeed = (attemptSeed + 1) >>> 0;
    board = buildBoard(attemptSeed, gridSize, colorCount);
    attempts += 1;
  }
  return board;
}

/**
 * Row-by-row, left-to-right build with a forbidden-color list:
 * a color is forbidden when it would complete a horizontal (two tiles
 * immediately left) or vertical (two immediately above) 3-in-a-row.
 * Guarantees match-free boards in ONE pass — O(n²), no re-rolls.
 */
function buildBoard(seed: number, gridSize: number, colorCount: number): Board {
  const rng = new SeededRandom(seed);
  const tiles: TileState[][] = [];

  for (let row = 0; row < gridSize; row++) {
    const rowTiles: TileState[] = [];
    for (let col = 0; col < gridSize; col++) {
      const forbidden = new Set<TileColor>();

      // Two to the left → this color would complete a horizontal 3.
      const left1 = col >= 1 ? rowTiles[col - 1] : undefined;
      const left2 = col >= 2 ? rowTiles[col - 2] : undefined;
      if (left1 && left2 && left1.color === left2.color) forbidden.add(left1.color);

      // Two above → vertical 3.
      const up1 = row >= 1 ? (tiles[row - 1]?.[col] ?? undefined) : undefined;
      const up2 = row >= 2 ? (tiles[row - 2]?.[col] ?? undefined) : undefined;
      if (up1 && up2 && up1.color === up2.color) forbidden.add(up1.color);

      const allowed: TileColor[] = [];
      for (let c = 0; c < colorCount; c++) {
        const color = c as TileColor;
        if (!forbidden.has(color)) allowed.push(color);
      }
      // allowed is empty only in degenerate colorCount ≤ 2 boards; fall back
      // to any color (post-processing not needed for MVP's 5 colors).
      const color = allowed.length > 0 ? rng.pick(allowed) : rng.nextInt(0, colorCount - 1);
      rowTiles.push(createTile(color, row, col, rng));
    }
    tiles.push(rowTiles);
  }

  const board: Board = { tiles, size: gridSize };

  // Sanity: forbidden-list logic must never emit a match. If it does the
  // algorithm is broken — fail loudly rather than ship a corrupt day.
  if (findMatches(board).length > 0) {
    throw new Error('BoardGenerator invariant violated: pre-existing match on generated board');
  }
  return board;
}
