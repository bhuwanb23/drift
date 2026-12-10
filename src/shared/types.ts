/**
 * DRIFT — Shared Types (The Contract)
 * ------------------------------------
 * Single source of truth imported by BOTH the React client and the Hono server.
 * Framework-agnostic: zero imports from React, Hono, Devvit, or Redis.
 *
 * Rules (Phase 2 strict-typing policy):
 *  - Zero `any` — use `unknown` + runtime guards if a bypass is ever needed.
 *  - `field?: T`  = key may be absent (API payloads).
 *  - `field: T | null` = key always present, value may be absent (runtime state).
 *  - Exhaustive switches on MutationId must end with a `never` default.
 */

// ── 2.1 Tile colors ────────────────────────────────────────────────
/**
 * Numeric enum: the seeded RNG produces 0–4 and maps via the enum value.
 * Iterable at runtime (`Object.values(TileColor)`), stable for Redis round-trips.
 * Colorblind note: RED↔GREEN distinguished by shape (▲ vs ●) in the client palette.
 */
export enum TileColor {
  RED = 0,
  BLUE = 1,
  GREEN = 2,
  YELLOW = 3,
  PURPLE = 4,
}

// ── 2.2 Position ───────────────────────────────────────────────────
/** Zero-indexed grid coordinate. Type alias (value object, no methods). */
export type Position = { row: number; col: number };
// Equality pattern (no .equals()): a.row === b.row && a.col === b.col

// ── 2.3 Tile state ─────────────────────────────────────────────────
/** Complete state of a single tile at any point in time. */
export interface TileState {
  color: TileColor;
  /** Own position duplicated for quick access inside mutation hooks. */
  row: number;
  col: number;
  /** Stable id for React keys / cross-state tracking: `tile-{row}-{col}-{day}`. */
  id: string;
  /** Fog of War: tile is hidden until tapped (1s peek). */
  fogged: boolean;
  /** Frozen: tile cannot be swapped (can still be matched). */
  frozen: boolean;
  /** Time Bomb: this tile carries the countdown. */
  isBomb: boolean;
  /** Moves left before detonation (meaningful only when isBomb; 0 = detonated). */
  bombCountdown: number;
  /** Ghost Tile: tile visually lies about its color. */
  isGhost: boolean;
  /** Actual behavioral color of a ghost tile; null when not a ghost. */
  ghostTrueColor: TileColor | null;
  /** True during the match animation frame (confirmed match, about to clear). */
  matched: boolean;
  /** Player has tapped this tile; waiting for the second tap of a swap. */
  selected: boolean;
  /** True for one animation frame after a fall (triggers fall animation). */
  justFallen: boolean;
}

// ── 2.4 Board ──────────────────────────────────────────────────────
/**
 * Complete board state. Invariant: `tiles.length === size` and every
 * `tiles[i].length === size` — generator enforces it, mutations preserve it.
 * Engine treats the board as immutable: every operation returns a NEW Board.
 * Cells are `TileState | null`; `null` = empty (post-clear, mid-cascade).
 * (Phase 3 §3.5 made nullability explicit — empty cells break match runs.)
 */
export interface Board {
  tiles: (TileState | null)[][];
  size: number;
}

// ── 2.5 Match result ───────────────────────────────────────────────
/** One match (3–5 same-color tiles in a line). A swap can yield several. */
export interface MatchResult {
  /** Ordered L→R (horizontal) or T→B (vertical). 3–5 elements for MVP. */
  positions: Position[];
  color: TileColor;
  /** 3 | 4 | 5 — maps to base score 100 | 250 | 500. */
  length: number;
  /** True when caused by a cascade — applies the 1.5× combo multiplier. */
  isCombo: boolean;
  /** True = top-to-bottom run. Used by Gravity + animations. */
  isVertical: boolean;
}

// ── 2.6 Mutation identifiers ───────────────────────────────────────
/**
 * Canonical mutation ids — lowercase single words. Stored in Redis
 * (`drift:mutations:active`), DayConfig, registry keys, and vote payloads.
 * Adding a mutation (Phase 12) extends this union; exhaustive switches
 * then fail to compile until handled (intentional).
 */
export type MutationId =
  | 'fog'
  | 'gravity'
  | 'contagion'
  | 'timebomb'
  | 'mirror'
  | 'vortex'
  | 'frozen'
  | 'ghost';

