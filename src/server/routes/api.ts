/**
 * DRIFT — client-facing API routes (§4.3, 4.5, 4.7, 4.8, 4.10)
 * --------------------------------------------------------------
 * Mounted at /api by server/index.ts. Every handler: try/catch →
 * `{ error, code, field? }` shape (§4.13), never leaks raw errors.
 * Redis comes from the module import and is passed INTO services (Rules 1–2).
 */
import { redis, reddit } from '@devvit/web/server';
import { Hono } from 'hono';
import {
  DAY_KEY_TTL_SECONDS,
  LEADERBOARD_SIZE,
  MAX_MOVES,
  MAX_PLAUSIBLE_SCORE,
  SHARE_MAX_LENGTH,
} from '@shared/constants';
import { ALL_MUTATION_IDS, MUTATION_META } from '@shared/mutation-meta';
import type {
  DNANode,
  DNAResponse,
  GameResult,
  InitRequest,
  InitResponse,
  LeaderboardEntry,
  LeaderboardResponse,
  MutationId,
  PlayerState,
  SplashMutation,
  SplashResponse,
  SubmitScoreRequest,
  SubmitScoreResponse,
  VoteOption,
  VoteRequest,
  VoteResponse,
  VoteTalliesResponse,
} from '@shared/types';
import { getCurrentDay, getDayConfig } from '../services/gameService';
import {
  getPlayerRank,
  getLeaderboard,
  submitScore,
  getTotalPlayers,
} from '../services/scoreService';
import { effectiveStreak, updateStreak } from '../services/streakService';
import {
  castVote,
  getVoteChoice,
  getVoteTallies,
  hasVoted,
} from '../services/voteService';
import { jsonError } from '../utils/errors';
import {
  activeMutationsKey,
  dayPlayedKey,
  dayResultKey,
  dayScoresKey,
  dayVoteOptsKey,
  dayVotedKey,
  dnaKey,
  playerKey,
} from '../utils/redis-keys';

export const api = new Hono();

// ── Shared helpers ────────────────────────────────────────────────────

async function readBody<T>(c: { req: { json: () => Promise<T> } }): Promise<T | null> {
  try {
    return await c.req.json();
  } catch {
    return null;
  }
}

