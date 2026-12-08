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

/** Usernames who played day N — one-game-per-day guard (SET, TTL 8d). */
export const dayPlayedKey = (day: number): string => `drift:day:${day}:played`;

/** Day N vote tallies (HASH field=mutationId value=count, TTL 8d). */
export const dayVotesKey = (day: number): string => `drift:day:${day}:votes`;

/** Usernames who voted day N — one-vote-per-day guard (SET, TTL 8d). */
export const dayVotedKey = (day: number): string => `drift:day:${day}:voted`;

/** Day N's 3 vote candidates as JSON MutationId[] (STRING, TTL 8d). */
export const dayVoteOptsKey = (day: number): string => `drift:day:${day}:vote_opts`;

/** Ordered active mutation ids (LIST, permanent). */
export const activeMutationsKey = (): string => 'drift:mutations:active';

/** Full evolution log [{day, action, mutationId}] (LIST, permanent). */
export const mutationHistoryKey = (): string => 'drift:mutations:history';

/** Player profile hash (HASH, permanent). */
export const playerKey = (username: string): string => `drift:player:${username}`;

/** Full DNA strand as JSON DNANode[] (STRING, permanent). */
export const dnaKey = (): string => 'drift:dna';
