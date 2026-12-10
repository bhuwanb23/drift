/**
 * DRIFT — Time Bomb (Phase 7 §7.9)
 * ==================================
 * One tile secretly carries a bomb: visible 💣 + countdown (5). Match the
 * bomb tile in time → defused (normal score, no penalty). Let it hit 0 →
 * detonation: bomb + orthogonal non-null neighbors destroyed WITHOUT
 * scoring, −BOMB_PENALTY_POINTS, gaps filled by the engine's post-move
 * fill pass. Detonation does NOT end the game (§7.9 confirmed).
 *
 * Deterministic + stateless: countdown lives on TileState; detonation
 * targets are returned via the onMoveEnd result (no cross-hook state).
 * Note: the runner applies MUTATION_SEED_OFFSETS.timebomb (400) — this
 * module uses the seed as given.
 */
import { BOMB_INITIAL_COUNTDOWN, BOMB_PENALTY_POINTS } from '@shared/constants';
import type { Board, Mutation, OverlayDefinition, Position, TileState } from '@shared/types';
import { SeededRandom } from '../SeededRandom';

const allPositions = (board: Board): Position[] => {
  const positions: Position[] = [];
  for (let row = 0; row < board.size; row++) {
    for (let col = 0; col < board.size; col++) positions.push({ row, col });
  }
  return positions;
};

/** The live bomb (countdown > 0). Defused/detonated bombs vanish. */
const findBomb = (board: Board): { row: number; col: number; tile: TileState } | null => {
  for (let row = 0; row < board.size; row++) {
    for (let col = 0; col < board.size; col++) {
      const tile = board.tiles[row]?.[col];
      if (tile?.isBomb && tile.bombCountdown > 0) return { row, col, tile };
    }
  }
  return null;
};

const withTile = (board: Board, pos: Position, patch: Partial<TileState>): Board => {
  const tiles = board.tiles.map((row) => row.map((t) => (t ? { ...t } : t)));
  const existing = tiles[pos.row]?.[pos.col];
  if (existing) tiles[pos.row]![pos.col] = { ...existing, ...patch };
  return { size: board.size, tiles };
};

export const timebombMutation: Mutation = {
  id: 'timebomb',

  onBoardGenerated(board, seed) {
    const rng = new SeededRandom(seed);
    const pos = rng.pick(allPositions(board));
    return withTile(board, pos, {
      isBomb: true,
      bombCountdown: BOMB_INITIAL_COUNTDOWN,
    });
  },

  onMoveEnd(board) {
    const bomb = findBomb(board);
    // Defused (matched this move) or already detonated → nothing to tick.
    if (!bomb) return { board };

    const next = bomb.tile.bombCountdown - 1;
    if (next > 0) {
      const ticked: Position = { row: bomb.row, col: bomb.col };
      return { board: withTile(board, ticked, { bombCountdown: next }), ticked };
    }

    // Detonate: bomb + orthogonally adjacent NON-NULL tiles (≤5 total).
    const targets: Position[] = [{ row: bomb.row, col: bomb.col }];
    const neighbors: Position[] = [
      { row: bomb.row - 1, col: bomb.col },
      { row: bomb.row + 1, col: bomb.col },
      { row: bomb.row, col: bomb.col - 1 },
      { row: bomb.row, col: bomb.col + 1 },
    ];
    for (const n of neighbors) {
      if (board.tiles[n.row]?.[n.col]) targets.push(n);
    }

    const tiles = board.tiles.map((row) => row.map((t) => (t ? { ...t } : t)));
    for (const p of targets) {
      if (tiles[p.row]?.[p.col]) tiles[p.row]![p.col] = null;
    }
    return {
      board: { size: board.size, tiles },
      boardGapsCreated: true,
      scoreDelta: -BOMB_PENALTY_POINTS,
      detonated: targets,
    };
  },

  renderOverlay(board) {
    const bomb = findBomb(board);
    if (!bomb) return null; // defused or detonated — nothing to draw
    const def: OverlayDefinition = {
      mutationId: 'timebomb',
      type: 'per-tile',
      tiles: [{ row: bomb.row, col: bomb.col }],
      // detonating is driven by the engine's detonate step in useGame —
      // this stateless hook can only see the resting board.
      data: { countdown: bomb.tile.bombCountdown, detonating: false },
    };
    return def;
  },
};