function parseOr0(value: string | undefined): number {
  const parsed = parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** In-memory MutationId validity (Phase 9 Guard 3a — before any Redis). */
function isKnownMutationId(value: unknown): value is MutationId {
  return typeof value === 'string' && (ALL_MUTATION_IDS as readonly string[]).includes(value);
}

/** Typed player hash → PlayerState with derived flags still false. */
function parsePlayer(username: string, fields: Record<string, string>): PlayerState {
  return {
    username,
    streak: parseOr0(fields.streak),
    lastPlayedDay: parseOr0(fields.lastPlayedDay),
    totalGames: parseOr0(fields.totalGames),
    bestScore: parseOr0(fields.bestScore),
    bestRank: parseOr0(fields.bestRank),
    highestStreak: parseOr0(fields.highestStreak),
    hasPlayedToday: false,
    hasVotedToday: false,
  };
}

/**
 * §4.5 step 7 share string. `topPercent` is rank-based ("Top 4%" for
 * rank 42/1203) — the GameResult.percentile field keeps its Phase 2
 * true-percentile definition; see runbook 18.
 */
function buildShareText(
  dayNumber: number,
  score: number,
  topPercent: number,
  streak: number,
  movesUsed: number,
  matchesMade: number
): string {
  const moveBlocks = '⬛'.repeat(Math.min(Math.max(movesUsed, 0), MAX_MOVES));
  const matchBlocks = '🟩'.repeat(Math.min(Math.max(matchesMade, 0), 5));
  const text =
    `DRIFT Day ${dayNumber} 🎯 ${score}pts | Top ${topPercent}% 🔥${streak} day streak\n` +
    `${moveBlocks}${matchBlocks}`;
  return text.length > SHARE_MAX_LENGTH ? `${text.slice(0, SHARE_MAX_LENGTH - 1)}…` : text;
}

/** Ballot → VoteOption[] (zero-fills unvoted options, marks winner). */
function buildVoteOptions(
  ballot: MutationId[],
  tallies: Record<string, number>,
  votedFor: MutationId | null
): VoteOption[] {
  const totalVotes = ballot.reduce((sum, id) => sum + (tallies[id] ?? 0), 0);
  let winner: MutationId | null = null;
  let best = 0;
  for (const id of ballot) {
    const count = tallies[id] ?? 0;
    if (count > best) {
      best = count;
      winner = id;
    }
  }
  return ballot.map((id) => {
    const meta = MUTATION_META[id];
    const voteCount = tallies[id] ?? 0;
    return {
      mutationId: id,
      emoji: meta.emoji,
      name: meta.name,
      description: meta.description,
      difficulty: meta.difficulty,
      voteCount,
      percentage: totalVotes > 0 ? Math.round((voteCount / totalVotes) * 1000) / 10 : 0,
      isWinning: id === winner && best > 0,
      userVotedFor: id === votedFor,
    };
  });
}

// ── POST /api/init (§4.3) ─────────────────────────────────────────────

api.post('/init', async (c) => {
  try {
    // Phase 5 amendment #3: identity is server-derived, never trusted
    // from the body (the client may still send username for logging).
    const username = await reddit.getCurrentUsername();
    if (!username) return jsonError(c, 401, 'Not authenticated');
    const body = await readBody<InitRequest>(c);
    if (!body) return jsonError(c, 400, 'Invalid JSON body');

    const currentDay = await getCurrentDay(redis);
    const dayConfig = await getDayConfig(redis, currentDay);
    if (!dayConfig) {
      // Day counter exists but config doesn't ⇒ install trigger never ran.
      return currentDay === 1
        ? jsonError(c, 503, 'Game not initialized')
        : jsonError(c, 404, 'Day config not found');
    }

    const playerFields = await redis.hGetAll(playerKey(username));
    const playerState = parsePlayer(username, playerFields);
    playerState.hasPlayedToday =
      (await redis.hGet(dayPlayedKey(currentDay), username)) !== undefined;
    playerState.hasVotedToday =
      (await redis.hGet(dayVotedKey(currentDay), username)) !== undefined;
    // Phase 8 §8.4: show what the streak WOULD be — a lapsed player sees 0
    // even though the stored value survives until their next submit.
    // READ-ONLY: never write the stored streak from init.
    playerState.streak = effectiveStreak(
      playerState.streak,
      playerState.lastPlayedDay,
      currentDay
    );

    // Phase 5 amendment #2: stored result for the read-only results screen.
    let todayResult: GameResult | null | undefined;
    if (playerState.hasPlayedToday) {
      todayResult = null;
      const stored = await redis.get(dayResultKey(currentDay, username));
      if (stored !== undefined) {
        try {
          const parsed: unknown = JSON.parse(stored);
          if (
            parsed !== null &&
            typeof parsed === 'object' &&
            typeof (parsed as GameResult).score === 'number'
          ) {
            todayResult = parsed as GameResult;
          }
        } catch (error) {
          console.error('[POST /api/init] todayResult JSON unreadable:', error);
        }
      }
    }

    const dnaRaw = await redis.get(dnaKey());
    let dna: DNANode[] = [];
    if (dnaRaw !== undefined) {
      try {
        const parsed: unknown = JSON.parse(dnaRaw);
        if (Array.isArray(parsed)) dna = parsed as DNANode[];
      } catch (error) {
        console.error('[POST /api/init] dna JSON unreadable:', error);
      }
    }

    // Phase 9 §9.5: returning voters learn WHICH option they chose and
    // see the tally snapshot. Never for non-voters (anchoring bias).
    let userVotedFor: MutationId | null | undefined;
    let voteTallies: Record<string, number> | null | undefined;
    if (playerState.hasVotedToday) {
      userVotedFor = await getVoteChoice(redis, currentDay, username);
      voteTallies = await getVoteTallies(redis, currentDay);
    }

    const top = await redis.zRange(dayScoresKey(currentDay), 0, 0, {
      by: 'rank',
      reverse: true,
    });

    const response: InitResponse = {
      dayConfig,
      playerState,
      topScore: top[0]?.score ?? 0,
      dna,
      ...(todayResult !== undefined ? { todayResult } : {}),
      ...(userVotedFor !== undefined ? { userVotedFor } : {}),
      ...(voteTallies !== undefined ? { voteTallies } : {}),
    };
    return c.json<InitResponse>(response);
  } catch (error) {
    console.error('[POST /api/init]', error);
    return jsonError(c, 500, 'Internal server error');
  }
});

// ── POST /api/submit-score (§4.5) ─────────────────────────────────────

api.post('/submit-score', async (c) => {
  try {
    // Phase 5 amendment #3: identity from server context, not body.
    const username = await reddit.getCurrentUsername();
    if (!username) return jsonError(c, 401, 'Not authenticated');
    const body = await readBody<SubmitScoreRequest>(c);
    if (!body) return jsonError(c, 400, 'Invalid JSON body');

    const currentDay = await getCurrentDay(redis);
    // Phase 10 midnight-race fix: a game started on Day N may finish just
    // after the rollover — Day N submissions stay valid for one day and
    // land in Day N's keys, never Day N+1's.
    if (
      !Number.isInteger(body.dayNumber) ||
      body.dayNumber < 1 ||
      body.dayNumber < currentDay - 1 ||
      body.dayNumber > currentDay
    ) {
      return jsonError(
        c,
        409,
        `Score submitted for wrong day — today is Day ${currentDay}`,
        'dayNumber'
      );
    }
    const gameDay = body.dayNumber;

    // THE double-play guard (§4.5 step 3): hash membership is our atomic lock.
    const alreadyPlayed = await redis.hGet(dayPlayedKey(gameDay), username);
    if (alreadyPlayed !== undefined) return jsonError(c, 409, 'Already played today');

    const { score, movesUsed, scoreBreakdown } = body;
    if (!Number.isFinite(score) || score < 0 || score > MAX_PLAUSIBLE_SCORE) {
      return jsonError(c, 400, 'Score out of plausible range', 'score');
    }
    if (!Number.isInteger(movesUsed) || movesUsed < 0 || movesUsed > MAX_MOVES) {
      return jsonError(c, 400, 'movesUsed out of range', 'movesUsed');
    }
    if (!scoreBreakdown || scoreBreakdown.total !== score) {
      return jsonError(c, 400, 'Score breakdown does not sum to score', 'scoreBreakdown');
    }

    const { rank, totalPlayers } = await submitScore(
      redis,
      gameDay,
      username,
      score,
      scoreBreakdown
    );

    const { newStreak } = await updateStreak(redis, username, gameDay);

    // Profile stats (§4.5 step 6).
    const playerKeyname = playerKey(username);
    await redis.hIncrBy(playerKeyname, 'totalGames', 1);
    const profileFields = await redis.hGetAll(playerKeyname);
    const writes: Record<string, string> = {};
    if (score > parseOr0(profileFields.bestScore)) writes.bestScore = String(score);
    const currentBestRank = parseOr0(profileFields.bestRank);
    if (rank < currentBestRank || currentBestRank === 0) writes.bestRank = String(rank);
    if (Object.keys(writes).length > 0) await redis.hSet(playerKeyname, writes);

    // Re-read for the response's updatedPlayerState.
    const updatedFields = await redis.hGetAll(playerKeyname);
    const updatedPlayerState = parsePlayer(username, updatedFields);
    updatedPlayerState.hasPlayedToday = true;
    updatedPlayerState.hasVotedToday =
      (await redis.hGet(dayVotedKey(gameDay), username)) !== undefined;

    const percentile =
      totalPlayers > 0 ? Math.round(((totalPlayers - rank) / totalPlayers) * 100) : 0;
    // Share string "Top N%": smallest N that still contains your rank —
    // rank 1 of 1 → "Top 1%", rank 42/1203 → "Top 4%" (spec example).
    const topPercent =
      totalPlayers > 0 ? Math.floor(((rank - 1) / totalPlayers) * 100) + 1 : 1;

    const result: GameResult = {
      score,
      movesUsed,
      movesRemaining: MAX_MOVES - movesUsed,
      matchesMade: body.matchesMade,
      longestCombo: body.longestCombo,
      rank,
      totalPlayers,
      percentile,
      scoreBreakdown,
    };

    const shareText = buildShareText(
      gameDay,
      score,
      topPercent,
      newStreak,
      movesUsed,
      body.matchesMade
    );

    // Phase 5 amendment #2: persist the full result so returning players
    // see real numbers on the read-only results screen.
    const resultKey = dayResultKey(gameDay, username);
    await redis.set(resultKey, JSON.stringify(result));
    await redis.expire(resultKey, DAY_KEY_TTL_SECONDS);

    const response: SubmitScoreResponse = { result, updatedPlayerState, shareText };
    return c.json<SubmitScoreResponse>(response);
  } catch (error) {
    console.error('[POST /api/submit-score]', error);
    return jsonError(c, 500, 'Internal server error');
  }
});

// ── POST /api/vote (§4.7) ─────────────────────────────────────────────

api.post('/vote', async (c) => {
  try {
    // Phase 5 amendment #3: identity from server context, not body.
    const username = await reddit.getCurrentUsername();
    if (!username) return jsonError(c, 401, 'Not authenticated');
    const body = await readBody<VoteRequest>(c);
    if (!body) return jsonError(c, 400, 'Invalid JSON body');

    // ── Guard rails (§9.6) — executed in the specified order ──────────
    const currentDay = await getCurrentDay(redis);

    // Guard 4 — day sanity: stale tab (past) = 410 Gone; future = 400.
    if (body.dayNumber < currentDay) {
      return jsonError(c, 410, `Voting for Day ${body.dayNumber} has closed`);
    }
    if (body.dayNumber > currentDay) {
      return jsonError(c, 400, 'Invalid day number', 'dayNumber');
    }

    // Guard 3a — MutationId type validity (in-memory, before Redis).
    if (!isKnownMutationId(body.mutationId)) {
      return jsonError(c, 400, 'Invalid vote option', 'mutationId');
    }

    // Guard 3b — stored ballot is the authority. Missing/expired key =
    // 410 (the resource existed and is permanently gone).
    const rawBallot = await redis.get(dayVoteOptsKey(currentDay));
    if (rawBallot === undefined) {
      return jsonError(c, 410, 'Voting options not available');
    }
    let ballot: MutationId[];
    try {
      const parsed: unknown = JSON.parse(rawBallot);
      if (!Array.isArray(parsed)) throw new Error('not an array');
      ballot = parsed as MutationId[];
    } catch {
      return jsonError(c, 410, 'Voting options not available');
    }
    if (!ballot.includes(body.mutationId)) {
      return jsonError(c, 400, 'Invalid vote option', 'mutationId');
    }

    // Guard 5 — extinction validity: the ballot must reference live
    // mutations (desync guard for the midnight removal step).
    const dayConfigNow = await getDayConfig(redis, currentDay);
    if (dayConfigNow?.isExtinction === true) {
      const rawActive = await redis.get(activeMutationsKey());
      let active: MutationId[] = [];
      try {
        const parsed: unknown = rawActive === undefined ? [] : JSON.parse(rawActive);
        if (Array.isArray(parsed)) active = parsed as MutationId[];
      } catch {
        active = [];
      }
      if (!active.includes(body.mutationId)) {
        return jsonError(c, 400, 'Invalid vote option', 'mutationId');
      }
    }

    // Guard 1 — must have played (403 = authenticated but not permitted).
    const played = await redis.hGet(dayPlayedKey(currentDay), username);
    if (played === undefined) {
      return jsonError(c, 403, "You must complete today's puzzle before voting");
    }

    // Guard 2 — atomic double-vote: hSetNX returns 1 only for the first
    // writer (same0/1 semantics as SADD — spec's atomic mark, adapted to
    // this platform's HASH-based membership). A racing second request
    // gets 0 here and can never reach hIncrBy.
    const marked = await redis.hSetNX(dayVotedKey(currentDay), username, '1');
    if (marked === 0) {
      return jsonError(c, 409, 'Already voted today');
    }
    await redis.expire(dayVotedKey(currentDay), DAY_KEY_TTL_SECONDS);

    const tallies = await castVote(redis, currentDay, username, body.mutationId);
    const updatedOptions = buildVoteOptions(ballot, tallies, body.mutationId);

    const response: VoteResponse = {
      success: true,
      updatedOptions,
      message: 'Vote cast! 🗳️',
    };
    return c.json<VoteResponse>(response);
  } catch (error) {
    console.error('[POST /api/vote]', error);
    return jsonError(c, 500, 'Internal server error');
  }
});

// ── GET /api/vote-tallies (Phase 9 §9.2 refresh) ──────────────────────

/**
 * Lightweight tally snapshot for the "Refresh tallies" link. GATED on
 * having voted: counts must never be visible before a vote lands
 * (anchoring bias — §9.2 VoteBar "Real-Time vs. Snapshot").
 */
api.get('/vote-tallies', async (c) => {
  try {
    const username = await reddit.getCurrentUsername();
    if (!username) return jsonError(c, 401, 'Not authenticated');

    const dayParam = c.req.query('day');
    let dayNumber: number;
    if (dayParam !== undefined && dayParam !== '') {
      const parsed = parseInt(dayParam, 10);
      if (!Number.isFinite(parsed) || parsed < 1) {
        return jsonError(c, 400, 'Invalid day parameter', 'day');
      }
      dayNumber = parsed;
    } else {
      dayNumber = await getCurrentDay(redis);
    }

    if (!(await hasVoted(redis, dayNumber, username))) {
      return jsonError(c, 403, 'You must vote before viewing tallies');
    }

    const tallies = await getVoteTallies(redis, dayNumber);
    const totalVotes = Object.values(tallies).reduce((sum, n) => sum + n, 0);
    const response: VoteTalliesResponse = { dayNumber, tallies, totalVotes };
    return c.json<VoteTalliesResponse>(response);
  } catch (error) {
    console.error('[GET /api/vote-tallies]', error);
    return jsonError(c, 500, 'Internal server error');
  }
});

// ── GET /api/leaderboard (§4.8) ───────────────────────────────────────

api.get('/leaderboard', async (c) => {
  try {
    const username = c.req.query('username')?.trim();
    const dayParam = c.req.query('day');

    let dayNumber: number;
    if (dayParam !== undefined && dayParam !== '') {
      const parsed = parseInt(dayParam, 10);
      if (!Number.isFinite(parsed) || parsed < 1) {
        return jsonError(c, 400, 'Invalid day parameter', 'day');
      }
      dayNumber = parsed;
    } else {
      dayNumber = await getCurrentDay(redis);
    }

    const entries: LeaderboardEntry[] = await getLeaderboard(
      redis,
      dayNumber,
      LEADERBOARD_SIZE
    );

    let playerEntry: LeaderboardEntry | null = null;
    if (username) {
      const index = entries.findIndex((entry) => entry.username === username);
      if (index >= 0) {
        const existing = entries[index];
        if (existing) {
          const marked: LeaderboardEntry = { ...existing, isCurrentPlayer: true };
          entries[index] = marked;
          playerEntry = marked;
        }
      } else {
        const rank = await getPlayerRank(redis, dayNumber, username);
        if (rank !== null) {
          const scoreResult = await redis.zScore(dayScoresKey(dayNumber), username);
          playerEntry = {
            rank,
            username,
            score: scoreResult ?? 0,
            isCurrentPlayer: true,
          };
        }
      }
    }

    const totalPlayers = await getTotalPlayers(redis, dayNumber);
    const response: LeaderboardResponse = { entries, playerEntry, totalPlayers };
    return c.json<LeaderboardResponse>(response);
  } catch (error) {
    console.error('[GET /api/leaderboard]', error);
    return jsonError(c, 500, 'Internal server error');
  }
});

// ── GET /api/dna (§4.10) ──────────────────────────────────────────────

api.get('/dna', async (c) => {
  try {
    const raw = await redis.get(dnaKey());
    let dna: DNANode[] = [];
    if (raw !== undefined) {
      try {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) dna = parsed as DNANode[];
      } catch (error) {
        console.error('[GET /api/dna] dna JSON unreadable:', error);
      }
    }
    // Changes at most once/day (midnight rollover) — safe to cache briefly.
    c.header('Cache-Control', 'max-age=3600');
    const response: DNAResponse = { dna, currentDay: await getCurrentDay(redis) };
    return c.json<DNAResponse>(response);
  } catch (error) {
    console.error('[GET /api/dna]', error);
    return jsonError(c, 500, 'Internal server error');
  }
});

