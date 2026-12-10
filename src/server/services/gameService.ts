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

/** Active mutations as MutationId[] — JSON STRING at activeMutationsKey. */
async function readActiveMutations(redis: RedisClient): Promise<MutationId[]> {
  const raw = await redis.get(activeMutationsKey());
  if (raw === undefined) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isMutationId) : [];
  } catch (error) {
    console.error('[gameService] activeMutations JSON unreadable — treating as []:', error);
    return [];
  }
}

interface HistoryEntry {
  day?: unknown;
  action?: unknown;
  mutationId?: unknown;
}

/**
 * Rule 2 cooldown (§9.1): mutations removed within the last 2 days are
 * ineligible — the community can't immediately re-add what it just
 * exterminated. Reads the last 14 history entries; tolerant of junk.
 */
async function readCooldownMutations(
  redis: RedisClient,
  dayNumber: number
): Promise<Set<MutationId>> {
  const raw = await redis.get(mutationHistoryKey());
  const cooldown = new Set<MutationId>();
  if (raw === undefined) return cooldown;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return cooldown;
    const recent = (parsed as HistoryEntry[]).slice(-14);
    for (const entry of recent) {
      if (
        entry &&
        entry.action === 'removed' &&
        isMutationId(entry.mutationId) &&
        typeof entry.day === 'number' &&
        dayNumber >= entry.day &&
        dayNumber - entry.day <= 2
      ) {
        cooldown.add(entry.mutationId);
      }
    }
  } catch (error) {
    console.error('[gameService] mutationHistory JSON unreadable — no cooldown applied:', error);
  }
  return cooldown;
}

/**
 * §9.1 ballot computation — the single source of truth for vote options.
 *  - Extinction day (day % EXTINCTION_INTERVAL === 0, ≥1 active):
 *    pick VOTE_OPTIONS_COUNT from the ACTIVE mutations (removal ballot).
 *    0 active ⇒ converts to a normal add day (defensive guard).
 *  - Normal day: pool = all − active (Rule 1, never relaxed) − recently
 *    removed (Rule 2 cooldown); when the pool falls below
 *    VOTE_OPTIONS_COUNT, Rule 2 relaxes first (Rule 3).
 *  - Deterministic: SeededRandom(seed) — same day state ⇒ same options.
 */
export async function computeVoteOptions(
  redis: RedisClient,
  dayNumber: number,
  seed: number
): Promise<{ options: MutationId[]; isExtinction: boolean; active: MutationId[] }> {
  const active = await readActiveMutations(redis);
  const isExtinction = dayNumber % EXTINCTION_INTERVAL === 0 && active.length > 0;
  const rng = new SeededRandom(seed);

  if (isExtinction) {
    return { options: rng.pickN(active, VOTE_OPTIONS_COUNT), isExtinction, active };
  }

  // Rule 1 — never offer an already-active mutation.
  const basePool = ALL_MUTATION_IDS.filter((id) => !active.includes(id));
  // Rule 2 — recently-removed cooldown.
  const cooldown = await readCooldownMutations(redis, dayNumber);
  let pool = basePool.filter((id) => !cooldown.has(id));
  // Rule 3 — relax cooldown first; Rule 1 is never relaxed.
  if (pool.length < VOTE_OPTIONS_COUNT) pool = basePool;

  return { options: rng.pickN(pool, VOTE_OPTIONS_COUNT), isExtinction, active };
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
  // ⚠️ TEMPORARY (Phase 7 §7.12 testing): force all three shipped
  // mutations live so the playtest can exercise fog + gravity + bomb
  // interactions before voting exists. REMOVE before final submission
  // (restore [] — voting will supply the real list).
  const activeMutations: MutationId[] = ['fog', 'gravity', 'timebomb'];
  // Write the permanent active list so Rule 1 (ballot excludes active),
  // Guard 5 (extinction validity) and later days all agree with config —
  // also repairs any stale list left by a reinstall.
  await redis.set(activeMutationsKey(), JSON.stringify(activeMutations));
  // Fresh history before computing the Day 1 cooldown set.
  await redis.set(mutationHistoryKey(), '[]');
  const { options, isExtinction } = await computeVoteOptions(redis, dayNumber, seed);
  const config: DayConfig = {
    dayNumber,
    seed,
    gridSize: GRID_SIZE,
    maxMoves: MAX_MOVES,
    activeMutations,
    isExtinction,
    voteOptions: options,
    createdAt: Date.now(),
  };
  await setDayConfig(redis, dayNumber, config);
  await redis.set(currentDayKey(), String(dayNumber));
  await redis.set(dnaKey(), '[]');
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
  const seed = seedForDay(dayNumber);
  const { options, isExtinction, active } = await computeVoteOptions(
    redis,
    dayNumber,
    seed
  );
  const config: DayConfig = {
    dayNumber,
    seed,
    gridSize: GRID_SIZE,
    maxMoves: MAX_MOVES,
    activeMutations: active,
    isExtinction,
    voteOptions: options,
    createdAt: Date.now(),
  };
  await setDayConfig(redis, dayNumber, config);
  return config;
}
