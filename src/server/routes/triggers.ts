/**
 * DRIFT — Devvit trigger handlers (§4.11)
 * ----------------------------------------
 * Mounted at /internal/triggers. Triggers ALWAYS return 2xx (Devvit may
 * retry on failure) — errors are logged and reported in the body.
 *
 * onAppInstall: initialize Day 1 Redis state only. NO auto-post (§4.11
 * decision) — the mod creates the first post via the menu item.
 */
import { context, redis, reddit } from '@devvit/web/server';
import { Hono } from 'hono';
import { DAY_KEY_TTL_SECONDS } from '@shared/constants';
import { getCurrentDay, initializeDay1 } from '../services/gameService';
import { currentDayKey, postIdKey } from '../utils/redis-keys';

export const triggers = new Hono();

/**
 * onAppInstall (§4.11 + Phase 10 §10.4): Day 1 state, then attempt the
 * founding post. Post failure never fails the install (§10.4 Step 6) —
 * the mod recreates it via "Create DRIFT Daily Post".
 */
triggers.post('/on-app-install', async (c) => {
  try {
    const existing = await redis.get(currentDayKey());
    if (existing !== undefined) {
      const day = await getCurrentDay(redis);
      return c.json(
        { success: true, message: `Already initialized (Day ${day})` },
        200
      );
    }

    await initializeDay1(redis);
    console.log('[trigger] on-app-install: Day 1 config written');

    let firstPost: string | undefined;
    try {
      const post = await reddit.submitCustomPost({
        title: '🧬 DRIFT — Day 1 | The Evolution Begins',
        subredditName: context.subredditName,
      });
      const key = postIdKey(1);
      await redis.set(key, post.id);
      await redis.expire(key, DAY_KEY_TTL_SECONDS);
      firstPost = post.id;
      console.log(`[trigger] on-app-install: first post → ${post.id}`);
    } catch (error) {
      console.error(
        `[trigger] on-app-install: first post creation failed: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }

    return c.json(
      {
        success: true,
        message: firstPost
          ? 'DRIFT initialized. Day 1 ready.'
          : 'DRIFT initialized. Day 1 ready. (First post failed — create it via the menu.)',
        ...(firstPost !== undefined ? { firstPost } : {}),
      },
      200
    );
  } catch (error) {
    // Never non-2xx from a trigger handler (§4.11).
    console.error('[trigger] on-app-install failed:', error);
    return c.json({ success: false, message: 'Initialization failed' }, 200);
  }
});
