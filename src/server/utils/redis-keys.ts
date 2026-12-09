/**
 * DRIFT — Redis key builders (single source of truth)
 * ----------------------------------------------------
 * EVERY Redis key in the server layer must be produced by one of these
 * functions. Never hardcode a key string anywhere else — renaming a
 * pattern happens here, in one place.
 *
 * Conventions:
 *  - lowercase, always namespaced `drift:` (collision-safe on shared Redis)
 *  - day-scoped keys embed the day number
 *  - player-scoped keys embed the username
 *
 * Expiry policy:
 *  - Day-scoped keys (config, scores, played, votes, voted, vote_opts)
 *    are created with a TTL of 8 days → DAY_KEY_TTL_SECONDS from
 *    @shared/constants (691,200s). Apply with redis.expire(key, TTL)
 *    immediately after writing — in the daily-advance scheduler and in
 *    the onAppInstall trigger when Day 1 is initialized.
 *  - Global keys (currentDay, activeMutations, mutationHistory, player,
 *    dna) never expire — they are permanent state.
 *
 * Note: `{n}` / `{username}` in earlier docs are placeholder notation;
 * actual keys interpolate the value without literal braces.
 */

/** Current day counter (STRING, permanent). */
export const currentDayKey = (): string => 'drift:day';

/** Day N's game configuration (HASH, TTL 8d). */
export const dayConfigKey = (day: number): string => `drift:day:${day}:config`;

/** Day N leaderboard (ZSET member=username score=points, TTL 8d). */
export const dayScoresKey = (day: number): string => `drift:day:${day}:scores`;

/**
 * Day N players — one-game-per-day guard (HASH field=username value="1",
 * TTL 8d). @devvit/redis exposes no SET commands (§4 platform gap), so
 * membership checks are `hGet(key, username) !== undefined`.
 */
export const dayPlayedKey = (day: number): string => `drift:day:${day}:played`;

/** Day N vote tallies (HASH field=mutationId value=count, TTL 8d). */
export const dayVotesKey = (day: number): string => `drift:day:${day}:votes`;

/**
 * Day N voters — one-vote-per-day guard (HASH field=username value="1",
 * TTL 8d). Same no-SET platform gap as dayPlayedKey.
 */
export const dayVotedKey = (day: number): string => `drift:day:${day}:voted`;

/** Day N's 3 vote candidates as JSON MutationId[] (STRING, TTL 8d). */
export const dayVoteOptsKey = (day: number): string => `drift:day:${day}:vote_opts`;

/**
 * Day N's daily post id (STRING, TTL 8d) — dedup guard for the menu's
 * create-post endpoint (§4.12 step 3).
 */
export const postIdKey = (day: number): string => `drift:day:${day}:postId`;

/**
 * Ordered active mutation ids as a JSON MutationId[] STRING (permanent).
 * @devvit/redis exposes no LIST commands (§4 platform gap) — the earlier
 * "LIST" plan is stored as JSON instead; readers JSON.parse, writers
 * JSON.stringify the whole array.
 */
export const activeMutationsKey = (): string => 'drift:mutations:active';

/** Full evolution log [{day, action, mutationId}] as JSON STRING (permanent). */
export const mutationHistoryKey = (): string => 'drift:mutations:history';

/** Player profile hash (HASH, permanent). */
export const playerKey = (username: string): string => `drift:player:${username}`;

/** Full DNA strand as JSON DNANode[] (STRING, permanent). */
export const dnaKey = (): string => 'drift:dna';
