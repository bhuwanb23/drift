/**
 * DRIFT — route verification (Phase 4 exit checklist)
 * ----------------------------------------------------
 * Bundled by esbuild with --alias:@devvit/web/server=./src/server/__tests__/
 * mock-devvit.ts, so the REAL route/service code runs against in-memory
 * Redis/Reddit/context stand-ins. Exercises every HTTP route, every guard,
 * and the direct services — then exits 0/1.
 *
 * Assembly (mounts + middleware + boundary) mirrors server/index.ts; the
 * live playtest separately proves index.ts boots for real (runbook 18).
 */
import { Hono } from 'hono';
import { ALL_MUTATION_IDS, MUTATION_META } from '@shared/mutation-meta';
import { DAY_KEY_TTL_SECONDS } from '@shared/constants';
import type { InitResponse, LeaderboardResponse, SubmitScoreResponse, VoteResponse } from '@shared/types';
import { api } from '../routes/api';
import { menu } from '../routes/menu';
import { scheduler } from '../routes/scheduler';
import { triggers } from '../routes/triggers';
import { generateDayConfig, getCurrentDay, getDayConfig, seedForDay } from '../services/gameService';
import { updateStreak } from '../services/streakService';
import { castVote, getWinningMutation, readVoteOptions } from '../services/voteService';
import { activeMutationsKey, currentDayKey, dayConfigKey, dayPlayedKey, dayScoresKey, dayVoteOptsKey, dayVotesKey, dnaKey, mutationHistoryKey, playerKey } from '../utils/redis-keys';
import { mockRedis, mockReddit } from './mock-devvit';

// ── Assembly (mirrors server/index.ts) ────────────────────────────────

const app = new Hono();
const internal = new Hono();

app.use('*', async (c, next) => {
  await next();
  console.log(`[http] ${c.req.method} ${c.req.path} → ${c.res.status}`);
});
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

// ── Assertion helpers ─────────────────────────────────────────────────

let checks = 0;
let failures = 0;

function check(condition: boolean, label: string): void {
  checks += 1;
  if (!condition) {
    failures += 1;
    console.log(`  ✗ FAIL: ${label}`);
  }
}

function section(name: string): void {
  console.log(`\n── ${name}`);
}

type PostResult = { status: number; body: Record<string, unknown> };

async function post(path: string, body: unknown): Promise<PostResult> {
  const response = await app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

async function postRaw(path: string, raw: string): Promise<PostResult> {
  const response = await app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: raw,
  });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

async function get(path: string): Promise<{ status: number; body: Record<string, unknown>; headers: Headers }> {
  const response = await app.request(path);
  return {
    status: response.status,
    body: (await response.json()) as Record<string, unknown>,
    headers: response.headers,
  };
}

function errorCode(body: Record<string, unknown>): number {
  return typeof body.code === 'number' ? body.code : -1;
}

async function expectError(result: PostResult, status: number, label: string): Promise<void> {
  check(result.status === status, `${label} → status ${status} (got ${result.status})`);
  check(errorCode(result.body) === status, `${label} → body.code mirrors status`);
  check(typeof result.body.error === 'string', `${label} → {error} message present`);
}

// ── Test state ────────────────────────────────────────────────────────

const validBreakdown = (total: number) => ({
  matchPoints: total,
  comboBonus: 0,
  mutationBonus: 0,
  mutationPenalty: 0,
  movesBonus: 0,
  total,
});

const aliceScore = {
  username: 'alice',
  dayNumber: 1,
  score: 1200,
  movesUsed: 10,
  matchesMade: 6,
  longestCombo: 2,
  scoreBreakdown: validBreakdown(1200),
};

let ballot: string[] = [];

