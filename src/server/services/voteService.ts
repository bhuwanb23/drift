/**
 * DRIFT — voteService (§4.6)
 * ---------------------------
 * Vote tallies (HASH), voter membership (HASH — no SET commands on this
 * platform), and winner computation with deterministic tie-breaking.
 * Services throw plain Errors (Rule 2); routes map them to HTTP.
 */
import type { RedisClient } from '@devvit/web/server';
import { DAY_KEY_TTL_SECONDS } from '@shared/constants';
import type { MutationId } from '@shared/types';
import { dayVoteOptsKey, dayVotesKey, dayVotedKey } from '../utils/redis-keys';

/** Today's vote candidates as MutationId[] — missing/unreadable key ⇒ []. */
export async function readVoteOptions(
  redis: RedisClient,
  dayNumber: number
): Promise<MutationId[]> {
  const raw = await redis.get(dayVoteOptsKey(dayNumber));
  if (raw === undefined) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MutationId[]) : [];
  } catch (error) {
    console.error(`[voteService] day ${dayNumber} vote options unreadable:`, error);
    return [];
  }
}

/**
 * Increment a vote and return fresh tallies.
 * Throws when `mutationId` is not on today's ballot (route pre-checks for
 * a clean 400; this is the defense-in-depth double check from §4.6).
 */
export async function castVote(
  redis: RedisClient,
  dayNumber: number,
  username: string,
  mutationId: MutationId
): Promise<Record<string, number>> {
  const options = await readVoteOptions(redis, dayNumber);
  if (!options.includes(mutationId)) {
    throw new Error(`Invalid vote option: ${mutationId}`);
  }

  const votesKey = dayVotesKey(dayNumber);
  await redis.hIncrBy(votesKey, mutationId, 1);
  await redis.expire(votesKey, DAY_KEY_TTL_SECONDS);

  const votedKey = dayVotedKey(dayNumber);
  await redis.hSet(votedKey, { [username]: '1' });
  await redis.expire(votedKey, DAY_KEY_TTL_SECONDS);

  return getVoteTallies(redis, dayNumber);
}

/**
 * Raw tallies for today — only mutations with ≥ 1 vote appear (hash
 * semantics); callers fill 0 for the rest of the ballot.
 */
export async function getVoteTallies(
  redis: RedisClient,
  dayNumber: number
): Promise<Record<string, number>> {
  const raw = await redis.hGetAll(dayVotesKey(dayNumber));
  const tallies: Record<string, number> = {};
  for (const [id, count] of Object.entries(raw)) {
    const parsed = parseInt(count, 10);
    tallies[id] = Number.isFinite(parsed) ? parsed : 0;
  }
  return tallies;
}

/** Has this user voted today? (HASH membership — no SET commands.) */
export async function hasVoted(
  redis: RedisClient,
  dayNumber: number,
  username: string
): Promise<boolean> {
  const value = await redis.hGet(dayVotedKey(dayNumber), username);
  return value !== undefined;
}

/**
 * Current ballot leader, or null when nobody has voted.
 * Ties resolve to the FIRST option on today's ballot (deterministic).
 */
export async function getWinningMutation(
  redis: RedisClient,
  dayNumber: number
): Promise<MutationId | null> {
  const options = await readVoteOptions(redis, dayNumber);
  if (options.length === 0) return null;
  const tallies = await getVoteTallies(redis, dayNumber);

  let winner: MutationId | null = null;
  let best = 0;
  for (const id of options) {
    const count = tallies[id] ?? 0;
    if (count > best) {
      best = count;
      winner = id;
    }
  }
  return winner;
}
