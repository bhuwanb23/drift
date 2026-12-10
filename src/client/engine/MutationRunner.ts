/**
 * DRIFT — MutationRunner (Phase 7 §7.1)
 * =======================================
 * Orchestrator: holds the resolved mutation objects for ONE game session
 * and exposes a method per hook point. The engine calls these between its
 * pure functions — never inside them.
 *
 * Three principles (§7):
 *  1. Engine is mutation-agnostic — with `[]`, every method returns its
 *     input unchanged (identity pass-through, verified by mutations-verify).
 *  2. Mutations never communicate — they only share the board.
 *  3. Hook order = the ordered id list (registry-resolved at construction
 *     so the session's mutation objects are fixed).
 *
 * Seed paradox fix: `applyBoardGenerated` passes each mutation
 * `seed + MUTATION_SEED_OFFSETS[id]` so independently seeded PRNGs never
 * share a sequence origin (Fog's first pick ≠ TimeBomb's first pick).
 */
import type {
  Board,
  FallData,
  MatchResult,
  Mutation,
  MutationId,
  OverlayDefinition,
  Position,
  RngLike,
} from '@shared/types';
import { getMutation } from './mutations';

/** Fixed ordinal per mutation — large gaps, no shared PRNG origins (§7.1). */
export const MUTATION_SEED_OFFSETS: Record<MutationId, number> = {
  fog: 100,
  gravity: 200,
  contagion: 300,
  timebomb: 400,
  mirror: 500,
  vortex: 600,
  frozen: 700,
  ghost: 800,
};

export interface BeforeSwapResult {
  allowed: boolean;
  board: Board;
  reason?: string;
}

export interface OnMatchResult {
  board: Board;
  bonusScore: number;
}

export interface AfterMatchRunResult {
  board: Board;
  skipBaseFill: boolean;
  fallData?: FallData;
}

export interface MoveEndResult {
  board: Board;
  gameOver: boolean;
  gameOverReason?: string;
  boardGapsCreated: boolean;
  scoreDelta: number;
  detonated?: Position[];
  ticked?: Position;
}

export class MutationRunner {
  readonly activeMutations: Mutation[];

  /**
   * Production: ordered MutationId[] — resolved via the registry ONCE at
   * construction (fixed mutation set for the session, §7.1).
   * Test seam: ad-hoc Mutation objects pass through unresolved (engine-
   * verify's custom blocker fixture).
   */
  constructor(mutations: Array<MutationId | Mutation>) {
    this.activeMutations = mutations.map((m) => (typeof m === 'string' ? getMutation(m) : m));
  }

  /** Sequential pipeline; each mutation sees the previous one's board. */
  applyBoardGenerated(board: Board, seed: number): Board {
    let current = board;
    for (const m of this.activeMutations) {
      if (m.onBoardGenerated) {
        current = m.onBoardGenerated(current, seed + MUTATION_SEED_OFFSETS[m.id]);
      }
    }
    return current;
  }

  /** Short-circuit on the FIRST denial (§7.1) — a swap blocked by any
   *  mutation is blocked, period. */
  applyBeforeSwap(board: Board, posA: Position, posB: Position): BeforeSwapResult {
    let current = board;
    for (const m of this.activeMutations) {
      if (!m.onBeforeSwap) continue;
      const res = m.onBeforeSwap(current, posA, posB);
      current = res.board;
      if (!res.allowed) {
        return res.reason !== undefined
          ? { allowed: false, board: current, reason: res.reason }
          : { allowed: false, board: current };
      }
    }
    return { allowed: true, board: current };
  }

  /** Sequential pipeline; moveNumber forwarded (Mirror flip every N). */
  applyAfterSwap(board: Board, posA: Position, posB: Position, moveNumber: number): Board {
    let current = board;
    for (const m of this.activeMutations) {
      if (m.onAfterSwap) current = m.onAfterSwap(current, posA, posB, moveNumber);
    }
    return current;
  }

  /** Boards chain; bonusScores SUM across mutations. */
  applyOnMatch(board: Board, matches: MatchResult[]): OnMatchResult {
    let current = board;
    let bonusScore = 0;
    for (const m of this.activeMutations) {
      if (!m.onMatch) continue;
      const res = m.onMatch(current, matches);
      current = res.board;
      bonusScore += res.bonusScore;
    }
    return { board: current, bonusScore };
  }

  /** Boards chain; ANY skipBaseFill wins (Gravity pre-filled the board);
   *  fallData records merge (first writer per tile wins). `rng` is the
   *  session prng — Gravity consumes it like base fillGaps (§7.7). */
  applyAfterMatch(board: Board, matches: MatchResult[], rng: RngLike): AfterMatchRunResult {
    let current = board;
    let skipBaseFill = false;
    let fallData: FallData | undefined;
    for (const m of this.activeMutations) {
      if (!m.onAfterMatch) continue;
      const res = m.onAfterMatch(current, matches, rng);
      current = res.board;
      if (res.skipBaseFill) skipBaseFill = true;
      if (res.fallData) fallData = { ...res.fallData, ...fallData };
    }
    const result: AfterMatchRunResult = { board: current, skipBaseFill };
    if (fallData) result.fallData = fallData;
    return result;
  }

  /** Boards chain; first gameOver wins (its reason is used); gaps OR-ed;
   *  scoreDeltas SUM; detonated/ticked collected in order. */
  applyMoveEnd(board: Board, moveNumber: number): MoveEndResult {
    let current = board;
    let gameOver = false;
    let gameOverReason: string | undefined;
    let boardGapsCreated = false;
    let scoreDelta = 0;
    const detonated: Position[] = [];
    let ticked: Position | undefined;
    for (const m of this.activeMutations) {
      if (!m.onMoveEnd) continue;
      const res = m.onMoveEnd(current, moveNumber);
      current = res.board;
      if (res.gameOver && !gameOver) {
        gameOver = true;
        gameOverReason = res.gameOverReason;
      }
      if (res.boardGapsCreated) boardGapsCreated = true;
      if (res.scoreDelta) scoreDelta += res.scoreDelta;
      if (res.detonated) detonated.push(...res.detonated);
      if (res.ticked) ticked = res.ticked;
    }
    const result: MoveEndResult = { board: current, gameOver, boardGapsCreated, scoreDelta };
    if (gameOverReason !== undefined) result.gameOverReason = gameOverReason;
    if (detonated.length > 0) result.detonated = detonated;
    if (ticked) result.ticked = ticked;
    return result;
  }

  /** Each mutation receives the previous one's score output. */
  applyScoreCalculation(baseScore: number, matches: MatchResult[], board: Board): number {
    let current = baseScore;
    for (const m of this.activeMutations) {
      if (m.onScoreCalculation) current = m.onScoreCalculation(current, matches, board);
    }
    return current;
  }

  /** Collects (not a pipeline): every non-null renderOverlay, in order. */
  getOverlays(board: Board): OverlayDefinition[] {
    const defs: OverlayDefinition[] = [];
    for (const m of this.activeMutations) {
      if (!m.renderOverlay) continue;
      const def = m.renderOverlay(board);
      if (def) defs.push(def);
    }
    return defs;
  }
}
