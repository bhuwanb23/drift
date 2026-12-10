/**
 * DRIFT — API transport (Phase 5 §5.4)
 * --------------------------------------
 * Pure transport: URLs, headers, timeouts, JSON, typed errors. Knows
 * nothing about React or game state. Relative URLs only (Rule 3) — the
 * client and server are same-origin under Devvit.
 *
 * Retry policy: reads retry ONCE after 700ms on network/5xx; mutations
 * never auto-retry (a raced submit-score turns a blip into a confusing
 * "already played"). 429 gets a human message, never an instant retry.
 */
import type {
  DNAResponse,
  InitRequest,
  InitResponse,
  LeaderboardResponse,
  SplashResponse,
  SubmitScoreRequest,
  SubmitScoreResponse,
  VoteRequest,
  VoteResponse,
  VoteTalliesResponse,
} from '@shared/types';

export type ApiErrorKind = 'network' | 'http' | 'parse' | 'aborted';

/** Every failure mode, normalized — the UI branches on `kind`. */
export class ApiError extends Error {
  readonly code: number;
  readonly kind: ApiErrorKind;

  constructor(code: number, message: string, kind: ApiErrorKind) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.kind = kind;
  }
}

/** Normalize anything thrown inside the transport into an ApiError. */
export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof DOMException && error.name === 'AbortError') {
    return new ApiError(0, 'Request aborted', 'aborted');
  }
  return new ApiError(0, error instanceof Error ? error.message : String(error), 'network');
}

const REQUEST_TIMEOUT_MS = 10_000;
const READ_RETRY_DELAY_MS = 700;

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

interface RequestOptions {
  /** True for reads (init/leaderboard/dna/splash); false for mutations. */
  retry: boolean;
}

async function request<T>(
  path: string,
  init: RequestInit,
  options: RequestOptions
): Promise<T> {
  let attempt = 0;
  for (;;) {
    try {
      return await requestOnce<T>(path, init);
    } catch (error) {
      const apiError = toApiError(error);
      const retryable =
        options.retry &&
        attempt === 0 &&
        (apiError.kind === 'network' ||
          (apiError.kind === 'http' && apiError.code >= 500));
      if (!retryable) throw apiError;
      attempt += 1;
      await sleep(READ_RETRY_DELAY_MS);
    }
  }
}

async function requestOnce<T>(path: string, init: RequestInit): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  // The caller's signal (e.g. an effect cleanup) cancels this request too.
  const callerSignal = init.signal ?? undefined;
  const onCallerAbort = (): void => controller.abort();
  callerSignal?.addEventListener('abort', onCallerAbort);

  try {
    let response: Response;
    try {
      response = await fetch(path, { ...init, signal: controller.signal });
    } catch (error) {
      if (callerSignal?.aborted) throw new ApiError(0, 'Request aborted', 'aborted');
      if (timedOut) throw new ApiError(0, 'Request timed out', 'network');
      throw toApiError(error);
    }

    // Rule 1: parse defensively — a 500 from an unexpected place is HTML.
    const text = await response.text();
    let body: unknown = null;
    if (text.length > 0) {
      try {
        body = JSON.parse(text);
      } catch {
        if (response.ok) {
          throw new ApiError(0, 'Server returned invalid JSON', 'parse');
        }
      }
    }

    // Rule 2: surface the server's {error, code} message, not "Request failed".
    if (!response.ok) {
      const serverMessage = (body as { error?: string } | null)?.error;
      const message =
        response.status === 429
          ? 'Too many requests, try again in a moment.'
          : (serverMessage ?? `HTTP ${response.status}`);
      throw new ApiError(response.status, message, 'http');
    }

    if (body === null) {
      throw new ApiError(0, 'Empty response from server', 'parse');
    }
    return body as T;
  } finally {
    clearTimeout(timeoutId);
    callerSignal?.removeEventListener('abort', onCallerAbort);
  }
}

// ── Endpoint functions — one per route, typed at the boundary (Rule 4/5)

export function getSplash(username?: string, signal?: AbortSignal): Promise<SplashResponse> {
  const query = username ? `?username=${encodeURIComponent(username)}` : '';
  return request<SplashResponse>(
    `/api/splash${query}`,
    { signal: signal ?? null },
    { retry: true }
  );
}

export function postInit(username: string, signal?: AbortSignal): Promise<InitResponse> {
  const body: InitRequest = { username };
  return request<InitResponse>(
    '/api/init',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: signal ?? null,
    },
    { retry: true }
  );
}

export function postSubmitScore(payload: SubmitScoreRequest): Promise<SubmitScoreResponse> {
  // Mutation — never auto-retried.
  return request<SubmitScoreResponse>(
    '/api/submit-score',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    { retry: false }
  );
}

export function postVote(payload: VoteRequest): Promise<VoteResponse> {
  // Mutation — never auto-retried.
  return request<VoteResponse>(
    '/api/vote',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    { retry: false }
  );
}

/** Phase 9 §9.2: post-vote tally refresh (server gates on having voted). */
export function getVoteTallies(day?: number): Promise<VoteTalliesResponse> {
  const query = day !== undefined ? `?day=${day}` : '';
  return request<VoteTalliesResponse>(`/api/vote-tallies${query}`, {}, { retry: true });
}

export function getLeaderboard(day?: number, username?: string): Promise<LeaderboardResponse> {
  const params = new URLSearchParams();
  if (day !== undefined) params.set('day', String(day));
  if (username) params.set('username', username);
  const query = params.toString();
  return request<LeaderboardResponse>(
    `/api/leaderboard${query ? `?${query}` : ''}`,
    {},
    { retry: true }
  );
}

export function getDna(signal?: AbortSignal): Promise<DNAResponse> {
  return request<DNAResponse>('/api/dna', { signal: signal ?? null }, { retry: true });
}
