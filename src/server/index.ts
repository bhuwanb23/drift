/**
 * DRIFT — server entry point (§4.1)
 * ----------------------------------
 * Creates the Hono app, applies global middleware (request log + error
 * boundary), mounts the four route groups, and registers with the Devvit
 * runtime via serve(). No CORS — Devvit Web handles origins internally.
 * No module-level mutable state — cold-start safe; everything persists
 * in Redis.
 */
import { serve } from '@hono/node-server';
import { createServer, getServerPort } from '@devvit/web/server';
import { Hono } from 'hono';
import { api } from './routes/api';
import { menu } from './routes/menu';
import { scheduler } from './routes/scheduler';
import { triggers } from './routes/triggers';

const app = new Hono();
const internal = new Hono();

// Request log — primary debugging tool during devvit playtest (§4.1).
app.use('*', async (c, next) => {
  await next();
  console.log(`[http] ${c.req.method} ${c.req.path} → ${c.res.status}`);
});

// Error boundary — nothing escapes to Devvit as an unhandled rejection.
app.onError((error, c) => {
  console.error('[http] unhandled error:', error);
  return c.json({ error: 'Internal server error', code: 500 }, 500);
});
app.notFound((c) => c.json({ error: 'Not found', code: 404 }, 404));

internal.route('/menu', menu);
internal.route('/triggers', triggers);
internal.route('/scheduler', scheduler);

app.route('/api', api);
app.route('/internal', internal);

serve({
  fetch: app.fetch,
  createServer,
  port: getServerPort(),
});
