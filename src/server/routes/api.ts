/**
 * DRIFT — client-facing API routes (§4.3, 4.5, 4.7, 4.8, 4.10)
 * --------------------------------------------------------------
 * Mounted at /api by server/index.ts. Every handler: try/catch →
 * `{ error, code, field? }` shape (§4.13), never leaks raw errors.
 * Redis comes from the module import and is passed INTO services (Rules 1–2).
 */
import { redis } from '@devvit/web/server';
import { Hono } from 'hono';
import {
  LEADERBOARD_SIZE,
  MAX_MOVES,
  MAX_PLAUSIBLE_SCORE,
  SHARE_MAX_LENGTH,
} from '@shared/constants';
import { MUTATION_META } from '@shared/mutation-meta';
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
  SubmitScoreRequest,
  SubmitScoreResponse,
  VoteOption,
  VoteRequest,
  VoteResponse,
} from '@shared/types';
import { getCurrentDay, getDayConfig } from '../services/gameService';
import {
  getPlayerRank,
  getLeaderboard,
  submitScore,
  getTotalPlayers,
} from '../services/scoreService';
import { updateStreak } from '../services/streakService';
import { castVote, hasVoted, readVoteOptions } from '../services/voteService';
import { jsonError } from '../utils/errors';
import {
  dayPlayedKey,
  dayScoresKey,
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

/** Typed player hash → PlayerState with derived flags still false. */
function parsePlayer(username: string, fields: Record<string, string>): PlayerState {
  return {
    username,
    streak: parseOr0(fields.streak),
    lastPlayedDay: parseOr0(fields.lastPlayedDay),
    totalGames: parseOr0(fields.totalGames),
    bestScore: parseOr0(fields.bestScore),
    bestRank: parseOr0(fields.bestRank),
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
    const body = await readBody<InitRequest>(c);
    if (!body) return jsonError(c, 400, 'Invalid JSON body');
    const username = body.username?.trim();
    if (!username) return jsonError(c, 401, 'Not authenticated');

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

    const top = await redis.zRange(dayScoresKey(currentDay), 0, 0, {
      by: 'rank',
      reverse: true,
    });

    const response: InitResponse = {
      dayConfig,
      playerState,
      topScore: top[0]?.score ?? 0,
      dna,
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
    const body = await readBody<SubmitScoreRequest>(c);
    if (!body) return jsonError(c, 400, 'Invalid JSON body');
    const username = body.username?.trim();
    if (!username) return jsonError(c, 401, 'Not authenticated');

    const currentDay = await getCurrentDay(redis);
    if (body.dayNumber !== currentDay) {
      return jsonError(
        c,
        409,
        `Score submitted for wrong day — today is Day ${currentDay}`,
        'dayNumber'
      );
    }

    // THE double-play guard (§4.5 step 3): hash membership is our atomic lock.
    const alreadyPlayed = await redis.hGet(dayPlayedKey(currentDay), username);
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
      currentDay,
      username,
      score,
      scoreBreakdown
    );

    const { newStreak } = await updateStreak(redis, username, currentDay);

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
      (await redis.hGet(dayVotedKey(currentDay), username)) !== undefined;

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
      currentDay,
      score,
      topPercent,
      newStreak,
      movesUsed,
      body.matchesMade
    );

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
    const body = await readBody<VoteRequest>(c);
    if (!body) return jsonError(c, 400, 'Invalid JSON body');
    const username = body.username?.trim();
    if (!username) return jsonError(c, 401, 'Not authenticated');

    const currentDay = await getCurrentDay(redis);
    if (body.dayNumber !== currentDay) {
      return jsonError(c, 409, 'Wrong day number', 'dayNumber');
    }

    // Must-have-played (§4.7 step 3) — voters must have faced the puzzle.
    const played = await redis.hGet(dayPlayedKey(currentDay), username);
    if (played === undefined) {
      return jsonError(c, 403, "You must play today's puzzle before voting");
    }

    if (await hasVoted(redis, currentDay, username)) {
      return jsonError(c, 409, 'Already voted today');
    }

    const ballot = await readVoteOptions(redis, currentDay);
    if (!ballot.includes(body.mutationId)) {
      return jsonError(c, 400, 'Invalid vote option', 'mutationId');
    }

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
    const response: DNAResponse = { dna };
    return c.json<DNAResponse>(response);
  } catch (error) {
    console.error('[GET /api/dna]', error);
    return jsonError(c, 500, 'Internal server error');
  }
});
