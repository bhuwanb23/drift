/**
 * DRIFT — GameEngine (Phase 3 §3.3–3.10)
 * ----------------------------------------
 * The single source of truth for valid game state. Three non-negotiables:
 *
 *   1. DETERMINISM — no Math.random, no Date.now, ever. All randomness
 *      flows through the session's SeededRandom.
 *   2. IMMUTABILITY — every Board-in → Board-out function returns a NEW
 *      board (see updateTileAt). Inputs are never mutated.
 *   3. ZERO SIDE EFFECTS — no console, no DOM, no I/O. Pure functions only.
 *
 * Mutation hooks (§3.9 Steps 2/4/5/6/8/10) are invoked by GameState in the
 * deep-dive order; the standalone functions below stay hook-free so they can
 * be verified in isolation. Mutation modules arrive in Phase 7.
 */
import {
  COLORS_COUNT,
  COMBO_MULTIPLIER,
  GRID_SIZE,
  MAX_MOVES,
  MOVES_BONUS,
  POINTS_MATCH_3,
  POINTS_MATCH_4,
  POINTS_MATCH_5,
} from '@shared/constants';
import type {
  Board,
  DayConfig,
  GameResult,
  MatchResult,
  Mutation,
  Position,
  ScoreBreakdown,
  TileColor,
  TileState,
} from '@shared/types';
import { createTile, generate } from './BoardGenerator';
import { SeededRandom } from './SeededRandom';

// ── Result / record types (deep dive allows engine-local definitions) ──

/** Why a swap was rejected. `frozen` swaps still consume a move. */
export type SwapInvalidReason =
  | 'out_of_bounds'
  | 'not_adjacent'
  | 'empty_tile'
  | 'frozen'
  | 'no_match';

export type GameOverReason = 'no_moves_remaining' | 'no_valid_moves' | 'bomb_detonated';

export interface SwapResult {
  valid: boolean;
  /** Swapped board on success; the ORIGINAL board on any rejection. */
  board: Board;
  matches: MatchResult[];
  reason?: SwapInvalidReason;
}

export interface CascadeResult {
  finalBoard: Board;
  /**
   * Rounds found BY THIS FUNCTION only. Per §3.9, the caller prepends the
   * initial (pre-cascade) round: assembled = [initial?, ...allMatches].
   * Every round here is cascade-caused → isCombo: true.
   */
  allMatches: MatchResult[][];
  /** Cascade rounds executed (0 = none). Excludes the initial match round. */
  cascadeDepth: number;
}

export interface ScoreCalculation {
  score: number;
  breakdown: ScoreBreakdown;
}

export interface MoveRecord {
  moveNumber: number;
  pos1: Position;
  pos2: Position;
  valid: boolean;
  matchesFound: MatchResult[][];
  scoreGained: number;
  /** References are safe — boards are immutable snapshots. */
  boardBefore: Board;
  boardAfter: Board;
  /** Rejection reason for invalid moves (§3.9 Step 2: `{valid:false, reason:"frozen"}`). */
  reason?: string;
}

/** What the React UI receives after every attempted move (§3.9). */
export interface MoveAttemptResult {
  valid: boolean;
  scoreGained: number;
  newBoard: Board;
  matchesFound: MatchResult[][];
  cascadeDepth: number;
  isGameOver: boolean;
  gameOverReason?: GameOverReason;
  newScore: number;
  movesRemaining: number;
  scoreBreakdown: ScoreBreakdown;
  /** Rejection reason for UI feedback ("no_match", "frozen", "game_over", …). */
  reason?: string;
}

/** Hard cap on cascade rounds per move — hypothetical mutation-bug guard (§3.7). */
const MAX_CASCADE_DEPTH = 20;

// ── Small immutable helpers ───────────────────────────────────────────

/** Safe tile read: out-of-range indices and empty cells both yield null. */
export function tileAt(board: Board, row: number, col: number): TileState | null {
  return board.tiles[row]?.[col] ?? null;
}

/**
 * The golden-rule helper: returns a NEW board with one tile patched.
 * Never mutates the input — new tile object, new row array, new tiles array.
 */
export function updateTileAt(
  board: Board,
  row: number,
  col: number,
  patch: Partial<TileState>
): Board {
  const existing = tileAt(board, row, col);
  if (!existing) throw new Error(`updateTileAt: no tile at (${row}, ${col})`);
  const newTiles = board.tiles.map((r) => [...r]);
  const targetRow = newTiles[row];
  if (!targetRow) throw new Error(`updateTileAt: row ${row} out of bounds`);
  targetRow[col] = { ...existing, ...patch };
  return { tiles: newTiles, size: board.size };
}

