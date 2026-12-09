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
