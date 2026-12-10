/**
 * DRIFT — moderator menu handlers (§4.12)
 * ----------------------------------------
 * Mounted at /internal/menu. devvit.json points the subreddit mod-menu
 * item at POST /internal/menu/create-post (moderator-only).
 *
 * Dedup: one post per day via postIdKey(day) — a second click returns 409.
 * Success carries navigateTo so Devvit opens the freshly created post.
 */
import { context, redis, reddit } from '@devvit/web/server';
import { Hono } from 'hono';
import { DAY_KEY_TTL_SECONDS } from '@shared/constants';
import { getCurrentDay, getDayConfig } from '../services/gameService';
import {
  FORCE_WINDOW_MS,
  runDailyAdvance,
} from '../services/dailyAdvanceService';
import type { RedditGate } from '../services/dailyAdvanceService';
import { jsonError } from '../utils/errors';
import { postIdKey } from '../utils/redis-keys';

export const menu = new Hono();

menu.post('/create-post', async (c) => {
  try {
    const dayNumber = await getCurrentDay(redis);
    const dayConfig = await getDayConfig(redis, dayNumber);
    if (!dayConfig) return jsonError(c, 503, 'Game not initialized');

    const existingPostId = await redis.get(postIdKey(dayNumber));
    if (existingPostId !== undefined) {
      return jsonError(c, 409, 'Post already created for today');
    }

    const post = await reddit.submitCustomPost({
      title: `🎮 DRIFT — Day ${dayNumber} | Today's Puzzle is Live`,
      subredditName: context.subredditName,
    });

    const postUrl = `https://www.reddit.com/r/${context.subredditName}/comments/${post.id}`;
    const key = postIdKey(dayNumber);
    await redis.set(key, post.id);
    await redis.expire(key, DAY_KEY_TTL_SECONDS);

    console.log(`[menu] create-post: Day ${dayNumber} → ${post.id}`);
    return c.json({ success: true, postId: post.id, postUrl, navigateTo: postUrl }, 200);
  } catch (error) {
    console.error('[menu] create-post failed:', error);
    return jsonError(c, 500, 'Failed to create post');
  }
});

/**
 * §10.6 — ⚡ [DEV] Force Advance Day. Calls the SAME runDailyAdvance as
 * the cron (Approach A) with the shorter 5-minute double-tap window.
 * The menu entry is gated `forUserType: moderator` platform-side; the
 * handler has no role API available for a second check (D-note 24).
 * Success returns navigateTo so Devvit opens the freshly created post —
 * the mod's visible "✓ Advanced to Day N" feedback.
 */
menu.post('/force-advance', async (c) => {
  try {
    const result = await runDailyAdvance(redis, reddit as unknown as RedditGate, {
      windowMs: FORCE_WINDOW_MS,
      subredditName: context.subredditName,
      source: 'menu',
    });
    if (result.success && result.postId) {
      const postUrl = `https://www.reddit.com/r/${context.subredditName}/comments/${result.postId}`;
      return c.json({ ...result, navigateTo: postUrl }, 200);
    }
    return c.json(result, 200);
  } catch (error) {
    console.error('[menu] force-advance failed:', error);
    return jsonError(c, 500, 'Force advance failed');
  }
});
