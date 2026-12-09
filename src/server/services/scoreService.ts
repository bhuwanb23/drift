/**
 * DRIFT — scoreService (§4.4)
 * ----------------------------
 * Leaderboard ZSET + played-set bookkeeping. No HTTP (Rule 1); the
 * `breakdown` parameter is accepted per the §4.4 signature but unused —
 * validation lives in the route (§4.5 step 4).
 *
 * Platform note: @devvit/redis has no zRevRank, so descending rank comes
 * from one full zRange(by:'rank', reverse) — O(players), trivial at the
 * <200-member subreddit scale, and consistent with getLeaderboard's rows.
 */
import type { RedisClient } from '@devvit/web/server';
import { DAY_KEY_TTL_SECONDS } from '@shared/constants';
import type { LeaderboardEntry, ScoreBreakdown } from '@shared/types';
import { dayPlayedKey, dayScoresKey } from '../utils/redis-keys';

async function topMembersDesc(
  redis: RedisClient,
  dayNumber: number,
  stop: number
): Promise<{ member: string; score: number }[]> {
  return redis.zRange(dayScoresKey(dayNumber), 0, stop, { by: 'rank', reverse: true });
}

/**
 * Record a score (ZSET upsert) + mark played, then return 1-indexed rank.
 * Re-submitting the same user overwrites their score — the route's
 * double-play guard prevents ever reaching that path twice.
 */
export async function submitScore(
  redis: RedisClient,
  dayNumber: number,
  username: string,
  score: number,
  _breakdown: ScoreBreakdown
): Promise<{ rank: number; totalPlayers: number }> {
  const scoresKey = dayScoresKey(dayNumber);
  await redis.zAdd(scoresKey, { score, member: username });
  await redis.expire(scoresKey, DAY_KEY_TTL_SECONDS);

  const playedKey = dayPlayedKey(dayNumber);
  await redis.hSet(playedKey, { [username]: '1' });
  await redis.expire(playedKey, DAY_KEY_TTL_SECONDS);

  const all = await topMembersDesc(redis, dayNumber, -1);
  const index = all.findIndex((entry) => entry.member === username);
  return { rank: index >= 0 ? index + 1 : all.length, totalPlayers: all.length };
}

/** Top `limit` rows, ranks 1..limit, descending. isCurrentPlayer starts false. */
export async function getLeaderboard(
  redis: RedisClient,
  dayNumber: number,
  limit: number
): Promise<LeaderboardEntry[]> {
  const rows = await topMembersDesc(redis, dayNumber, limit - 1);
  return rows.map((row, index) => ({
    rank: index + 1,
    username: row.member,
    score: row.score,
    isCurrentPlayer: false,
  }));
}

/** 1-indexed rank, or null when the player hasn't played this day. */
export async function getPlayerRank(
  redis: RedisClient,
  dayNumber: number,
  username: string
): Promise<number | null> {
  const all = await topMembersDesc(redis, dayNumber, -1);
  const index = all.findIndex((entry) => entry.member === username);
  return index >= 0 ? index + 1 : null;
}

/** Members in today's leaderboard (0 when empty). */
export async function getTotalPlayers(redis: RedisClient, dayNumber: number): Promise<number> {
  return redis.zCard(dayScoresKey(dayNumber));
}
