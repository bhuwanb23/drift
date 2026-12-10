/**
 * DRIFT — Shared constants
 * -------------------------
 * Every magic number in the codebase traces back to one of these.
 * Writing `15` anywhere means MAX_MOVES; writing `7` means EXTINCTION_INTERVAL.
 * Pure values only — no framework imports.
 */

// ── Grid ───────────────────────────────────────────────────────────
/** Board is always 5×5 for MVP. */
export const GRID_SIZE = 5;
/** Number of distinct tile colors (see TileColor enum). */
export const COLORS_COUNT = 5;

// ── Game mechanics ─────────────────────────────────────────────────
/** Total moves allowed per game. */
export const MAX_MOVES = 15;
/** Cap on simultaneously active mutations (prevents rule bloat). */
export const MAX_ACTIVE_MUTATIONS = 7;
/** Every 7th day is an Extinction Event (vote to REMOVE). */
export const EXTINCTION_INTERVAL = 7;
/** Candidates shown in each mutation vote. */
export const VOTE_OPTIONS_COUNT = 3;

// ── Scoring ────────────────────────────────────────────────────────
/** Base points for a 3-tile match. */
export const POINTS_MATCH_3 = 100;
/** Base points for a 4-tile match. */
export const POINTS_MATCH_4 = 250;
/** Base points for a 5-tile match. */
export const POINTS_MATCH_5 = 500;
/** Applied to cascade (combo) matches. */
export const COMBO_MULTIPLIER = 1.5;
/** Bonus points per unused move at game end. */
export const MOVES_BONUS = 20;
/**
 * Server-side plausibility ceiling for a submitted score (§4.5 step 4).
 * 15 moves × several matches × 500 × 1.5 stays well under this; anything
 * above means a client bug or a cheat attempt.
 */
export const MAX_PLAUSIBLE_SCORE = 50_000;

// ── Mutation-specific ──────────────────────────────────────────────
/** Tiles hidden by Fog of War. */
export const FOG_TILE_COUNT = 3;
/** Moves before the Time Bomb detonates. */
export const BOMB_INITIAL_COUNTDOWN = 5;
/** Points lost when the Time Bomb detonates. */
export const BOMB_PENALTY_POINTS = 100;
/** Mirror flips the grid every 4 moves. */
export const MIRROR_FLIP_INTERVAL = 4;
/** Tiles locked by Frozen. */
export const FROZEN_TILE_COUNT = 2;

// ── Timing (animation durations, ms) ───────────────────────────────
/** Tile swap transition. */
export const ANIM_TILE_SWAP_MS = 200;
/** Gravity fall animation. */
export const ANIM_TILE_FALL_MS = 150;
/** Match explosion animation. */
export const ANIM_TILE_MATCH_MS = 300;
/** How long a fogged tile stays revealed after a peek. */
export const ANIM_FOG_REVEAL_MS = 1000;

// ── Display ────────────────────────────────────────────────────────
/** Entries shown in the daily leaderboard. */
export const LEADERBOARD_SIZE = 10;
/** Max DNA nodes rendered before "load more". */
export const DNA_MAX_DISPLAY = 30;
/** Max characters in the shareable result string. */
export const SHARE_MAX_LENGTH = 280;
/**
 * Phase 8 §8.4: streak values that trigger a milestone celebration.
 * Checked server-side (updateStreak) and client-side (Streak component,
 * fresh plays only).
 */
export const STREAK_MILESTONES = [3, 5, 7, 10, 14, 25, 30, 50, 100] as const;

// ── Storage ────────────────────────────────────────────────────────
/**
 * TTL for day-scoped Redis keys (config, scores, played, votes, voted,
 * vote_opts) = 8 days. Set via redis.expire() when created — in the
 * daily-advance scheduler and the onAppInstall Day 1 init.
 * Global keys (current day, mutations, dna, players) never expire.
 */
export const DAY_KEY_TTL_SECONDS = 691_200;
