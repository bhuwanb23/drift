/**
 * DRIFT — useDevvit (Phase 5 §5.3)
 * ----------------------------------
 * The React-facing layer: loading/error state, typed actions, context
 * accessors. Knows nothing about URLs or fetch (that's utils/api.ts) and
 * no state-machine logic (that's App.tsx). Identity comes from the Devvit
 * client context — an empty username is the authoritative logged-out
 * signal; the server independently derives identity from ITS context.
 */
import { context } from '@devvit/web/client';
import { useCallback, useRef, useState } from 'react';
import type {
  DNAResponse,
  InitResponse,
  LeaderboardResponse,
  SubmitScoreRequest,
  SubmitScoreResponse,
  VoteRequest,
  VoteResponse,
} from '@shared/types';
import {
  ApiError,
  getDna,
  getLeaderboard,
  postInit,
  postSubmitScore,
  postVote,
  toApiError,
} from '../utils/api';

export function useDevvit(): {
  isLoading: boolean;
  error: ApiError | null;
  lastErrorCode: number | null;
  username: string;
  postId: string | undefined;
  subredditName: string;
  fetchInit: (signal?: AbortSignal) => Promise<InitResponse>;
  submitScore: (payload: SubmitScoreRequest) => Promise<SubmitScoreResponse>;
  castVote: (payload: VoteRequest) => Promise<VoteResponse>;
  fetchLeaderboard: (day?: number) => Promise<LeaderboardResponse>;
  fetchDNA: (signal?: AbortSignal) => Promise<DNAResponse>;
  clearError: () => void;
} {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  // In-flight counter: StrictMode's double-invoked effects overlap, and
  // only the LAST completion may clear the flag.
  const inFlight = useRef(0);

  const run = useCallback(async <T,>(action: () => Promise<T>): Promise<T> => {
    inFlight.current += 1;
    setIsLoading(true);
    setError(null);
    try {
      return await action();
    } catch (raw) {
      const apiError = toApiError(raw);
      // Aborted requests are silent — never shown to the user.
      if (apiError.kind !== 'aborted') setError(apiError);
      throw apiError;
    } finally {
      inFlight.current -= 1;
      if (inFlight.current <= 0) {
        inFlight.current = 0;
        setIsLoading(false);
      }
    }
  }, []);

  const fetchInit = useCallback(
    (signal?: AbortSignal) => run(() => postInit(context.username ?? '', signal)),
    [run]
  );
  const submitScore = useCallback(
    (payload: SubmitScoreRequest) => run(() => postSubmitScore(payload)),
    [run]
  );
  const castVote = useCallback((payload: VoteRequest) => run(() => postVote(payload)), [run]);
  const fetchLeaderboard = useCallback(
    (day?: number) => run(() => getLeaderboard(day, context.username)),
    [run]
  );
  const fetchDNA = useCallback((signal?: AbortSignal) => run(() => getDna(signal)), [run]);
  const clearError = useCallback(() => setError(null), []);

  return {
    isLoading,
    error,
    lastErrorCode: error?.code ?? null,
    username: context.username ?? '',
    postId: context.postId,
    subredditName: context.subredditName ?? '',
    fetchInit,
    submitScore,
    castVote,
    fetchLeaderboard,
    fetchDNA,
    clearError,
  };
}