// ── §3.3 Match detection ──────────────────────────────────────────────

/**
 * Scans every row (L→R) and every column (T→B) for runs ≥ 3.
 * Empty cells (null) always break a run. L/T/cross shapes fall out of the
 * two independent scans as separate MatchResults (shared tiles are fine —
 * clearMatches dedupes, scoring counts both, by design).
 * Pure: never modifies the board.
 */
export function findMatches(board: Board): MatchResult[] {
  const results: MatchResult[] = [];
  const size = board.size;

  const scanLine = (
    length: number,
    tileAtLine: (i: number) => TileState | null,
    toPosition: (i: number) => Position,
    isVertical: boolean
  ): void => {
    let runColor: TileColor | null = null;
    let runStart = 0;
    for (let i = 0; i <= length; i++) {
      // Sentinel past the end closes the final run.
      const tile = i < length ? tileAtLine(i) : null;
      const color: TileColor | null = tile ? tile.color : null;
      if (color !== null && color === runColor) continue; // extend run
      if (runColor !== null && i - runStart >= 3) {
        const positions: Position[] = [];
        for (let k = runStart; k < i; k++) positions.push(toPosition(k));
        results.push({
          positions,
          color: runColor,
          length: i - runStart,
          isCombo: false, // first-pass detection; cascade processor upgrades
          isVertical,
        });
      }
      runColor = color;
      runStart = i;
    }
  };

  for (let r = 0; r < size; r++) {
    scanLine(size, (c) => tileAt(board, r, c), (c) => ({ row: r, col: c }), false);
  }
  for (let c = 0; c < size; c++) {
    scanLine(size, (r) => tileAt(board, r, c), (r) => ({ row: r, col: c }), true);
  }
  return results;
}

// ── §3.4 Swap logic ───────────────────────────────────────────────────

/**
 * Validate + execute a swap. Rejections return the ORIGINAL board.
 * DRIFT rejects no-match swaps — every move must be intentional.
 * (Frozen is guarded here as defense-in-depth; GameState's onBeforeSwap
 * hook is the primary gate — see §3.9 Step 2.)
 */
export function swap(board: Board, pos1: Position, pos2: Position): SwapResult {
  const size = board.size;
  const inBounds = (p: Position): boolean =>
    p.row >= 0 && p.row < size && p.col >= 0 && p.col < size;

  if (!inBounds(pos1) || !inBounds(pos2)) {
    return { valid: false, board, matches: [], reason: 'out_of_bounds' };
  }
  // Manhattan distance 1 = orthogonally adjacent. Diagonals never valid.
  if (Math.abs(pos1.row - pos2.row) + Math.abs(pos1.col - pos2.col) !== 1) {
    return { valid: false, board, matches: [], reason: 'not_adjacent' };
  }
  const t1 = tileAt(board, pos1.row, pos1.col);
  const t2 = tileAt(board, pos2.row, pos2.col);
  if (!t1 || !t2) return { valid: false, board, matches: [], reason: 'empty_tile' };
  if (t1.frozen || t2.frozen) return { valid: false, board, matches: [], reason: 'frozen' };

  // Row-by-row copy (no shared row references), then swap the two tiles.
  // Everything about a tile travels with it — EXCEPT fog, which belongs to
  // the position (fogged cells stay fogged after a swap).
  const newTiles = board.tiles.map((row) => [...row]);
  const moved1: TileState = { ...t2, row: pos1.row, col: pos1.col, fogged: t1.fogged };
  const moved2: TileState = { ...t1, row: pos2.row, col: pos2.col, fogged: t2.fogged };
  const row1 = newTiles[pos1.row];
  const row2 = newTiles[pos2.row];
  if (!row1 || !row2) return { valid: false, board, matches: [], reason: 'out_of_bounds' };
  row1[pos1.col] = moved1;
  row2[pos2.col] = moved2;

  const swapped: Board = { tiles: newTiles, size };
  const matches = findMatches(swapped);
  if (matches.length === 0) {
    return { valid: false, board, matches: [], reason: 'no_match' };
  }
  return { valid: true, board: swapped, matches };
}

// ── §3.5 Clear logic ──────────────────────────────────────────────────

/**
 * Null out every matched position (deduped — an L-intersection tile in two
 * MatchResults is cleared once). Returns a NEW board; input untouched.
 * Post-clear mutation hooks are GameState's job (§3.5), not this function's.
 */
