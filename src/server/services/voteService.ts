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
import { dayVoteChoicesKey, dayVoteOptsKey, dayVotesKey, dayVotedKey } from '../utils/redis-keys';
import { SeededRandom } from '../utils/seeded-random';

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
 *
 * The voter MARK is NOT written here — Phase 9 Guard 2 marks the voter
 * atomically (hSetNX) in the route BEFORE this runs, so a lost race can
 * never double-count. This function records the tally + the per-player
 * choice (§9.5) and returns the fresh tallies.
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

  // §9.5: remember WHICH option this player chose (returning-visitor
  // highlight). Separate hash because the voted-mark only records "voted".
  const choicesKey = dayVoteChoicesKey(dayNumber);
  await redis.hSet(choicesKey, { [username]: mutationId });
  await redis.expire(choicesKey, DAY_KEY_TTL_SECONDS);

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
 * Which option this user chose today (§9.5) — null when unknown (never
 * voted, or the choice row predates this field).
 */
export async function getVoteChoice(
  redis: RedisClient,
  dayNumber: number,
  username: string
): Promise<MutationId | null> {
  const value = await redis.hGet(dayVoteChoicesKey(dayNumber), username);
  return value !== undefined && value !== '' ? (value as MutationId) : null;
}

/** Phase 10 §10.1 Step 2 — what today's vote decided (plus the numbers. */
export interface VoteOutcome {
  /** Highest-count ballot option; null when nobody voted (or no ballot). */
  winner: MutationId | null;
  /** Sum of all ballot counts — 0 ⇒ zero-vote day (silent skip). */
  totalVotes: number;
  /** The winner's count (0 when winner is null). */
  winnerVotes: number;
}

/**
 * Resolve today's vote outcome for the daily advance.
 * Ties among >0 counts break via `SeededRandom(seed + 999).pick(...)` —
 * the +999 offset collides with no other seed usage in the system, so a
 * given day's tie always resolves identically (auditable).
 */
export async function getWinningMutation(
  redis: RedisClient,
  dayNumber: number,
  seed: number
): Promise<VoteOutcome> {
  const options = await readVoteOptions(redis, dayNumber);
  const tallies = await getVoteTallies(redis, dayNumber);

  let totalVotes = 0;
  let best = 0;
  const tied: MutationId[] = [];
  for (const id of options) {
    const count = tallies[id] ?? 0;
    totalVotes += count;
    if (count > best) {
      best = count;
      tied.length = 0;
      tied.push(id);
    } else if (count === best && count > 0) {
      tied.push(id);
    }
  }

  const first = tied[0];
  if (best === 0 || first === undefined) {
    return { winner: null, totalVotes, winnerVotes: 0 };
  }
  const winner =
    tied.length === 1 ? first : new SeededRandom((seed + 999) >>> 0).pick(tied);
  return { winner, totalVotes, winnerVotes: best };
}