/** Difficulty shown as icons on vote cards: 1=easy/green, 2=medium/yellow, 3=hard/red. */
export type MutationDifficulty = 1 | 2 | 3;

// ── Overlay (required by Mutation.renderOverlay) ───────────────────
/**
 * Client-only visual overlay description rendered above the grid
 * (Phase 7 §7.1 — finalized shape).
 */
export type OverlayDefinition = {
  mutationId: MutationId;
  type: 'per-tile' | 'full-grid' | 'edge';
  /** Which tiles this overlay affects (per-tile overlays). */
  tiles?: Position[];
  /** Mutation-specific payload (countdown, peeking positions, …). */
  data: Record<string, unknown>;
};

/**
 * Gravity's per-tile fall instructions (Phase 7 §7.7), keyed by tile id.
 * The UI turns these into CSS custom properties (duration/distance/stagger).
 */
export type FallData = Record<
  string,
  { fromRow: number; toRow: number; isNew: boolean; columnIndex: number }
>;

/** Minimal prng surface the engine passes into mutation hooks — keeps
 *  shared/types free of client-engine imports (structural typing). */
export interface RngLike {
  nextInt(min: number, max: number): number;
  readonly callCount: number;
}

/** Return of onAfterMatch — boards may be pre-filled by Gravity. */
export interface AfterMatchResult {
  board: Board;
  /** Gravity fills internally; the engine then skips base fillGaps. */
  skipBaseFill?: boolean;
  /** Present when the mutation computed explicit fall instructions. */
  fallData?: FallData;
}

// ── 2.8 Mutation hook contract ─────────────────────────────────────
/**
 * Every mutation module implements this. ALL hooks optional — the
 * MutationRunner (Phase 7) calls a hook only if the mutation defines it.
 * Hooks must be deterministic: seeded RNG only, never Math.random().
 */
export interface Mutation {
  id: MutationId;

  /** Once per board generation. Apply fog/frozen/ghost/bomb placement.
   *  The runner passes `seed + MUTATION_SEED_OFFSETS[id]` (§7.1). */
  onBoardGenerated?(board: Board, seed: number): Board;

  /** Before a swap. `allowed: false` cancels the swap (counts as a used move). */
  onBeforeSwap?(
    board: Board,
    posA: Position,
    posB: Position
  ): { allowed: boolean; board: Board; reason?: string };

  /** After a successful swap, before match detection (Vortex pull, Mirror
   *  flip). `moveNumber` lets Mirror flip every N moves (§7.1). */
  onAfterSwap?(
    board: Board,
    posA: Position,
    posB: Position,
    moveNumber: number
  ): Board;

  /** When matches are detected, before removal (Contagion spread, bomb checks). */
  onMatch?(board: Board, matches: MatchResult[]): { board: Board; bonusScore: number };

  /** After matched tiles are removed, before gravity fills gaps.
   *  Gravity returns a pre-filled board + fall data + skipBaseFill (§7.7).
   *  `rng` is the SESSION prng (structural type — shared stays free of
   *  engine imports); Gravity consumes it exactly like base fillGaps. */
  onAfterMatch?(
    board: Board,
    matches: MatchResult[],
    rng: RngLike
  ): AfterMatchResult;

  /** End of every move (player move, NOT cascade rounds), after cascades.
   *  TimeBomb decrements/detonates here (§7.9): detonation does NOT end
   *  the game — it creates gaps (`boardGapsCreated`) and a `scoreDelta`. */
  onMoveEnd?(
    board: Board,
    moveNumber: number
  ): {
    board: Board;
    gameOver?: boolean;
    gameOverReason?: string;
    /** Engine runs a post-move fillGaps + processCascades pass (§7.9). */
    boardGapsCreated?: boolean;
    /** Added to the move score (TimeBomb detonation = −BOMB_PENALTY_POINTS). */
    scoreDelta?: number;
    /** Positions destroyed this move — drives the explosion animation. */
    detonated?: Position[];
    /** Bomb countdown position that ticked (ripple animation). */
    ticked?: Position;
  };

  /** Score hook before display — penalties (bomb −100) and bonuses live here. */
  onScoreCalculation?(baseScore: number, matches: MatchResult[], board: Board): number;

  /** Client-only: overlay definition for the grid, or null if none.
   *  Receives the current board so per-tile overlays can locate tiles (§7.1). */
  renderOverlay?(board: Board): OverlayDefinition | null;
}