export function clearMatches(board: Board, matches: MatchResult[]): Board {
  const toClear = new Map<string, Position>();
  for (const match of matches) {
    for (const p of match.positions) toClear.set(`${p.row},${p.col}`, p);
  }
  if (toClear.size === 0) return board;

  const newTiles = board.tiles.map((row) => [...row]);
  for (const p of toClear.values()) {
    const rowArr = newTiles[p.row];
    if (rowArr) rowArr[p.col] = null;
  }
  return { tiles: newTiles, size: board.size };
}

// ── §3.6 Fill logic ───────────────────────────────────────────────────

/**
 * Base fill: tiles fall straight down, new tiles generate from the top.
 * Column-by-column (columns are independent under base gravity).
 * New tiles do NOT honor the no-pre-existing-match rule — created matches
 * are what drives cascades. Uses the SAME rng instance as board generation
 * (determinism preserved: seed + move sequence → identical fills).
 */
export function fillGaps(board: Board, rng: SeededRandom): Board {
  const size = board.size;
  const newTiles: (TileState | null)[][] = board.tiles.map((row) => [...row]);

  for (let col = 0; col < size; col++) {
    const survivors: TileState[] = [];
    for (let row = 0; row < size; row++) {
      const t = tileAt(board, row, col);
      if (t) survivors.push(t);
    }
    const gaps = size - survivors.length;

    const column: TileState[] = [];
    for (let i = 0; i < gaps; i++) {
      const color = rng.nextInt(0, COLORS_COUNT - 1);
      column.push(createTile(color, i, col, rng));
    }
    for (const survivor of survivors) column.push(survivor);

    for (let row = 0; row < size; row++) {
      const targetRow = newTiles[row];
      if (!targetRow) continue;
      const tile = column[row];
      targetRow[col] = tile ? { ...tile, row, col } : null;
    }
  }
  return { tiles: newTiles, size };
}

// ── §3.7 Cascade detection ────────────────────────────────────────────

/**
 * Repeatedly: find → clear → (onAfterMatch) → fill until nothing matches.
 *
 * CONTRACT: called AFTER the initial swap's match round has already been
 * processed by the caller (§3.9 Steps 5–6), so every round found here is
 * cascade-caused → marked isCombo: true (this is what gives Test 6's
 * 100 → 150 cascade scoring; assembled move history is
 * [initialRound, ...allMatches] with combos at index ≥ 1, matching the
 * deep dive's "all_matches[1]+ are combos").
 *
 * `runAfterMatch` is an optional hook runner — omitted ⇒ fully pure
 * (verification calls it with two args only; GameState passes the runner).
 */
export function processCascades(
  board: Board,
  rng: SeededRandom,
  runAfterMatch?: (board: Board, matches: MatchResult[]) => Board
): CascadeResult {
  let current = board;
  const allMatches: MatchResult[][] = [];
  let cascadeDepth = 0;

  while (cascadeDepth < MAX_CASCADE_DEPTH) {
    const matches = findMatches(current);
    if (matches.length === 0) break;

    const comboMatches = matches.map((m) => ({ ...m, isCombo: true }));
    allMatches.push(comboMatches);
    current = clearMatches(current, comboMatches);
    if (runAfterMatch) current = runAfterMatch(current, comboMatches);
    current = fillGaps(current, rng);
    cascadeDepth += 1;
  }
  // Cap hit (theoretical — never on 5×5/5-color): board may still contain
  // matches; downstream hasValidMoves/game-over logic remains well-defined.
  return { finalBoard: current, allMatches, cascadeDepth };
}

// ── §3.8 Score calculator ─────────────────────────────────────────────

/**
 * Pure base score: match points + combo multiplier + moves bonus.
 * Mutation hooks (onScoreCalculation) run in GameState — this function
 * never learns about mutations. Always returns whole numbers (Math.floor
 * is defensive for future fractional multipliers).
 */
