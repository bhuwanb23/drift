/**
 * DRIFT — gameService (§4.2)
 * ---------------------------
 * Owns day-configuration state: "What is today's game?"
 * No HTTP, no hardcoded keys (Rule 3), all (de)serialization here (Rule 4).
 */
import type { RedisClient } from '@devvit/web/server';
import {
  DAY_KEY_TTL_SECONDS,
  EXTINCTION_INTERVAL,
  GRID_SIZE,
  MAX_MOVES,
  VOTE_OPTIONS_COUNT,
} from '@shared/constants';
import { ALL_MUTATION_IDS } from '@shared/mutation-meta';
import type { DayConfig, MutationId } from '@shared/types';
import {
  activeMutationsKey,
  currentDayKey,
  dayConfigKey,
  dayVoteOptsKey,
  dnaKey,
  mutationHistoryKey,
} from '../utils/redis-keys';
import { SeededRandom } from '../utils/seeded-random';

/**
 * Day N's 32-bit board seed (Phase 3 §3.2 formula). Large prime multiplier
 * keeps neighbouring days uncorrelated; salt keeps Day 1 off seed 1.
 */
export function seedForDay(dayNumber: number): number {
  return (dayNumber * 1_000_003 + 42_000_007) >>> 0;
}

function isMutationId(value: unknown): value is MutationId {
  return typeof value === 'string' && (ALL_MUTATION_IDS as readonly string[]).includes(value);
}

function parseInt10(value: string | undefined): number {
  return parseInt(value ?? '', 10);
}

/** Current day counter. Missing key (fresh install) ⇒ 1. Always ≥ 1. */
export async function getCurrentDay(redis: RedisClient): Promise<number> {
  const raw = await redis.get(currentDayKey());
  if (raw === undefined) return 1;
  const day = parseInt10(raw);
  return Number.isFinite(day) && day >= 1 ? day : 1;
}

/**
 * Read day N's config HASH → typed DayConfig.
 * Returns null when absent OR malformed (logged) — never throws on bad data.
 */
export async function getDayConfig(
  redis: RedisClient,
  dayNumber: number
): Promise<DayConfig | null> {
  const fields = await redis.hGetAll(dayConfigKey(dayNumber));
  if (Object.keys(fields).length === 0) return null;
  try {
    const parsedDay = parseInt10(fields.dayNumber);
    const seed = parseInt10(fields.seed);
    const gridSize = parseInt10(fields.gridSize);
    const maxMoves = parseInt10(fields.maxMoves);
    const createdAt = parseInt10(fields.createdAt);
    const activeMutations: unknown = JSON.parse(fields.activeMutations ?? '');
    const voteOptions: unknown = JSON.parse(fields.voteOptions ?? '');
    const isExtinction = fields.isExtinction;

    const valid =
      Number.isFinite(parsedDay) &&
      Number.isFinite(seed) &&
      Number.isFinite(gridSize) &&
      Number.isFinite(maxMoves) &&
      Number.isFinite(createdAt) &&
      Array.isArray(activeMutations) &&
      activeMutations.every(isMutationId) &&
      Array.isArray(voteOptions) &&
      voteOptions.every(isMutationId) &&
      (isExtinction === 'true' || isExtinction === 'false');
    if (!valid) {
      console.error(`[gameService] day ${dayNumber} config malformed — treating as missing`);
      return null;
    }
    return {
      dayNumber: parsedDay,
      seed,
      gridSize,
      maxMoves,
      activeMutations: activeMutations as MutationId[],
      isExtinction: isExtinction === 'true',
      voteOptions: voteOptions as MutationId[],
      createdAt,
    };
  } catch (error) {
    console.error(`[gameService] day ${dayNumber} config parse failed:`, error);
    return null;
  }
}

/** Write a DayConfig as a HASH (all fields stringified) + 8-day TTL. */
export async function setDayConfig(
  redis: RedisClient,
  dayNumber: number,
  config: DayConfig
): Promise<void> {
  const key = dayConfigKey(dayNumber);
  await redis.hSet(key, {
    dayNumber: String(config.dayNumber),
    seed: String(config.seed),
    gridSize: String(config.gridSize),
    maxMoves: String(config.maxMoves),
    activeMutations: JSON.stringify(config.activeMutations),
    isExtinction: config.isExtinction ? 'true' : 'false',
    voteOptions: JSON.stringify(config.voteOptions),
    createdAt: String(config.createdAt),
  });
  await redis.expire(key, DAY_KEY_TTL_SECONDS);

  // Ballot for the vote routes (readVoteOptions) — same data as the hash
  // field above, mirrored to the Phase 2 key so §4.7 has one read path.
  const optsKey = dayVoteOptsKey(dayNumber);
  await redis.set(optsKey, JSON.stringify(config.voteOptions));
  await redis.expire(optsKey, DAY_KEY_TTL_SECONDS);
}

/**
 * Create Day 1 from scratch — called by the onAppInstall trigger (§4.11).
 * Day 1: no mutations, not extinction, 3 candidates from the full pool.
 * Does NOT create the active-mutations list (Redis stores no empty lists;
 * readers treat a missing key as []).
 */
export async function initializeDay1(redis: RedisClient): Promise<void> {
  const dayNumber = 1;
  const seed = seedForDay(dayNumber);
  const config: DayConfig = {
    dayNumber,
    seed,
    gridSize: GRID_SIZE,
    maxMoves: MAX_MOVES,
    activeMutations: [],
    isExtinction: false,
    voteOptions: new SeededRandom(seed).pickN(ALL_MUTATION_IDS, VOTE_OPTIONS_COUNT),
    createdAt: Date.now(),
  };
  await setDayConfig(redis, dayNumber, config);
  await redis.set(currentDayKey(), String(dayNumber));
  await redis.set(dnaKey(), '[]');
  await redis.set(mutationHistoryKey(), '[]');
}

/**
 * Generate + persist day N's config from current mutation state — called
 * by the daily scheduler (Phase 10 wires the call).
 *  - active mutations: JSON STRING at activeMutationsKey (missing ⇒ [])
 *  - extinction: dayNumber % EXTINCTION_INTERVAL === 0
 *  - vote options: extinction ⇒ pick from ACTIVE (the removal ballot);
 *    otherwise pick from INACTIVE. pickN returns everything when the pool
 *    is smaller than VOTE_OPTIONS_COUNT (never throws).
 */
export async function generateDayConfig(
  redis: RedisClient,
  dayNumber: number
): Promise<DayConfig> {
  let active: MutationId[] = [];
  const rawActive = await redis.get(activeMutationsKey());
  if (rawActive !== undefined) {
    try {
      const parsed: unknown = JSON.parse(rawActive);
      if (Array.isArray(parsed)) active = parsed.filter(isMutationId);
    } catch (error) {
      console.error('[gameService] activeMutations JSON unreadable — treating as []:', error);
    }
  }

  const isExtinction = dayNumber % EXTINCTION_INTERVAL === 0;
  const seed = seedForDay(dayNumber);
  const candidates = isExtinction
    ? active
    : ALL_MUTATION_IDS.filter((id) => !active.includes(id));
  const config: DayConfig = {
    dayNumber,
    seed,
    gridSize: GRID_SIZE,
    maxMoves: MAX_MOVES,
    activeMutations: active,
    isExtinction,
    voteOptions: new SeededRandom(seed).pickN(candidates, VOTE_OPTIONS_COUNT),
    createdAt: Date.now(),
  };
  await setDayConfig(redis, dayNumber, config);
  return config;
}