// ── 2.9 Day configuration ──────────────────────────────────────────
/** Everything the server generates at midnight; everything /api/init returns. */
export interface DayConfig {
  /** Day index — Day 1 = install day, increments each midnight (UTC). */
  dayNumber: number;
  /** 32-bit seed for Mulberry32 — same seed = same board for every player. */
  seed: number;
  /** Always GRID_SIZE (5) for MVP; typed number for forward compatibility. */
  gridSize: number;
  /** Always MAX_MOVES (15) for MVP; stored in config so mutations could alter it. */
  maxMoves: number;
  /** Ordered active mutation ids — order = hook call order. Max MAX_ACTIVE_MUTATIONS. */
  activeMutations: MutationId[];
  /** True when dayNumber % EXTINCTION_INTERVAL === 0 (vote = remove). */
  isExtinction: boolean;
  /** Exactly VOTE_OPTIONS_COUNT candidates: inactive picks, or active ones on extinction days. */
  voteOptions: MutationId[];
  /** Unix ms when generated — client staleness check + "today's puzzle" display. */
  createdAt: number;
}

// ── 2.10 Player state ──────────────────────────────────────────────
/** Everything known about a player. Redis: `drift:player:{username}` (HASH). */
export interface PlayerState {
  /** Reddit username, no "u/" prefix — the unique player identifier. */
  username: string;
  /** Consecutive days played. Miss a day → resets per streak rules. */
  streak: number;
  /** dayNumber of last submitted game — drives streak continuity. */
  lastPlayedDay: number;
  /** Lifetime games submitted (never decreases). */
  totalGames: number;
  /** All-time high score. */
  bestScore: number;
  /** All-time best rank (1 = best; updated only when strictly lower). */
  bestRank: number;
  /** Phase 8 §8.4: all-time longest streak (drives the broken-streak line). */
  highestStreak: number;
  /** Derived (not stored): lastPlayedDay === currentDay. Set by server on init. */
  hasPlayedToday: boolean;
  /** Derived (not stored): membership in drift:day:{N}:voted. Set by server on init. */
  hasVotedToday: boolean;
}

// ── 2.11 Score breakdown + game result ─────────────────────────────
/**
 * The "score receipt" shown on the results screen.
 * Invariant: total === matchPoints + comboBonus + mutationBonus − mutationPenalty + movesBonus.
 */
export interface ScoreBreakdown {
  /** Points from all matches before multipliers. */
  matchPoints: number;
  /** Extra points from cascade (1.5×) multipliers. */
  comboBonus: number;
  /** Mutation bonuses (e.g., Contagion spread). */
  mutationBonus: number;
  /** Mutation penalties (e.g., bomb detonation). Always ≥ 0; subtracted. */
  mutationPenalty: number;
  /** movesRemaining × MOVES_BONUS. */
  movesBonus: number;
  /** Must equal the formula in the doc comment above. */
  total: number;
}

/** Result returned immediately after score submission — drives the Results screen. */
export interface GameResult {
  score: number;
  /** 1–MAX_MOVES. */
  movesUsed: number;
  /** maxMoves − movesUsed (each worth MOVES_BONUS). */
  movesRemaining: number;
  matchesMade: number;
  /** Longest cascade chain (display stat; multiplier already applied in score). */
  longestCombo: number;
  /** 1-indexed rank at submission time. */
  rank: number;
  totalPlayers: number;
  /** Math.round(((totalPlayers − rank) / totalPlayers) * 100) → 0–99. */
  percentile: number;
  scoreBreakdown: ScoreBreakdown;
}

// ── 2.12 Vote option ───────────────────────────────────────────────
/** One candidate in the post-game mutation vote. */
export interface VoteOption {
  mutationId: MutationId;
  /** From MutationMeta. */
  emoji: string;
  name: string;
  description: string;
  difficulty: MutationDifficulty;
  /** Live-ish (fetched on mount). May be hidden pre-vote to avoid anchoring bias. */
  voteCount: number;
  /** voteCount / totalVotesCast * 100, one decimal. */
  percentage: number;
  /** Currently highest voteCount — highlight the leader. */
  isWinning: boolean;
  /** The calling player voted for this option — highlight their choice. */
  userVotedFor: boolean;
}