export function calculateScore(
  allMatches: MatchResult[][],
  movesRemaining: number
): ScoreCalculation {
  let matchPoints = 0;
  let comboBonus = 0;

  for (const round of allMatches) {
    for (const match of round) {
      const base =
        match.length >= 5 ? POINTS_MATCH_5 : match.length === 4 ? POINTS_MATCH_4 : POINTS_MATCH_3;
      const multiplier = match.isCombo ? COMBO_MULTIPLIER : 1;
      const matchScore = Math.floor(base * multiplier);
      matchPoints += base;
      comboBonus += matchScore - base;
    }
  }

  const movesBonus = movesRemaining * MOVES_BONUS;
  const total = matchPoints + comboBonus + movesBonus;
  return {
    score: total,
    breakdown: {
      matchPoints,
      comboBonus,
      mutationBonus: 0, // filled by GameState from hook deltas
      mutationPenalty: 0,
      movesBonus,
      total,
    },
  };
}

// ── §3.10 Game over detection ─────────────────────────────────────────

/**
 * Try every orthogonally adjacent pair (40 on 5×5): temp-swap + match
 * check via swap() (which never mutates). Short-circuits on first hit.
 * Call AFTER cascades resolve — never mid-cascade, never every move.
 */
export function hasValidMoves(board: Board): boolean {
  const size = board.size;
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (col + 1 < size && swap(board, { row, col }, { row, col: col + 1 }).valid) return true;
      if (row + 1 < size && swap(board, { row, col }, { row: row + 1, col }).valid) return true;
    }
  }
  return false;
}

// ── §3.9 GameState — the orchestrator ─────────────────────────────────

/**
 * Holds the full mutable session and coordinates every pure function above
 * in the deep dive's 14-step makeMove order. Public fields are read by the
 * React UI (Phase 6); writes happen only through makeMove/getResult.
 */
export class GameState {
  board: Board;
  score = 0;
  movesRemaining: number;
  moveNumber = 0;
  moveHistory: MoveRecord[] = [];
  isGameOver = false;
  gameOverReason: GameOverReason | null = null;
  scoreBreakdown: ScoreBreakdown = {
    matchPoints: 0,
    comboBonus: 0,
    mutationBonus: 0,
    mutationPenalty: 0,
    movesBonus: 0,
    total: 0,
  };
  readonly rng: SeededRandom;
  readonly activeMutations: Mutation[];
  readonly dayConfig: DayConfig;

  constructor(seed: number, activeMutations: Mutation[] = [], dayConfig?: DayConfig) {
    this.rng = new SeededRandom(seed);
    this.activeMutations = [...activeMutations];
    this.dayConfig = dayConfig ?? {
      dayNumber: 0,
      seed: seed >>> 0,
      gridSize: GRID_SIZE,
      maxMoves: MAX_MOVES,
      activeMutations: this.activeMutations.map((m) => m.id),
      isExtinction: false,
      voteOptions: [],
      createdAt: 0,
    };
    this.movesRemaining = this.dayConfig.maxMoves;

    let board = generate(seed, this.dayConfig.gridSize, COLORS_COUNT);
    for (const m of this.activeMutations) {
      if (m.onBoardGenerated) board = m.onBoardGenerated(board, seed);
    }
    this.board = board;
  }

