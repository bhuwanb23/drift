/**
 * DRIFT — streakService (§4.9)
 * -----------------------------
 * Consecutive-day streaks keyed on the monotonic server day counter (not
 * calendar dates — see §4.9 edge-case note). The double-play guard runs
 * before this service, so `lastPlayedDay === currentDay` means a bug, not
 * a second play; we leave the streak untouched rather than punish it.
 */
import type { RedisClient } from '@devvit/web/server';
import { playerKey } from '../utils/redis-keys';

export interface StreakUpdate {
  newStreak: number;
  lastPlayedDay: number;
}

function parseOr0(value: string | undefined): number {
  const parsed = parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

export async function updateStreak(
  redis: RedisClient,
  username: string,
  currentDay: number
): Promise<StreakUpdate> {
  const key = playerKey(username);
  const [rawLastPlayed, rawStreak] = await Promise.all([
    redis.hGet(key, 'lastPlayedDay'),
    redis.hGet(key, 'streak'),
  ]);
  const lastPlayedDay = parseOr0(rawLastPlayed);
  const currentStreak = parseOr0(rawStreak);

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

  await redis.hSet(key, {
    streak: String(newStreak),
    lastPlayedDay: String(currentDay),
  });
  return { newStreak, lastPlayedDay: currentDay };
}
