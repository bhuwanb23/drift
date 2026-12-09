/**
 * DRIFT — Devvit trigger handlers (§4.11)
 * ----------------------------------------
 * Mounted at /internal/triggers. Triggers ALWAYS return 2xx (Devvit may
 * retry on failure) — errors are logged and reported in the body.
 *
 * onAppInstall: initialize Day 1 Redis state only. NO auto-post (§4.11
 * decision) — the mod creates the first post via the menu item.
 */
import { redis } from '@devvit/web/server';
import { Hono } from 'hono';
import { getCurrentDay, initializeDay1 } from '../services/gameService';
import { currentDayKey } from '../utils/redis-keys';

export const triggers = new Hono();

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
    return c.json(
      { success: true, message: 'DRIFT initialized. Day 1 config written.' },
      200
    );
  } catch (error) {
    // Never non-2xx from a trigger handler (§4.11).
    console.error('[trigger] on-app-install failed:', error);
    return c.json({ success: false, message: 'Initialization failed' }, 200);
  }
});