  /**
   * §3.9 full orchestration:
   *  1 game-over guard → 2 onBeforeSwap hooks → 3 swap → 4 onAfterSwap →
   *  5/6 initial round (find → onMatch → clear → onAfterMatch → fill) →
   *  7 cascades → 8 score + onScoreCalculation → 9 consume move →
   * 10 onMoveEnd → 11 store board → 12 game-over checks →
   * 13 history → 14 result.
   */
  makeMove(pos1: Position, pos2: Position): MoveAttemptResult {
    const boardBefore = this.board;

    // Step 1 — game over guard.
    if (this.isGameOver) {
      return {
        valid: false,
        scoreGained: 0,
        newBoard: this.board,
        matchesFound: [],
        cascadeDepth: 0,
        isGameOver: true,
        ...(this.gameOverReason !== null ? { gameOverReason: this.gameOverReason } : {}),
        newScore: this.score,
        movesRemaining: this.movesRemaining,
        scoreBreakdown: this.scoreBreakdown,
        reason: 'game_over',
      };
    }

    // Step 2 — onBeforeSwap hooks. A block ("frozen") COSTS a move (§3.9).
    let working = this.board;
    let blockedReason: string | null = null;
    for (const m of this.activeMutations) {
      if (!m.onBeforeSwap) continue;
      const res = m.onBeforeSwap(working, pos1, pos2);
      working = res.board;
      if (!res.allowed) {
        blockedReason = 'frozen';
        break;
      }
    }
    if (blockedReason !== null) {
      return this.finalizeBlockedMove(pos1, pos2, boardBefore, blockedReason);
    }

    // Step 3 — swap. Invalid swaps are FREE (no decrement, no hooks).
    const swapResult = swap(working, pos1, pos2);
    if (!swapResult.valid) {
      if (swapResult.reason === 'frozen') {
        return this.finalizeBlockedMove(pos1, pos2, boardBefore, 'frozen');
      }
      return {
        valid: false,
        scoreGained: 0,
        newBoard: this.board,
        matchesFound: [],
        cascadeDepth: 0,
        isGameOver: this.isGameOver,
        ...(this.gameOverReason !== null ? { gameOverReason: this.gameOverReason } : {}),
        newScore: this.score,
        movesRemaining: this.movesRemaining,
        scoreBreakdown: this.scoreBreakdown,
        reason: swapResult.reason ?? 'invalid',
      };
    }

    // Step 4 — onAfterSwap hooks (Mirror flip, Vortex pull — Phase 7).
    let board = swapResult.board;
    for (const m of this.activeMutations) {
      if (m.onAfterSwap) board = m.onAfterSwap(board, pos1, pos2);
    }

    // Steps 5–6 — initial round: find → onMatch (before clearing!) →
    // clear → onAfterMatch → fill.
    const matchesFound: MatchResult[][] = [];
    let matchBonus = 0; // onMatch bonusScore accumulator → mutationBonus
    const initialMatches = findMatches(board);
    if (initialMatches.length > 0) {
      matchesFound.push(initialMatches);
      for (const m of this.activeMutations) {
        if (m.onMatch) {
          const res = m.onMatch(board, initialMatches);
          board = res.board;
          matchBonus += res.bonusScore;
        }
      }
      board = clearMatches(board, initialMatches);
      for (const m of this.activeMutations) {
        if (m.onAfterMatch) board = m.onAfterMatch(board, initialMatches);
      }
      board = fillGaps(board, this.rng);
    }

    // Step 7 — cascades (runner = onAfterMatch hooks, per round).
    const cascade = processCascades(board, this.rng, (b, ms) => {
      let next = b;
      for (const m of this.activeMutations) {
        if (m.onAfterMatch) next = m.onAfterMatch(next, ms);
      }
      return next;
    });
    board = cascade.finalBoard;
    if (cascade.allMatches.length > 0) matchesFound.push(...cascade.allMatches);

    // Step 8 — score: base calc, then onScoreCalculation pipeline.
    // movesRemaining still pre-decrement → pass movesRemaining - 1 (§3.9).
    const { score: baseScore, breakdown } = calculateScore(
      matchesFound,
      this.movesRemaining - 1
    );
    const flatMatches = matchesFound.flat();
    let afterHooks = baseScore;
    for (const m of this.activeMutations) {
      if (m.onScoreCalculation) afterHooks = m.onScoreCalculation(afterHooks, flatMatches, board);
    }
    const calcDelta = afterHooks - baseScore;
    const moveBreakdown: ScoreBreakdown = {
      matchPoints: breakdown.matchPoints,
      comboBonus: breakdown.comboBonus,
      mutationBonus: breakdown.mutationBonus + matchBonus + Math.max(calcDelta, 0),
      mutationPenalty: breakdown.mutationPenalty + Math.max(-calcDelta, 0),
      movesBonus: breakdown.movesBonus,
      total: 0,
    };
    moveBreakdown.total =
      moveBreakdown.matchPoints +
      moveBreakdown.comboBonus +
      moveBreakdown.mutationBonus -
      moveBreakdown.mutationPenalty +
      moveBreakdown.movesBonus;

    const scoreGained = afterHooks + matchBonus; // === moveBreakdown.total
    this.score += scoreGained;
    this.scoreBreakdown = {
      matchPoints: this.scoreBreakdown.matchPoints + moveBreakdown.matchPoints,
      comboBonus: this.scoreBreakdown.comboBonus + moveBreakdown.comboBonus,
      mutationBonus: this.scoreBreakdown.mutationBonus + moveBreakdown.mutationBonus,
      mutationPenalty: this.scoreBreakdown.mutationPenalty + moveBreakdown.mutationPenalty,
      movesBonus: this.scoreBreakdown.movesBonus + moveBreakdown.movesBonus,
      total: 0,
    };
    this.scoreBreakdown.total =
      this.scoreBreakdown.matchPoints +
      this.scoreBreakdown.comboBonus +
      this.scoreBreakdown.mutationBonus -
      this.scoreBreakdown.mutationPenalty +
      this.scoreBreakdown.movesBonus;

    // Step 9 — consume the move.
    this.movesRemaining -= 1;
    this.moveNumber += 1;

    // Step 10 — onMoveEnd hooks (TimeBomb ticks, may force game over).
    let forcedGameOver = false;
    for (const m of this.activeMutations) {
      if (m.onMoveEnd) {
        const res = m.onMoveEnd(board, this.moveNumber);
        board = res.board;
        if (res.gameOver) forcedGameOver = true;
      }
    }

    // Steps 11–12 — store board + game-over checks (bomb wins ties).
    this.board = board;
    if (forcedGameOver) {
      this.isGameOver = true;
      this.gameOverReason = 'bomb_detonated';
    } else if (this.movesRemaining <= 0) {
      this.isGameOver = true;
      this.gameOverReason = 'no_moves_remaining';
    } else if (!hasValidMoves(this.board)) {
      this.isGameOver = true;
      this.gameOverReason = 'no_valid_moves';
    }

    // Step 13 — history snapshot (references: boards are immutable).
    this.moveHistory.push({
      moveNumber: this.moveNumber,
      pos1,
      pos2,
      valid: true,
      matchesFound,
      scoreGained,
      boardBefore,
      boardAfter: this.board,
    });

    // Step 14 — the UI's result.
    return {
      valid: true,
      scoreGained,
      newBoard: this.board,
      matchesFound,
      cascadeDepth: cascade.cascadeDepth,
      isGameOver: this.isGameOver,
      ...(this.gameOverReason !== null ? { gameOverReason: this.gameOverReason } : {}),
      newScore: this.score,
      movesRemaining: this.movesRemaining,
      scoreBreakdown: this.scoreBreakdown,
    };
  }