// ── 2.13 DNA strand node ───────────────────────────────────────────
/** One day's mutation event in the evolutionary history. Redis: `drift:dna` (JSON). */
export interface DNANode {
  /** dayNumber when the event occurred. */
  day: number;
  mutationId: MutationId;
  action: 'added' | 'removed';
  /** From MutationMeta — display on the strand. */
  emoji: string;
  name: string;
  /** Winning option's votes (hover tooltip on DNA strand). */
  voteCount: number;
  /** Total votes that day ("winning margin" display). */
  totalVotes: number;
}

// ── 2.14 API request/response types ────────────────────────────────
/** POST /api/init body (username echoed from Devvit context on the client). */
export interface InitRequest {
  username: string;
}

/** POST /api/init response — everything the client needs to render. */
export interface InitResponse {
  dayConfig: DayConfig;
  playerState: PlayerState;
  /** Current #1 score for today — shown before play as a target. */
  topScore: number;
  /** Full DNA history for the strand visualization. */
  dna: DNANode[];
  /**
   * Phase 5 amendment: the player's stored result for today, present only
   * when hasPlayedToday is true (null = played but result row missing, e.g.
   * pre-amendment data). Drives the read-only results screen.
   */
  todayResult?: GameResult | null;
  /**
   * Phase 9 §9.5: which option this player chose — present ONLY when
   * hasVotedToday (never leaks tallies/choices before voting: anchoring
   * bias guard).
   */
  userVotedFor?: MutationId | null;
  /**
   * Phase 9 §9.5: tally snapshot for returning voters only (null when
   * the choices/votes rows predate this field). Absent for non-voters —
   * counts must not be visible pre-vote.
   */
  voteTallies?: Record<string, number> | null;
}

/** GET /api/vote-tallies response (Phase 9 — post-vote refresh only). */
export interface VoteTalliesResponse {
  dayNumber: number;
  /** Raw counts keyed by MutationId; absent options = 0 (fill client-side). */
  tallies: Record<string, number>;
  totalVotes: number;
}

// ── 2.15 Splash (Phase 5 amendment) ──────────────────────────────────
/** One active mutation as shown on the inline splash. */
export interface SplashMutation {
  id: MutationId;
  emoji: string;
  name: string;
}

/**
 * GET /api/splash response — ~200 bytes, one or two Redis reads. The
 * inline preview must never pull the full init payload on a feed
 * impression; on any failure the splash renders its generic fallback.
 */
export interface SplashResponse {
  dayNumber: number;
  isExtinction: boolean;
  activeMutations: SplashMutation[];
  /** Present only when a username query param resolves to a streak > 0. */
  streak?: number;
}

/** POST /api/submit-score body. */
export interface SubmitScoreRequest {
  username: string;
  score: number;
  movesUsed: number;
  matchesMade: number;
  longestCombo: number;
  scoreBreakdown: ScoreBreakdown;
  /** Sanity check — server rejects when it doesn't match the current day. */
  dayNumber: number;
}

/** POST /api/submit-score response. */
export interface SubmitScoreResponse {
  result: GameResult;
  /** Post-update stats so the client can show "streak extended!". */
  updatedPlayerState: PlayerState;
  /** Pre-formatted emoji share string (server-generated, ≤ SHARE_MAX_LENGTH). */
  shareText: string;
}

/** POST /api/vote body. */
export interface VoteRequest {
  username: string;
  mutationId: MutationId;
  /** Sanity check against current day. */
  dayNumber: number;
}

/** POST /api/vote response. */
export interface VoteResponse {
  success: boolean;
  /** Full refreshed options with new counts/percentages. */
  updatedOptions: VoteOption[];
  /** Human readable: "Vote cast! 🗳️" or the rejection reason. */
  message: string;
}

/** One leaderboard row. */
export interface LeaderboardEntry {
  rank: number;
  username: string;
  score: number;
  /** Highlight the calling player's row. */
  isCurrentPlayer: boolean;
}

/** GET /api/leaderboard response. */
export interface LeaderboardResponse {
  /** Top LEADERBOARD_SIZE entries for today. */
  entries: LeaderboardEntry[];
  /** Caller's entry even when outside the top 10; null if unranked. */
  playerEntry: LeaderboardEntry | null;
  totalPlayers: number;
}

/** GET /api/dna response (Phase 11 §11.2 adds currentDay for the strand's
 *  "today" highlight — no extra client fetch needed). */
export interface DNAResponse {
  dna: DNANode[];
  currentDay: number;
}