async function run(): Promise<void> {
  // ── S1: assembly, auth, uninitialized ───────────────────────────────
  section('S1 — assembly / auth / uninitialized');
  mockRedis.reset();
  mockReddit.submitCount = 0;

  await expectError(await postRaw('/api/init', 'not-json'), 400, 'init malformed body');
  await expectError(await post('/api/init', {}), 401, 'init no username');
  await expectError(await post('/api/init', { username: '   ' }), 401, 'init blank username');
  await expectError(await post('/api/init', { username: 'alice' }), 503, 'init before trigger');
  await expectError(await post('/api/submit-score', {}), 401, 'submit-score no username');
  await expectError(await post('/api/vote', {}), 401, 'vote no username');
  await expectError(await post('/internal/menu/create-post', {}), 503, 'menu before trigger');
  check((await get('/api/nope')).status === 404, 'unknown route → 404');

  // ── S2: trigger initializes Day 1 ───────────────────────────────────
  section('S2 — on-app-install initializes Day 1');
  const install1 = await post('/internal/triggers/on-app-install', {});
  check(install1.status === 200, 'first install → 200');
  check(install1.body.success === true, 'first install → success true');
  check((await mockRedis.get(currentDayKey())) === '1', 'currentDay = 1');

  const configFields = await mockRedis.hGetAll(dayConfigKey(1));
  check(configFields.dayNumber === '1', 'config dayNumber 1');
  check(configFields.seed === String(seedForDay(1)), 'config seed = seedForDay(1)');
  check(configFields.seed === '43000010', 'Day 1 seed is 43000010');
  check(configFields.gridSize === '5', 'config gridSize 5');
  check(configFields.maxMoves === '15', 'config maxMoves 15');
  check(configFields.activeMutations === '[]', 'Day 1 activeMutations []');
  check(configFields.isExtinction === 'false', 'Day 1 not extinction');
  check(mockRedis.expirations.get(dayConfigKey(1)) === DAY_KEY_TTL_SECONDS, 'config TTL 8d');
  check((await mockRedis.get(dnaKey())) === '[]', 'dna []');
  check((await mockRedis.get(mutationHistoryKey())) === '[]', 'mutationHistory []');

  const voteOptions = JSON.parse(configFields.voteOptions ?? '[]') as string[];
  check(voteOptions.length === 3, 'voteOptions = 3 options');
  check(new Set(voteOptions).size === 3, 'voteOptions unique');
  check(
    voteOptions.every((id) => (ALL_MUTATION_IDS as string[]).includes(id)),
    'voteOptions ∈ ALL_MUTATION_IDS'
  );
  check(
    (await mockRedis.get(dayVoteOptsKey(1))) === configFields.voteOptions,
    'ballot mirrored to dayVoteOptsKey'
  );
  check(
    mockRedis.expirations.get(dayVoteOptsKey(1)) === DAY_KEY_TTL_SECONDS,
    'vote_opts TTL 8d'
  );

  const install2 = await post('/internal/triggers/on-app-install', {});
  check(install2.body.success === true, 're-install → 200 success');
  check(
    (await mockRedis.hGetAll(dayConfigKey(1))).createdAt === configFields.createdAt,
    're-install does not regenerate config'
  );

  // ── S3: POST /api/init happy path ───────────────────────────────────
  section('S3 — POST /api/init');
  const init = await post('/api/init', { username: 'alice' });
  check(init.status === 200, 'init → 200');
  const initBody = init.body as unknown as InitResponse;
  check(initBody.dayConfig?.dayNumber === 1, 'response dayConfig.dayNumber 1');
  check(initBody.dayConfig?.voteOptions?.length === 3, 'response voteOptions 3');
  check(initBody.playerState?.username === 'alice', 'playerState username');
  check(initBody.playerState?.streak === 0, 'new player streak 0');
  check(initBody.playerState?.totalGames === 0, 'new player totalGames 0');
  check(initBody.playerState?.hasPlayedToday === false, 'hasPlayedToday false');
  check(initBody.playerState?.hasVotedToday === false, 'hasVotedToday false');
  check(initBody.topScore === 0, 'topScore 0 before plays');
  check(Array.isArray(initBody.dna) && initBody.dna.length === 0, 'dna []');
  ballot = initBody.dayConfig.voteOptions;

  // ── S4: POST /api/submit-score ──────────────────────────────────────
  section('S4 — POST /api/submit-score');
  await expectError(
    await post('/api/submit-score', { ...aliceScore, dayNumber: 5 }),
    409,
    'wrong day'
  );
  await expectError(
    await post('/api/submit-score', { ...aliceScore, score: -10, scoreBreakdown: validBreakdown(-10) }),
    400,
    'negative score'
  );
  await expectError(
    await post('/api/submit-score', { ...aliceScore, score: 999_999, scoreBreakdown: validBreakdown(999_999) }),
    400,
    'implausible score'
  );
  await expectError(
    await post('/api/submit-score', { ...aliceScore, scoreBreakdown: validBreakdown(999) }),
    400,
    'breakdown mismatch'
  );
  await expectError(
    await post('/api/submit-score', { ...aliceScore, movesUsed: 16 }),
    400,
    'movesUsed out of range'
  );

  const alicePlay = await post('/api/submit-score', aliceScore);
  check(alicePlay.status === 200, 'valid score → 200');
  const aliceResult = alicePlay.body as unknown as SubmitScoreResponse;
  check(aliceResult.result?.rank === 1, 'alice rank 1');
  check(aliceResult.result?.totalPlayers === 1, 'totalPlayers 1');
  check(aliceResult.result?.percentile === 0, 'percentile (rank 1 of 1)');
  check(aliceResult.result?.movesRemaining === 5, 'movesRemaining 5');
  check(aliceResult.result?.matchesMade === 6, 'matchesMade echoed');
  check(aliceResult.updatedPlayerState?.streak === 1, 'streak 1');
  check(aliceResult.updatedPlayerState?.totalGames === 1, 'totalGames 1');
  check(aliceResult.updatedPlayerState?.bestScore === 1200, 'bestScore 1200');
  check(aliceResult.updatedPlayerState?.bestRank === 1, 'bestRank 1');
  check(aliceResult.updatedPlayerState?.hasPlayedToday === true, 'hasPlayedToday true');
  check(
    typeof aliceResult.shareText === 'string' &&
      aliceResult.shareText.startsWith('DRIFT Day 1') &&
      aliceResult.shareText.includes('1200pts') &&
      aliceResult.shareText.includes('Top 1%') &&
      aliceResult.shareText.length <= 280,
    'shareText format + ≤280'
  );
  check((await mockRedis.zScore(dayScoresKey(1), 'alice')) === 1200, 'zset holds 1200');
  check((await mockRedis.hGet(dayPlayedKey(1), 'alice')) === '1', 'played hash marks alice');
  check(mockRedis.expirations.get(dayPlayedKey(1)) === DAY_KEY_TTL_SECONDS, 'played TTL 8d');
  check(mockRedis.expirations.get(dayScoresKey(1)) === DAY_KEY_TTL_SECONDS, 'scores TTL 8d');
  check((await mockRedis.hGet(playerKey('alice'), 'totalGames')) === '1', 'profile totalGames 1');

  await expectError(await post('/api/submit-score', aliceScore), 409, 'double play');
  check((await mockRedis.zCard(dayScoresKey(1))) === 1, 'double play adds no players');

  const bobScore = { ...aliceScore, username: 'bob', score: 800, movesUsed: 15, scoreBreakdown: validBreakdown(800) };
  const bobPlay = await post('/api/submit-score', bobScore);
  check(bobPlay.status === 200, 'bob valid score → 200');
  const bobResult = bobPlay.body as unknown as SubmitScoreResponse;
  check(bobResult.result?.rank === 2, 'bob rank 2');
  check(bobResult.result?.totalPlayers === 2, 'totalPlayers 2');

  // ── S5: POST /api/vote ──────────────────────────────────────────────
  section('S5 — POST /api/vote');
  await expectError(
    await post('/api/vote', { username: 'charlie', dayNumber: 1, mutationId: ballot[0] }),
    403,
    'must play before voting'
  );
  await expectError(
    await post('/api/vote', { username: 'alice', dayNumber: 99, mutationId: ballot[0] }),
    409,
    'vote wrong day'
  );
  const absentId = ALL_MUTATION_IDS.find((id) => !ballot.includes(id));
  check(absentId !== undefined, 'an off-ballot mutation exists to test with');
  await expectError(
    await post('/api/vote', { username: 'alice', dayNumber: 1, mutationId: absentId ?? 'fog' }),
    400,
    'off-ballot option'
  );

  const aliceVote = await post('/api/vote', {
    username: 'alice',
    dayNumber: 1,
    mutationId: ballot[0],
  });
  check(aliceVote.status === 200, 'first vote → 200');
  const voteBody = aliceVote.body as unknown as VoteResponse;
  check(voteBody.success === true, 'vote success true');
  check(voteBody.message === 'Vote cast! 🗳️', 'vote message');
  check(voteBody.updatedOptions?.length === 3, 'updatedOptions 3');
  const firstOption = voteBody.updatedOptions?.[0];
  check(firstOption?.voteCount === 1, 'leader voteCount 1');
  check(firstOption?.isWinning === true, 'leader isWinning');
  check(firstOption?.userVotedFor === true, 'userVotedFor marks choice');
  check(firstOption?.percentage === 100, 'leader percentage 100');
  check(voteBody.updatedOptions?.[1]?.voteCount === 0, 'others zero-filled');
  check(voteBody.updatedOptions?.[1]?.isWinning === false, 'others not winning');
  check(voteBody.updatedOptions?.[1]?.userVotedFor === false, 'others not voted');
  check(
    voteBody.updatedOptions?.every(
      (option) => MUTATION_META[option.mutationId as keyof typeof MUTATION_META] !== undefined
    ) === true,
    'every option maps to MUTATION_META'
  );

  await expectError(
    await post('/api/vote', { username: 'alice', dayNumber: 1, mutationId: ballot[1] }),
    409,
    'double vote'
  );

  const bobVote = await post('/api/vote', {
    username: 'bob',
    dayNumber: 1,
    mutationId: ballot[1],
  });
  check(bobVote.status === 200, 'bob vote → 200');
  const bobVoteBody = bobVote.body as unknown as VoteResponse;
  check(bobVoteBody.updatedOptions?.[0]?.voteCount === 1, 'tie: option A count 1');
  check(bobVoteBody.updatedOptions?.[1]?.voteCount === 1, 'tie: option B count 1');
  check(
    bobVoteBody.updatedOptions?.[0]?.isWinning === true &&
      bobVoteBody.updatedOptions?.[1]?.isWinning === false,
    'tie breaks to first ballot option'
  );
  check(bobVoteBody.updatedOptions?.[1]?.userVotedFor === true, "bob's choice marked");

  const initAgain = (await post('/api/init', { username: 'alice' })).body as unknown as InitResponse;
  check(initAgain.playerState?.hasPlayedToday === true, 'init reflects played');
  check(initAgain.playerState?.hasVotedToday === true, 'init reflects voted');

  // ── S6: GET /api/leaderboard ────────────────────────────────────────
  section('S6 — GET /api/leaderboard');
  const board = (await get('/api/leaderboard')).body as unknown as LeaderboardResponse;
  check(board.entries?.length === 2, 'two entries');
  check(board.entries?.[0]?.username === 'alice', 'alice top');
  check(board.entries?.[0]?.rank === 1 && board.entries?.[0]?.score === 1200, 'rank/score');
  check(board.entries?.[0]?.isCurrentPlayer === false, 'isCurrentPlayer false without param');
  check(board.totalPlayers === 2, 'totalPlayers 2');
  check(board.playerEntry === null, 'playerEntry null without username');

  const mine = (await get('/api/leaderboard?username=alice')).body as unknown as LeaderboardResponse;
  check(mine.playerEntry?.rank === 1 && mine.playerEntry?.isCurrentPlayer === true, 'playerEntry marked');
  check(mine.entries?.[0]?.isCurrentPlayer === true, 'in-board row marked');

  const bobEntry = (await get('/api/leaderboard?username=bob')).body as unknown as LeaderboardResponse;
  check(bobEntry.playerEntry?.rank === 2 && bobEntry.playerEntry?.username === 'bob', 'bob playerEntry');

  const nobody = (await get('/api/leaderboard?username=charlie')).body as unknown as LeaderboardResponse;
  check(nobody.playerEntry === null, 'non-player playerEntry null');

  const badDay = await get('/api/leaderboard?day=abc');
  check(badDay.status === 400, 'invalid day param → 400');
  check((badDay.body as { field?: string }).field === 'day', 'field = day');

  mockRedis.reset();
  const empty = (await get('/api/leaderboard')).body as unknown as LeaderboardResponse;
  check(empty.entries?.length === 0 && empty.totalPlayers === 0, 'empty board → 200 []');

  // ── S7: GET /api/dna ────────────────────────────────────────────────
  section('S7 — GET /api/dna');
  const dnaFresh = await get('/api/dna');
  check(dnaFresh.status === 200, 'dna → 200');
  check(dnaFresh.headers.get('Cache-Control') === 'max-age=3600', 'Cache-Control 3600');
  check(
    ((dnaFresh.body as { dna: unknown[] }).dna ?? []).length === 0,
    'fresh dna []'
  );

  await mockRedis.set(
    dnaKey(),
    JSON.stringify([{ day: 1, action: 'created', mutationId: null, label: 'Day 1' }])
  );
  const dnaOne = (await get('/api/dna')).body as unknown as { dna: { day: number }[] };
  check(dnaOne.dna?.length === 1 && dnaOne.dna[0]?.day === 1, 'stored dna served');

  await mockRedis.set(dnaKey(), '{broken');
  const dnaBroken = await get('/api/dna');
  check(dnaBroken.status === 200, 'broken dna JSON → 200 [] (never throws)');
  check(((dnaBroken.body as { dna: unknown[] }).dna ?? []).length === 0, 'broken dna → []');

  // ── S8: menu create-post ────────────────────────────────────────────
  section('S8 — menu create-post');
  mockRedis.reset();
  await post('/internal/triggers/on-app-install', {});
  mockReddit.submitCount = 0;

  const create1 = await post('/internal/menu/create-post', {});
  check(create1.status === 200, 'create → 200');
  check(create1.body.success === true, 'create success true');
  check(create1.body.postId === 'mockpost123', 'postId from reddit client');
  check(
    create1.body.postUrl === 'https://www.reddit.com/r/drift_v2_dev2/comments/mockpost123',
    'postUrl built from context subreddit + id'
  );
  check(create1.body.navigateTo === create1.body.postUrl, 'navigateTo = postUrl (Devvit UX)');
  check((await mockRedis.get('drift:day:1:postId')) === 'mockpost123', 'postIdKey stored');
  check(mockRedis.expirations.get('drift:day:1:postId') === DAY_KEY_TTL_SECONDS, 'postIdKey TTL 8d');
  check(mockReddit.submitCount === 1, 'reddit called once');
  check(mockReddit.lastTitle.includes('DRIFT — Day 1'), 'title has fixed brand + day');

  const create2 = await post('/internal/menu/create-post', {});
  check(create2.status === 409, 'second create → 409');
  check(mockReddit.submitCount === 1, 'dedup: reddit not called again');

  mockRedis.reset();
  const createUninit = await post('/internal/menu/create-post', {});
  check(createUninit.status === 503, 'menu without init → 503');

  // ── S9: scheduler stub, 404, error boundary ─────────────────────────
  section('S9 — scheduler / 404 / error boundary');
  const cron = await post('/internal/scheduler/daily-advance', {});
  check(cron.status === 200, 'daily-advance → 200');
  check(cron.body.success === true, 'stub success true');

  const notFound = await get('/api/does-not-exist');
  check(
    notFound.status === 404 &&
      notFound.body.error === 'Not found' &&
      errorCode(notFound.body) === 404,
    '404 JSON shape'
  );

  const boom = new Hono();
  boom.get('/boom', () => {
    throw new Error('deliberate test explosion');
  });
  boom.onError((error, c) => {
    console.error('[http] unhandled error:', error);
    return c.json({ error: 'Internal server error', code: 500 }, 500);
  });
  const exploded = await boom.request('/boom');
  check(
    exploded.status === 500 &&
      ((await exploded.json()) as { code: number }).code === 500,
    'error boundary → 500 JSON'
  );

  // ── S10: direct service checks ──────────────────────────────────────
  section('S10 — services (seed / generate / streak / winners)');
  check(seedForDay(1) === 43_000_010, 'seedForDay(1) = 43000010');
  check(seedForDay(2) !== seedForDay(1), 'neighbouring days differ');
  check(seedForDay(7) === seedForDay(7), 'seed deterministic');

  mockRedis.reset();
  await mockRedis.set(activeMutationsKey(), '["fog"]');
  const day2a = await generateDayConfig(mockRedis as never, 2);
  const day2b = await generateDayConfig(mockRedis as never, 2);
  check(day2a.activeMutations.length === 1 && day2a.activeMutations[0] === 'fog', 'active read from JSON');
  check(day2a.isExtinction === false, 'Day 2 not extinction');
  check(day2a.voteOptions.length === 3, 'Day 2 ballot 3');
  check(!day2a.voteOptions.includes('fog'), 'normal day excludes active mutations');
  check(
    JSON.stringify(day2a.voteOptions) === JSON.stringify(day2b.voteOptions),
    'generateDayConfig deterministic'
  );
  const day7 = await generateDayConfig(mockRedis as never, 7);
  check(day7.isExtinction && day7.dayNumber === 7, 'Day 7 is extinction day');
  check(
    day7.voteOptions.length === 1 && day7.voteOptions[0] === 'fog',
    'extinction ballot = active mutations only'
  );
  check(
    (await mockRedis.hGetAll(dayConfigKey(7))).voteOptions === '["fog"]',
    'extinction config persisted'
  );

  mockRedis.reset();
  const s1 = await updateStreak(mockRedis as never, 'zoe', 5);
  const s2 = await updateStreak(mockRedis as never, 'zoe', 6);
  const s3 = await updateStreak(mockRedis as never, 'zoe', 8);
  const s4 = await updateStreak(mockRedis as never, 'zoe', 8);
  check(s1.newStreak === 1 && s1.lastPlayedDay === 5, 'first day → streak 1');
  check(s2.newStreak === 2, 'consecutive day → 2');
  check(s3.newStreak === 1, 'missed day → reset to 1');
  check(s4.newStreak === 1, 'same day again → unchanged');

  mockRedis.reset();
  await mockRedis.set(dayVoteOptsKey(3), '["fog","gravity"]');
  check((await readVoteOptions(mockRedis as never, 3)).length === 2, 'readVoteOptions parses');
  check((await getWinningMutation(mockRedis as never, 3)) === null, 'no votes → no winner');
  await mockRedis.hSet(dayVotesKey(3), { fog: '3', gravity: '3' });
  check((await getWinningMutation(mockRedis as never, 3)) === 'fog', 'tie → first ballot option');
  let threw = false;
  try {
    await castVote(mockRedis as never, 3, 'zoe', 'ghost');
  } catch {
    threw = true;
  }
  check(threw, 'castVote rejects off-ballot option (service-level)');

  mockRedis.reset();
  await mockRedis.hSet(dayConfigKey(1), { dayNumber: 'abc' });
  check((await getDayConfig(mockRedis as never, 1)) === null, 'malformed config → null');
  check((await getCurrentDay(mockRedis as never)) === 1, 'fresh currentDay → 1');
  await mockRedis.set(currentDayKey(), 'banana');
  check((await getCurrentDay(mockRedis as never)) === 1, 'garbage currentDay → 1');
  await mockRedis.set(currentDayKey(), '7');
  check((await getCurrentDay(mockRedis as never)) === 7, 'valid currentDay → 7');
}

// ── Run ───────────────────────────────────────────────────────────────

run()
  .then(() => {
    console.log(`\n${checks - failures}/${checks} route checks passed`);
    if (failures > 0) {
      console.log(`FAIL — ${failures} failing`);
      process.exit(1);
    }
    console.log('ROUTE VERIFY OK');
    process.exit(0);
  })
  .catch((error) => {
    console.log('ROUTE VERIFY CRASHED:', error);
    process.exit(1);
  });