  /**
   * Frozen-blocked path (§3.9 Step 2): costs a move, scores nothing,
   * still ticks onMoveEnd (TimeBomb must advance even on blocked moves),
   * then runs the standard game-over checks and records the history entry.
   */
  private finalizeBlockedMove(
    pos1: Position,
    pos2: Position,
    boardBefore: Board,
    reason: string
  ): MoveAttemptResult {
    this.movesRemaining -= 1;
    this.moveNumber += 1;

    let board = this.board;
    let forcedGameOver = false;
    for (const m of this.activeMutations) {
      if (m.onMoveEnd) {
        const res = m.onMoveEnd(board, this.moveNumber);
        board = res.board;
        if (res.gameOver) forcedGameOver = true;
      }
    }

    this.board = board;
    if (forcedGameOver) {
      this.isGameOver = true;
      this.gameOverReason = 'bomb_detonated';
    } else if (this.movesRemaining <= 0) {
      this.isGameOver = true;
      this.gameOverReason = 'no_moves_remaining';
    } else if (!hasValidMoves(this.board)) {
      this.isGameOver = true;
      this.gameOverReason = 'no_valid_moves';
    }

    this.moveHistory.push({
      moveNumber: this.moveNumber,
      pos1,
      pos2,
      valid: false,
      matchesFound: [],
      scoreGained: 0,
      boardBefore,
      boardAfter: this.board,
      reason,
    });

    return {
      valid: false,
      scoreGained: 0,
      newBoard: this.board,
      matchesFound: [],
      cascadeDepth: 0,
      isGameOver: this.isGameOver,
      ...(this.gameOverReason !== null ? { gameOverReason: this.gameOverReason } : {}),
      newScore: this.score,
      movesRemaining: this.movesRemaining,
      scoreBreakdown: this.scoreBreakdown,
      reason,
    };
  }

  /**
   * Final receipt (§3.9). rank/totalPlayers/percentile are client-side
   * placeholders — the server's SubmitScoreResponse fills them.
   * longestCombo = max cascade rounds in any single move (initial round
   * excluded; combo rounds are exactly those flagged isCombo).
   */
  getResult(): GameResult {
    let matchesMade = 0;
    let longestCombo = 0;
    for (const record of this.moveHistory) {
      let comboRounds = 0;
      for (const round of record.matchesFound) {
        matchesMade += round.length;
        if (round.some((m) => m.isCombo)) comboRounds += 1;
      }
      if (comboRounds > longestCombo) longestCombo = comboRounds;
    }
    return {
      score: this.score,
      movesUsed: this.moveNumber,
      movesRemaining: this.movesRemaining,
      matchesMade,
      longestCombo,
      rank: 0,
      totalPlayers: 0,
      percentile: 0,
      scoreBreakdown: { ...this.scoreBreakdown },
    };
  }
}
