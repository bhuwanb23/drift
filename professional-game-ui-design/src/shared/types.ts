// ─────────────────────────────────────────────────────────────
// Shared types — used by the engine (Phase 3) and the client UI
// ─────────────────────────────────────────────────────────────

export type TileColor = 'RED' | 'BLUE' | 'GREEN' | 'YELLOW' | 'PURPLE';

export const TILE_COLOR_LIST: readonly TileColor[] = ['RED', 'BLUE', 'GREEN', 'YELLOW', 'PURPLE'] as const;

export interface Position {
  row: number;
  col: number;
}

export type MutationId =
  | 'FROZEN'
  | 'FOG_OF_WAR'
  | 'GHOST'
  | 'TIME_BOMB'
  | 'GRAVITY_SHIFT'
  | 'WILDCARD'
  | 'RUSH';

export interface MutationMeta {
  id: MutationId;
  name: string;
  emoji: string;
  description: string;
  /** accent colour used for pills / vote bars */
  accent: string;
}

export interface TileState {
  /** Stable identity — follows the tile across swaps and gravity. Used as React key. */
  id: string;
  /** TRUE colour — what the engine matches on */
  color: TileColor;
  /** What the player SEES. Differs from `color` only for Ghost tiles (the lie). */
  displayColor: TileColor;
  frozen: boolean;
  fogged: boolean;
  isBomb: boolean;
  bombCountdown: number;
  isGhost: boolean;
}

export interface Board {
  size: number;
  tiles: (TileState | null)[][];
}

export type AnimState =
  | 'idle'
  | 'selected'
  | 'swap-out'
  | 'swap-in'
  | 'match-explode'
  | 'fall-in'
  | 'spawn'
  /** extension: frozen / bomb "denied" flash */
  | 'denied'
  /** extension: "no valid moves" scan wave */
  | 'scan';

/** key = "row,col" */
export type AnimationMap = Record<string, AnimState>;

export interface DayConfig {
  dayNumber: number;
  seed: number;
  maxMoves: number;
  mutations: MutationId[];
  isExtinction: boolean;
}

export interface MatchResult {
  color: TileColor;
  direction: 'horizontal' | 'vertical';
  positions: Position[];
  length: number;
}

/** One resolve round: clear → gravity → fill. Round 0 is the initial match, 1+ are cascades. */
export interface CascadeRound {
  index: number;
  matches: MatchResult[];
  cleared: Position[];
  scoreGained: number;
  multiplier: number;
  boardBeforeClear: Board;
  boardAfterClear: Board;
  boardAfterFill: Board;
  /** final positions of existing tiles that dropped */
  fallen: Position[];
  /** final positions of brand-new tiles */
  spawned: Position[];
}

export type InvalidReason = 'not_adjacent' | 'out_of_bounds' | 'no_match' | 'frozen' | 'game_over';
export type GameOverReason = 'no_moves_left' | 'no_valid_moves' | 'bomb_exploded';

export interface MoveAttemptResult {
  valid: boolean;
  reason?: InvalidReason;
  /** true for valid moves AND frozen-blocked moves */
  moveConsumed: boolean;
  swapped: [Position, Position];
  boardAfterSwap: Board | null;
  matchesFound: MatchResult[];
  allMatches: MatchResult[][];
  cascadeDepth: number;
  rounds: CascadeRound[];
  scoreGained: number;
  newScore: number;
  newBoard: Board;
  movesRemaining: number;
  isGameOver: boolean;
  gameOverReason?: GameOverReason;
}

export interface GameResult {
  dayNumber: number;
  score: number;
  movesUsed: number;
  maxMoves: number;
  bestCombo: number;
  totalMatches: number;
  gameOverReason: GameOverReason;
  mutations: MutationId[];
  finalBoard: TileColor[][];
}

// ── Server contract (mocked in useDevvit) ──────────────────────

export interface SubmitResponse {
  rank: number;
  percentile: number; // "Top X%"
  totalPlayers: number;
  shareText: string;
}

export interface InitResponse {
  dayNumber: number;
  username: string;
  hasPlayedToday: boolean;
  hasVotedToday: boolean;
  todayResult: GameResult | null;
  todayStanding: SubmitResponse | null;
  streak: number;
  votedFor: string | null;
}
