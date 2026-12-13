import { mulberry32 } from './rng';
import {
  TILE_COLOR_LIST,
  type Board,
  type CascadeRound,
  type DayConfig,
  type GameOverReason,
  type GameResult,
  type InvalidReason,
  type MatchResult,
  type MoveAttemptResult,
  type MutationId,
  type MutationMeta,
  type Position,
  type TileColor,
  type TileState,
} from './types';

export const BOARD_SIZE = 5;
export const BOMB_START = 9;
const MAX_ROUNDS = 12;
const CASCADE_MULTIPLIER = 1.5;
const BOMB_DEFUSE_BONUS = 300;

const FROZEN_COUNT = 4;
const FOG_COUNT = 6;
const GHOST_COUNT = 3;

export const posKey = (p: Position) => `${p.row},${p.col}`;

const inBounds = (p: Position, n: number) => p.row >= 0 && p.row < n && p.col >= 0 && p.col < n;

export function cloneBoard(board: Board): Board {
  return { size: board.size, tiles: board.tiles.map((r) => r.slice()) };
}

export function swapTiles(board: Board, a: Position, b: Position): Board {
  const next = cloneBoard(board);
  const tmp = next.tiles[a.row][a.col];
  next.tiles[a.row][a.col] = next.tiles[b.row][b.col];
  next.tiles[b.row][b.col] = tmp;
  return next;
}

/** Finds every run of ≥3 same-colour tiles. An L/T shape yields two MatchResults sharing a tile. */
export function findMatches(board: Board): MatchResult[] {
  const n = board.size;
  const results: MatchResult[] = [];

  for (let r = 0; r < n; r++) {
    let c = 0;
    while (c < n) {
      const t = board.tiles[r][c];
      if (!t) {
        c++;
        continue;
      }
      let end = c + 1;
      while (end < n && board.tiles[r][end]?.color === t.color) end++;
      if (end - c >= 3) {
        const positions: Position[] = [];
        for (let k = c; k < end; k++) positions.push({ row: r, col: k });
        results.push({ color: t.color, direction: 'horizontal', positions, length: end - c });
      }
      c = end;
    }
  }

  for (let c = 0; c < n; c++) {
    let r = 0;
    while (r < n) {
      const t = board.tiles[r][c];
      if (!t) {
        r++;
        continue;
      }
      let end = r + 1;
      while (end < n && board.tiles[end][c]?.color === t.color) end++;
      if (end - r >= 3) {
        const positions: Position[] = [];
        for (let k = r; k < end; k++) positions.push({ row: k, col: c });
        results.push({ color: t.color, direction: 'vertical', positions, length: end - r });
      }
      r = end;
    }
  }

  return results;
}

export function scoreForLength(len: number): number {
  if (len >= 5) return 500;
  if (len === 4) return 250;
  return 100;
}

/** Is there at least one legal (non-frozen, match-producing) swap? */
export function hasValidMoves(board: Board): boolean {
  const n = board.size;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const a = board.tiles[r][c];
      if (!a) continue;
      for (const [dr, dc] of [
        [0, 1],
        [1, 0],
      ]) {
        const pr = r + dr;
        const pc = c + dc;
        if (pr >= n || pc >= n) continue;
        const b = board.tiles[pr][pc];
        if (!b || a.frozen || b.frozen) continue;
        const swapped = swapTiles(board, { row: r, col: c }, { row: pr, col: pc });
        if (findMatches(swapped).length > 0) return true;
      }
    }
  }
  return false;
}

/** Smallest countdown among bomb tiles on the board, or null when none. */
export function getBombCountdown(board: Board): number | null {
  let min: number | null = null;
  for (const row of board.tiles) {
    for (const t of row) {
      if (t?.isBomb && (min === null || t.bombCountdown < min)) min = t.bombCountdown;
    }
  }
  return min;
}

function tickBomb(board: Board): { board: Board; exploded: boolean } {
  const next = cloneBoard(board);
  let exploded = false;
  for (let r = 0; r < next.size; r++) {
    for (let c = 0; c < next.size; c++) {
      const t = next.tiles[r][c];
      if (t?.isBomb) {
        const cd = Math.max(0, t.bombCountdown - 1);
        next.tiles[r][c] = { ...t, bombCountdown: cd };
        if (cd <= 0) exploded = true;
      }
    }
  }
  return { board: next, exploded };
}

// ─────────────────────────────────────────────────────────────

export class GameState {
  private readonly rng: () => number;
  private readonly mutationIds: MutationId[];
  private board: Board;
  private score = 0;
  private movesRemaining: number;
  private movesUsed = 0;
  private spawnCounter = 0;
  private bestCombo = 0;
  private totalMatches = 0;
  private over = false;
  private overReason: GameOverReason | undefined;

  constructor(
    private readonly config: DayConfig,
    mutations: MutationMeta[],
  ) {
    this.rng = mulberry32(config.seed);
    this.mutationIds = mutations.map((m) => m.id);
    this.movesRemaining = config.maxMoves;
    this.board = this.generateInitialBoard();
  }