// ── GET /api/splash (Phase 5 amendment #1) ────────────────────────────

/**
 * Slim payload for the inline preview: day number, active mutation
 * badges, optional streak. Best-effort by design — even an uninitialized
 * server answers 200 with day + empty mutations so the splash's play
 * button is never gated on this call (client falls back at 800ms anyway).
 * Streak comes from `?username=` (display-only; no mutation possible).
 */
api.get('/splash', async (c) => {
  try {
    const currentDay = await getCurrentDay(redis);
    const dayConfig = await getDayConfig(redis, currentDay);

    let streak: number | undefined;
    const username = c.req.query('username')?.trim();
    if (username) {
      const raw = await redis.hGet(playerKey(username), 'streak');
      const parsed = parseInt(raw ?? '', 10);
      if (Number.isFinite(parsed) && parsed > 0) streak = parsed;
    }

    const activeMutations: SplashMutation[] = (dayConfig?.activeMutations ?? []).map((id) => ({
      id,
      emoji: MUTATION_META[id].emoji,
      name: MUTATION_META[id].name,
    }));

    const response: SplashResponse = {
      dayNumber: currentDay,
      isExtinction: dayConfig?.isExtinction ?? false,
      activeMutations,
      ...(streak !== undefined ? { streak } : {}),
    };
    return c.json<SplashResponse>(response);
  } catch (error) {
    console.error('[GET /api/splash]', error);
    return jsonError(c, 500, 'Internal server error');
  }
});
