/**
 * DRIFT — scheduler job handlers (§4.1 group; Phase 10 §10.1)
 * -------------------------------------------------------------
 * devvit.json registers daily-advance on `0 0 * * *` (midnight UTC).
 * Devvit POSTs here with internal auth; a non-2xx answer may cause a
 * retry/flag, so this route ALWAYS answers 200 — failures land in the
 * body (`success: false`) and in the logs, which are the error channel
 * for /internal routes (§10.1 critical rule).
 *
 * Logic lives in dailyAdvanceService.runDailyAdvance (Approach A from
 * §10.6 — shared with the force-advance menu item, no HTTP loopback).
 */
import { context, redis, reddit } from '@devvit/web/server';
import { Hono } from 'hono';
import {
  runDailyAdvance,
  SCHEDULER_WINDOW_MS,
} from '../services/dailyAdvanceService';
import type { RedditGate } from '../services/dailyAdvanceService';

export const scheduler = new Hono();

scheduler.post('/daily-advance', async (c) => {
  try {
    const result = await runDailyAdvance(redis, reddit as unknown as RedditGate, {
      windowMs: SCHEDULER_WINDOW_MS,
      subredditName: context.subredditName,
      source: 'scheduler',
    });
    return c.json(result, 200);
  } catch (error) {
    // Belt-and-braces: runDailyAdvance never throws, but /internal must
    // still answer 2xx if something unforeseen explodes above it.
    console.error('[scheduler] daily-advance failed:', error);
    return c.json({ success: false, message: 'Scheduler error' }, 200);
  }
});
