/**
 * DRIFT — Consistent error responses (§4.13)
 * -------------------------------------------
 * Every error body in the server is `{ error, code, field? }` with the
 * HTTP status mirroring `code`. Services throw plain Errors; route
 * handlers catch and funnel through jsonError().
 */
import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

export type ApiError = {
  error: string;
  code: number;
  field?: string;
};

export function jsonError(
  c: Context,
  code: ContentfulStatusCode,
  error: string,
  field?: string
): Response {
  const body: ApiError = field !== undefined ? { error, code, field } : { error, code };
  return c.json(body, code);
}
