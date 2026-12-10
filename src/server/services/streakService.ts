/**
 * DRIFT — streakService (§4.9, expanded Phase 8 §8.4)
 * ----------------------------------------------------
 * Consecutive-day streaks keyed on the monotonic server day counter (not
 * calendar dates — see §4.9 edge-case note). The double-play guard runs
 * before this service, so `lastPlayedDay === currentDay` means a bug, not
 * a second play; we leave the streak untouched rather than punish it.
 *
 * Phase 8 additions:
 *  - milestone detection (STREAK_MILESTONES) on every update,
 *  - `highestStreak` lifetime tracking (broken-streak display + share),
 *  - `effectiveStreak()` — the read-only derivation /api/init uses so a
 *    lapsed player SEES their reset without their stored value being
 *    touched (stored streak only changes on submit-score).
 *
 * Race note (§8.4): two simultaneous submits for one user both compute
 * the same newStreak → idempotent write. No pipeline/Lua needed for MVP;
 * the double-play guard already prevents double-counting.
 */
import { STREAK_MILESTONES } from '@shared/constants';
import type { RedisClient } from '@devvit/web/server';
import { playerKey } from '../utils/redis-keys';

export interface StreakUpdate {
  newStreak: number;
  lastPlayedDay: number;
  isNewMilestone: boolean;
  milestoneValue: number | null;
}

export function parseOr0(value: string | undefined): number {
  const parsed = parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Read-only streak derivation for /api/init (§8.4 "Streak Validity Check"):
 * what WOULD the streak be if the player played today? Never writes.
 *  - played yesterday or today → stored streak stands,
 *  - missed a day (or never played) → 0.
 */
export function effectiveStreak(
  storedStreak: number,
  lastPlayedDay: number,
  currentDay: number
): number {
  if (lastPlayedDay === currentDay - 1 || lastPlayedDay === currentDay) return storedStreak;
  return 0;
}

export async function updateStreak(
  redis: RedisClient,
  username: string,
  currentDay: number
): Promise<StreakUpdate> {
  const key = playerKey(username);
  const [rawLastPlayed, rawStreak, rawHighest] = await Promise.all([
    redis.hGet(key, 'lastPlayedDay'),
    redis.hGet(key, 'streak'),
    redis.hGet(key, 'highestStreak'),
  ]);
  const lastPlayedDay = parseOr0(rawLastPlayed);
  const currentStreak = parseOr0(rawStreak);
  const highestStreak = parseOr0(rawHighest);

  let newStreak: number;
  if (lastPlayedDay === 0) {
    newStreak = 1; // first recorded day — start the streak
  } else if (lastPlayedDay === currentDay - 1) {
    newStreak = currentStreak + 1; // played yesterday — continue
  } else if (lastPlayedDay === currentDay) {
    newStreak = currentStreak; // already counted today — no change
  } else {
    newStreak = 1; // a day was missed — streak broken
  }

  const writes: Record<string, string> = {
    streak: String(newStreak),
    lastPlayedDay: String(currentDay),
  };
  // Lifetime best — profile + share card ("best streak: 25 days").
  // max(currentStreak, …) repairs legacy hashes that predate the field:
  // a player storing streak 15 with no highestStreak must never have their
  // lifetime best rewritten down to 1 by a reset.
  const best = Math.max(highestStreak, currentStreak, newStreak);
  if (best !== highestStreak) writes.highestStreak = String(best);
  await redis.hSet(key, writes);

  const isNewMilestone = (STREAK_MILESTONES as readonly number[]).includes(newStreak);
  return {
    newStreak,
    lastPlayedDay: currentDay,
    isNewMilestone,
    milestoneValue: isNewMilestone ? newStreak : null,
  };
}