  // ── Queries ────────────────────────────────────────────────
  getBoard(): Board {
    return this.board;
  }
  getScore(): number {
    return this.score;
  }
  getMovesRemaining(): number {
    return this.movesRemaining;
  }
  isOver(): boolean {
    return this.over;
  }

  getResult(): GameResult {
    return {
      dayNumber: this.config.dayNumber,
      score: this.score,
      movesUsed: this.movesUsed,
      maxMoves: this.config.maxMoves,
      bestCombo: this.bestCombo,
      totalMatches: this.totalMatches,
      gameOverReason: this.overReason ?? 'no_moves_left',
      mutations: [...this.mutationIds],
      finalBoard: this.board.tiles.map((row) => row.map((t) => (t ? t.color : 'RED'))),
    };
  }

  // ── Generation ─────────────────────────────────────────────
  private has(id: MutationId): boolean {
    return this.mutationIds.includes(id);
  }

  private pickColor(exclude?: TileColor): TileColor {
    for (;;) {
      const c = TILE_COLOR_LIST[Math.floor(this.rng() * TILE_COLOR_LIST.length)];
      if (c !== exclude) return c;
    }
  }

  private makeTile(id: string, color: TileColor): TileState {
    return {
      id,
      color,
      displayColor: color,
      frozen: false,
      fogged: false,
      isBomb: false,
      bombCountdown: 0,
      isGhost: false,
    };
  }

  private generateInitialBoard(): Board {
    const n = BOARD_SIZE;
    let board: Board | null = null;

    for (let attempt = 0; attempt < 80; attempt++) {
      const tiles: (TileState | null)[][] = Array.from({ length: n }, () => Array<TileState | null>(n).fill(null));

      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          let color: TileColor;
          let guard = 0;
          do {
            color = this.pickColor();
            guard++;
          } while (guard < 40 && this.wouldMatch(tiles, r, c, color));
          tiles[r][c] = this.makeTile(`tile-${r}-${c}-${this.config.dayNumber}`, color);
        }
      }

      // Seeded shuffle of all positions, then hand them out to mutations (disjoint sets)
      const all: Position[] = [];
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) all.push({ row: r, col: c });
      for (let i = all.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng() * (i + 1));
        [all[i], all[j]] = [all[j], all[i]];
      }
      let cursor = 0;
      const take = (count: number) => all.slice(cursor, (cursor += count));
      const patch = (p: Position, fn: (t: TileState) => TileState) => {
        const t = tiles[p.row][p.col];
        if (t) tiles[p.row][p.col] = fn(t);
      };

      if (this.has('TIME_BOMB'))
        take(1).forEach((p) => patch(p, (t) => ({ ...t, isBomb: true, bombCountdown: BOMB_START })));
      if (this.has('FROZEN')) take(FROZEN_COUNT).forEach((p) => patch(p, (t) => ({ ...t, frozen: true })));
      if (this.has('FOG_OF_WAR')) take(FOG_COUNT).forEach((p) => patch(p, (t) => ({ ...t, fogged: true })));
      if (this.has('GHOST'))
        take(GHOST_COUNT).forEach((p) => patch(p, (t) => ({ ...t, isGhost: true, displayColor: this.pickColor(t.color) })));

      board = { size: n, tiles };
      if (hasValidMoves(board)) break;
    }
    return board as Board;
  }

  private wouldMatch(tiles: (TileState | null)[][], r: number, c: number, color: TileColor): boolean {
    if (c >= 2 && tiles[r][c - 1]?.color === color && tiles[r][c - 2]?.color === color) return true;
    if (r >= 2 && tiles[r - 1][c]?.color === color && tiles[r - 2][c]?.color === color) return true;
    return false;
  }

  private spawnTile(): TileState {
    const color = this.pickColor();
    let tile = this.makeTile(`tile-s${this.spawnCounter++}-${this.config.dayNumber}`, color);
    if (this.has('FOG_OF_WAR') && this.rng() < 0.08) tile = { ...tile, fogged: true };
    if (this.has('GHOST') && this.rng() < 0.06) tile = { ...tile, isGhost: true, displayColor: this.pickColor(color) };
    if (this.has('FROZEN') && this.rng() < 0.05) tile = { ...tile, frozen: true };
    return tile;
  }

  private applyGravityAndFill(board: Board): { board: Board; fallen: Position[]; spawned: Position[] } {
    const n = board.size;
    const tiles = board.tiles.map((r) => r.slice());
    const fallen: Position[] = [];
    const spawned: Position[] = [];

    for (let c = 0; c < n; c++) {
      const survivors: { tile: TileState; from: number }[] = [];
      for (let r = n - 1; r >= 0; r--) {
        const t = tiles[r][c];
        if (t) survivors.push({ tile: t, from: r });
      }
      for (let i = 0; i < n; i++) {
        const row = n - 1 - i;
        if (i < survivors.length) {
          tiles[row][c] = survivors[i].tile;
          if (row !== survivors[i].from) fallen.push({ row, col: c });
        } else {
          tiles[row][c] = this.spawnTile();
          spawned.push({ row, col: c });
        }
      }
    }
    return { board: { size: n, tiles }, fallen, spawned };
  }

  // ── The one action ─────────────────────────────────────────
  private invalid(reason: InvalidReason, a: Position, b: Position, consumed = false): MoveAttemptResult {
    let board = this.board;
    let exploded = false;
    if (consumed) {
      this.movesRemaining = Math.max(0, this.movesRemaining - 1);
      this.movesUsed++;
      const ticked = tickBomb(board);
      board = ticked.board;
      exploded = ticked.exploded;
      this.board = board;
    }
    const over = consumed ? this.checkGameOver(exploded) : null;
    return {
      valid: false,
      reason,
      moveConsumed: consumed,
      swapped: [a, b],
      boardAfterSwap: null,
      matchesFound: [],
      allMatches: [],
      cascadeDepth: 0,
      rounds: [],
      scoreGained: 0,
      newScore: this.score,
      newBoard: board,
      movesRemaining: this.movesRemaining,
      isGameOver: this.over,
      gameOverReason: over ?? this.overReason,
    };
  }

  private checkGameOver(bombExploded: boolean): GameOverReason | null {
    let reason: GameOverReason | null = null;
    if (bombExploded) reason = 'bomb_exploded';
    else if (this.movesRemaining <= 0) reason = 'no_moves_left';
    else if (!hasValidMoves(this.board)) reason = 'no_valid_moves';
    if (reason) {
      this.over = true;
      this.overReason = reason;
    }
    return reason;
  }

  makeMove(a: Position, b: Position): MoveAttemptResult {
    const n = this.board.size;
    if (this.over) return this.invalid('game_over', a, b);
    if (!inBounds(a, n) || !inBounds(b, n)) return this.invalid('out_of_bounds', a, b);
    if (Math.abs(a.row - b.row) + Math.abs(a.col - b.col) !== 1) return this.invalid('not_adjacent', a, b);

    const ta = this.board.tiles[a.row][a.col];
    const tb = this.board.tiles[b.row][b.col];
    if (!ta || !tb) return this.invalid('out_of_bounds', a, b);

    // Frozen tiles can't move — but the attempt still costs a move
    if (ta.frozen || tb.frozen) return this.invalid('frozen', a, b, true);

    const boardAfterSwap = swapTiles(this.board, a, b);
    let matches = findMatches(boardAfterSwap);
    if (matches.length === 0) return this.invalid('no_match', a, b);

    // ── Valid move: resolve every round ──
    this.movesRemaining--;
    this.movesUsed++;

    const rounds: CascadeRound[] = [];
    let current = boardAfterSwap;
    let total = 0;
    let roundIdx = 0;

    while (matches.length > 0 && roundIdx < MAX_ROUNDS) {
      const clearedMap = new Map<string, Position>();
      matches.forEach((m) => m.positions.forEach((p) => clearedMap.set(posKey(p), p)));
      const cleared = [...clearedMap.values()];

      const multiplier = roundIdx === 0 ? 1 : CASCADE_MULTIPLIER;
      let roundScore = Math.round(matches.reduce((s, m) => s + scoreForLength(m.length), 0) * multiplier);

      if (cleared.some((p) => current.tiles[p.row][p.col]?.isBomb)) roundScore += BOMB_DEFUSE_BONUS;

      const afterClear = cloneBoard(current);
      cleared.forEach((p) => {
        afterClear.tiles[p.row][p.col] = null;
      });
      const filled = this.applyGravityAndFill(afterClear);

      rounds.push({
        index: roundIdx,
        matches,
        cleared,
        scoreGained: roundScore,
        multiplier,
        boardBeforeClear: current,
        boardAfterClear: afterClear,
        boardAfterFill: filled.board,
        fallen: filled.fallen,
        spawned: filled.spawned,
      });

      this.totalMatches += matches.length;
      total += roundScore;
      current = filled.board;
      matches = findMatches(current);
      roundIdx++;
    }

    const ticked = tickBomb(current);
    this.board = ticked.board;
    this.score += total;
    this.bestCombo = Math.max(this.bestCombo, rounds.length);

    const reason = this.checkGameOver(ticked.exploded);

    return {
      valid: true,
      moveConsumed: true,
      swapped: [a, b],
      boardAfterSwap,
      matchesFound: rounds[0].matches,
      allMatches: rounds.map((r) => r.matches),
      cascadeDepth: rounds.length - 1,
      rounds,
      scoreGained: total,
      newScore: this.score,
      newBoard: this.board,
      movesRemaining: this.movesRemaining,
      isGameOver: this.over,
      gameOverReason: reason ?? undefined,
    };
  }
}
