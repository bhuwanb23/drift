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
import type {
  InitResponse,
  LeaderboardResponse,
  SplashResponse,
  SubmitScoreResponse,
  VoteResponse,
} from '@shared/types';
import { api } from '../routes/api';
import { menu } from '../routes/menu';
import { scheduler } from '../routes/scheduler';
import { triggers } from '../routes/triggers';
import { generateDayConfig, getCurrentDay, getDayConfig, seedForDay } from '../services/gameService';
import { SeededRandom } from '../utils/seeded-random';
import { effectiveStreak, updateStreak } from '../services/streakService';
import { castVote, getWinningMutation, readVoteOptions } from '../services/voteService';
import { activeMutationsKey, currentDayKey, dayConfigKey, dayPlayedKey, dayResultKey, dayScoresKey, dayVoteChoicesKey, dayVoteOptsKey, dayVotesKey, dnaKey, lastAdvanceKey, mutationHistoryKey, postIdKey, playerKey } from '../utils/redis-keys';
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
  mockReddit.setCurrentUsername(undefined); // logged-out server context

  // Phase 5 amendment #3: identity comes from the server context —
  // no current user ⇒ 401 regardless of what the body claims.
  await expectError(await postRaw('/api/init', 'not-json'), 401, 'init unauthenticated');
  await expectError(await post('/api/init', {}), 401, 'init unauthenticated');
  await expectError(await post('/api/submit-score', {}), 401, 'submit unauthenticated');
  await expectError(await post('/api/vote', {}), 401, 'vote unauthenticated');

  mockReddit.setCurrentUsername('alice');
  await expectError(await postRaw('/api/init', 'not-json'), 400, 'init malformed body');
  await expectError(await post('/api/init', {}), 503, 'init before trigger');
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
  // ⚠️ TEMPORARY (Phase 7 §7.12): initializeDay1 forces the shipped triple
  // for playtest. Restore the '[]' check when the hardcode is removed.
  check(
    configFields.activeMutations === '["fog","gravity","timebomb"]',
    'Day 1 activeMutations = forced test triple'
  );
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
  // Phase 10 §10.4 Step 6 — install attempts the founding post.
  check(
    (await mockRedis.get(postIdKey(1))) === 'mockpost123',
    'install created + stored the first post'
  );
  check(
    mockRedis.expirations.get(postIdKey(1)) === DAY_KEY_TTL_SECONDS,
    'first postId TTL 8d'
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
  check(initBody.todayResult === undefined, 'todayResult absent before playing');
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
  check(aliceResult.updatedPlayerState?.highestStreak === 1, 'highestStreak 1 (Phase 8)');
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

  // Phase 5 amendment #2: full GameResult persisted for init's todayResult.
  const storedResultRaw = await mockRedis.get(dayResultKey(1, 'alice'));
  check(storedResultRaw !== undefined, 'dayResult stored on submit');
  check(
    storedResultRaw !== undefined && (JSON.parse(storedResultRaw) as { score: number }).score === 1200,
    'stored result holds score 1200'
  );
  check(
    mockRedis.expirations.get(dayResultKey(1, 'alice')) === DAY_KEY_TTL_SECONDS,
    'dayResult TTL 8d'
  );

  await expectError(await post('/api/submit-score', aliceScore), 409, 'double play');
  check((await mockRedis.zCard(dayScoresKey(1))) === 1, 'double play adds no players');

  mockReddit.setCurrentUsername('bob');
  const bobScore = { ...aliceScore, username: 'bob', score: 800, movesUsed: 15, scoreBreakdown: validBreakdown(800) };
  const bobPlay = await post('/api/submit-score', bobScore);
  check(bobPlay.status === 200, 'bob valid score → 200');
  const bobResult = bobPlay.body as unknown as SubmitScoreResponse;
  check(bobResult.result?.rank === 2, 'bob rank 2');
  check(bobResult.result?.totalPlayers === 2, 'totalPlayers 2');

  // ── S5: POST /api/vote ──────────────────────────────────────────────
  section('S5 — POST /api/vote');
  mockReddit.setCurrentUsername('charlie'); // never played
  await expectError(
    await post('/api/vote', { username: 'charlie', dayNumber: 1, mutationId: ballot[0] }),
    403,
    'must play before voting'
  );
  mockReddit.setCurrentUsername('alice');
  await expectError(
    await post('/api/vote', { username: 'alice', dayNumber: 99, mutationId: ballot[0] }),
    400,
    'vote future day (Guard 4)'
  );
  await expectError(
    await post('/api/vote', { username: 'alice', dayNumber: 0, mutationId: ballot[0] }),
    410,
    'vote past day → 410 (Guard 4)'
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

  mockReddit.setCurrentUsername('bob');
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

  mockReddit.setCurrentUsername('alice');
  const initAgain = (await post('/api/init', { username: 'alice' })).body as unknown as InitResponse;
  check(initAgain.playerState?.hasPlayedToday === true, 'init reflects played');
  check(initAgain.playerState?.hasVotedToday === true, 'init reflects voted');
  check(initAgain.todayResult?.score === 1200, 'todayResult score 1200');
  check(initAgain.todayResult?.rank === 1, 'todayResult rank 1');
  check(initAgain.todayResult?.movesUsed === 10, 'todayResult movesUsed echoed');
  check(
    initAgain.todayResult?.scoreBreakdown.total === 1200,
    'todayResult breakdown intact'
  );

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
  check(
    (dnaFresh.body as { currentDay?: number }).currentDay === 1,
    'dna response carries currentDay (Phase 11 §11.2)'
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
  // Install now stores postId(1) itself (Phase 10) — clear it so this
  // section exercises the menu create-post path, not the dedup guard.
  await mockRedis.del(postIdKey(1));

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
  const noVotes = await getWinningMutation(mockRedis as never, 3, 7);
  check(noVotes.winner === null && noVotes.totalVotes === 0, 'no votes → no winner');
  await mockRedis.hSet(dayVotesKey(3), { fog: '3', gravity: '3' });
  const tieOut = await getWinningMutation(mockRedis as never, 3, 7);
  const expectedTie = new SeededRandom((7 + 999) >>> 0).pick(['fog', 'gravity']);
  check(tieOut.winner === expectedTie, 'tie → seeded pick (seed+999), deterministic');
  check(tieOut.totalVotes === 6 && tieOut.winnerVotes === 3, 'outcome totals');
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

  // ── S11: GET /api/splash (Phase 5 amendment #1) ─────────────────────
  section('S11 — GET /api/splash');
  mockRedis.reset();
  const splashFresh = await get('/api/splash');
  check(splashFresh.status === 200, 'splash → 200 even before init (best-effort)');
  const freshBody = splashFresh.body as unknown as SplashResponse;
  check(freshBody.dayNumber === 1, 'uninit splash reports day 1');
  check(freshBody.activeMutations?.length === 0, 'uninit splash has no mutations');
  check(freshBody.streak === undefined, 'no streak without username param');

  await post('/internal/triggers/on-app-install', {});
  await mockRedis.hSet(dayConfigKey(1), { activeMutations: '["fog"]' });
  const splashDay = (await get('/api/splash')).body as unknown as SplashResponse;
  check(splashDay.dayNumber === 1, 'splash day after init');
  check(splashDay.activeMutations?.length === 1, 'splash lists active mutations');
  const firstMut = splashDay.activeMutations?.[0];
  check(
    firstMut?.id === 'fog' && firstMut.emoji === MUTATION_META.fog.emoji && firstMut.name === MUTATION_META.fog.name,
    'splash mutation mirrors MUTATION_META'
  );
  check(splashDay.isExtinction === false, 'splash extinction flag false on day 1');
  check(splashDay.streak === undefined, 'streak omitted without username');

  await mockRedis.hSet(playerKey('alice'), { streak: '1', lastPlayedDay: '1' });
  const splashStreak = (await get('/api/splash?username=alice')).body as unknown as SplashResponse;
  check(splashStreak.streak === 1, 'splash streak for known player');
  const splashNoStreak = (await get('/api/splash?username=nobody')).body as unknown as SplashResponse;
  check(splashNoStreak.streak === undefined, 'no streak for unknown player');
}

// ── S12: Phase 8 streak milestones + effectiveStreak ─────────────────────
async function runS12(): Promise<void> {
  section('S12 — Phase 8 streak (milestones / highestStreak / effective)');

  // Milestone hit: 2 → 3 on a consecutive day.
  mockRedis.reset();
  await mockRedis.hSet(playerKey('m1'), { streak: '2', lastPlayedDay: '6' });
  const ms = await updateStreak(mockRedis as never, 'm1', 7);
  check(ms.newStreak === 3, '2 → 3 consecutive');
  check(ms.isNewMilestone === true && ms.milestoneValue === 3, '3 is a milestone');
  check((await mockRedis.hGet(playerKey('m1'), 'highestStreak')) === '3', 'highestStreak 3 written');

  // Non-milestone new best: 3 → 4 → no milestone flag, highest follows.
  const nm = await updateStreak(mockRedis as never, 'm1', 8);
  check(nm.newStreak === 4 && nm.isNewMilestone === false && nm.milestoneValue === null, '4 not a milestone');
  check((await mockRedis.hGet(playerKey('m1'), 'highestStreak')) === '4', 'highestStreak tracks 4');

  // Lapsed player: stored 15 survives, reset writes 1, highest stays 15.
  await mockRedis.hSet(playerKey('m2'), { streak: '15', lastPlayedDay: '3' });
  const lap = await updateStreak(mockRedis as never, 'm2', 5);
  check(lap.newStreak === 1, 'lapsed → reset to 1');
  check((await mockRedis.hGet(playerKey('m2'), 'streak')) === '1', 'stored streak reset');
  check((await mockRedis.hGet(playerKey('m2'), 'highestStreak')) === '15', 'highestStreak 15 preserved');

  // effectiveStreak derivation (§8.4): read-only view of "if they played".
  check(effectiveStreak(15, 4, 5) === 15, 'played yesterday → stored stands');
  check(effectiveStreak(15, 5, 5) === 15, 'played today → stored stands');
  check(effectiveStreak(15, 3, 5) === 0, 'missed a day → 0');
  check(effectiveStreak(0, 0, 1) === 0, 'never played → 0');

  // Init integration: same-day player sees stored streak; init NEVER writes.
  mockRedis.reset();
  await post('/internal/triggers/on-app-install', {});
  await mockRedis.hSet(playerKey('lapsed'), { streak: '15', lastPlayedDay: '1', highestStreak: '20' });
  mockReddit.setCurrentUsername('lapsed');
  const li = (await post('/api/init', { username: 'lapsed' })).body as unknown as InitResponse;
  check(li.playerState?.streak === 15, 'init same-day → effective 15');
  check(li.playerState?.highestStreak === 20, 'init returns highestStreak');
  check(
    (await mockRedis.hGet(playerKey('lapsed'), 'streak')) === '15',
    'init did not write stored streak'
  );
  // Missed-day player (lastPlayed 1, now day 3 → gap): effective 0.
  await mockRedis.set(currentDayKey(), '3');
  await mockRedis.hSet(dayConfigKey(3), {
    dayNumber: '3',
    seed: '44000015',
    gridSize: '5',
    maxMoves: '15',
    activeMutations: '[]',
    isExtinction: 'false',
    voteOptions: '["fog","frozen","timebomb"]',
    createdAt: String(Date.now()),
  });
  const li2 = (await post('/api/init', { username: 'lapsed' })).body as unknown as InitResponse;
  check(li2.playerState?.streak === 0, 'init lapsed → effective 0');
  check(
    (await mockRedis.hGet(playerKey('lapsed'), 'streak')) === '15',
    'stored streak untouched by lapsed init'
  );
}

// ── S13: Phase 9 vote rails + ballot generation ──────────────────────────
async function runS13(): Promise<void> {
  section('S13 — Phase 9 (guards / choices / tallies / ballots)');

  mockRedis.reset();
  await post('/internal/triggers/on-app-install', {});

  // initializeDay1 writes the permanent active list + Rule-1 ballot.
  const day1Ballot = JSON.parse(
    (await mockRedis.get(dayVoteOptsKey(1))) ?? '[]'
  ) as string[];
  check(day1Ballot.length === 3, 'Day 1 ballot = 3 options');
  const forcedActive = ['fog', 'gravity', 'timebomb'];
  check(
    day1Ballot.every((id) => !forcedActive.includes(id)),
    'Day 1 ballot excludes the forced active triple (Rule 1)'
  );
  check(
    (await mockRedis.get(activeMutationsKey())) === '["fog","gravity","timebomb"]',
    'initializeDay1 persists the active list'
  );

  // Bias guard: non-voter init carries NO tallies/choice.
  mockReddit.setCurrentUsername('charlie');
  const preVote = (await post('/api/init', { username: 'charlie' })).body as unknown as InitResponse;
  check(preVote.userVotedFor === undefined, 'non-voter: userVotedFor absent');
  check(preVote.voteTallies === undefined, 'non-voter: voteTallies absent (anchoring guard)');

  // ── Guard sequence ──
  mockReddit.setCurrentUsername('dave'); // authenticated, never played
  await expectError(
    await post('/api/vote', { username: 'dave', dayNumber: 1, mutationId: day1Ballot[0]! }),
    403,
    'Guard 1: must play first (403)'
  );
  await expectError(
    await post('/api/vote', { username: 'dave', dayNumber: 1, mutationId: 'not_a_mutation' }),
    400,
    'Guard 3a: garbage MutationId → 400 (in-memory)'
  );
  // Expired/missing ballot → 410 (Guard 3b).
  const savedBallot = (await mockRedis.get(dayVoteOptsKey(1))) ?? '[]';
  await mockRedis.del(dayVoteOptsKey(1));
  mockReddit.setCurrentUsername('dave');
  await expectError(
    await post('/api/vote', { username: 'dave', dayNumber: 1, mutationId: 'fog' }),
    410,
    'missing vote_opts key → 410 Gone'
  );
  await mockRedis.set(dayVoteOptsKey(1), savedBallot);

  mockReddit.setCurrentUsername('alice');
  await post('/api/submit-score', aliceScore); // alice plays
  // Extinction desync (Guard 5): flip config to extinction, vote for a
  // non-active option → 400; then restore.
  await mockRedis.hSet(dayConfigKey(1), { isExtinction: 'true' });
  const nonActive = day1Ballot.find((id) => forcedActive.includes(id) === false);
  // ballot already excludes active, so ANY ballot id is non-active here:
  await expectError(
    await post('/api/vote', { username: 'alice', dayNumber: 1, mutationId: day1Ballot[0]! }),
    400,
    'Guard 5: extinction ballot id not in active list → 400'
  );
  await mockRedis.hSet(dayConfigKey(1), { isExtinction: 'false' });
  void nonActive;

  // Happy path + atomic double vote (hSetNX) + choices write.
  const vote1 = await post('/api/vote', {
    username: 'alice',
    dayNumber: 1,
    mutationId: day1Ballot[0]!,
  });
  check(vote1.status === 200, 'valid vote → 200');
  await expectError(
    await post('/api/vote', { username: 'alice', dayNumber: 1, mutationId: day1Ballot[1]! }),
    409,
    'Guard 2: double vote → 409 (hSetNX)'
  );
  const tallyHash = await mockRedis.hGetAll(dayVotesKey(1));
  check(tallyHash[day1Ballot[0]!] === '1', 'double attempt did NOT double-count (hIncrBy once)');
  check(
    (await mockRedis.hGet(dayVoteChoicesKey(1), 'alice')) === day1Ballot[0],
    'vote_choices stores alice → mutationId'
  );

  // Returning-visitor init: choice + tallies present.
  const afterVote = (await post('/api/init', { username: 'alice' })).body as unknown as InitResponse;
  check(afterVote.userVotedFor === day1Ballot[0], 'init userVotedFor = alice choice');
  check(
    afterVote.voteTallies?.[day1Ballot[0]!] === 1,
    'init voteTallies carries counts for voters only'
  );

  // GET /api/vote-tallies: gated on having voted.
  mockReddit.setCurrentUsername('dave');
  await expectError(
    await get('/api/vote-tallies'),
    403,
    'tallies gated: non-voter → 403'
  );
  mockReddit.setCurrentUsername('alice');
  const talliesBody = (await get('/api/vote-tallies')).body as unknown as {
    dayNumber: number;
    tallies: Record<string, number>;
    totalVotes: number;
  };
  check(talliesBody.dayNumber === 1, 'tallies dayNumber 1');
  check(talliesBody.totalVotes === 1, 'tallies totalVotes 1');
  check(talliesBody.tallies[day1Ballot[0]!] === 1, 'tallies count for voted option');

  // ── Ballot generation rules (§9.1) ──
  // Rule 1+2 WITHOUT Rule 3 interference: 4 active → base pool 4; fog
  // removed on day 7 → pool shrinks to exactly 3 (no relaxation) → the
  // ballot IS those three, fog provably excluded.
  const active4 = ['gravity', 'timebomb', 'contagion', 'mirror'];
  await mockRedis.set(activeMutationsKey(), JSON.stringify(active4));
  await mockRedis.set(
    mutationHistoryKey(),
    JSON.stringify([{ day: 7, action: 'removed', mutationId: 'fog' }])
  );
  const day8a = await generateDayConfig(mockRedis as never, 8);
  check(!day8a.voteOptions.includes('fog'), 'Rule 2: recently-removed fog excluded on day 8');
  check(!day8a.voteOptions.includes('gravity'), 'Rule 1: active excluded from add ballot');
  check(
    day8a.voteOptions.length === 3 &&
      day8a.voteOptions.every((id) => ['vortex', 'frozen', 'ghost'].includes(id)),
    'cooldown pool = exactly {vortex, frozen, ghost}'
  );
  const day8a2 = await generateDayConfig(mockRedis as never, 8);
  check(
    JSON.stringify(day8a.voteOptions) === JSON.stringify(day8a2.voteOptions),
    'ballot deterministic for same day state'
  );

  // Cooldown expiry: same active4 but fog removed on day 5 → day 8 is
  // outside the 2-day window → fog is back in the pool. Compare against
  // the raw seeded pick over the FULL unexcluded pool: equality proves
  // no cooldown filter ran.
  await mockRedis.set(
    mutationHistoryKey(),
    JSON.stringify([{ day: 5, action: 'removed', mutationId: 'fog' }])
  );
  const day8b = await generateDayConfig(mockRedis as never, 8);
  const expectedExpiry = new SeededRandom(seedForDay(8)).pickN(
    ['fog', 'vortex', 'frozen', 'ghost'],
    3
  );
  check(
    JSON.stringify(day8b.voteOptions) === JSON.stringify(expectedExpiry),
    'Rule 2 cooldown expires after 2 days (fog eligible again)'
  );

  // Rule 3: cooldown would empty the pool → relax cooldown, keep Rule 1.
  await mockRedis.set(
    activeMutationsKey(),
    JSON.stringify(['gravity', 'timebomb', 'contagion', 'mirror', 'vortex', 'frozen', 'ghost'])
  ); // only fog inactive
  await mockRedis.set(
    mutationHistoryKey(),
    JSON.stringify([{ day: 7, action: 'removed', mutationId: 'fog' }])
  );
  const day8c = await generateDayConfig(mockRedis as never, 8);
  check(
    day8c.voteOptions.length === 1 && day8c.voteOptions[0] === 'fog',
    'Rule 3: cooldown relaxed when pool < 3 (fog offered)'
  );

  // Extinction with 0 active converts to a normal add day.
  await mockRedis.set(activeMutationsKey(), '[]');
  await mockRedis.set(mutationHistoryKey(), '[]');
  const day7empty = await generateDayConfig(mockRedis as never, 7);
  check(day7empty.isExtinction === false, '0 active on day 7 → converts to add day');
  check(day7empty.voteOptions.length === 3, 'converted day still offers 3 options');
}


// ── S14: Phase 10 daily advance (scheduler + menu + rollover) ────────────
async function runS14(): Promise<void> {
  section('S14 — Phase 10 (daily advance / idempotency / posts / rollover)');

  // Not initialized → benign 200 (cron must never see non-2xx).
  mockRedis.reset();
  const ni = await post('/internal/scheduler/daily-advance', {});
  check(ni.status === 200 && ni.body.success === true, 'uninit → 200 success (never flag cron)');
  check(String(ni.body.message).includes('not initialized'), 'uninit message present');

  // ── Happy path: Day 1 → Day 2 with votes ──
  mockRedis.reset();
  mockReddit.comments.length = 0;
  await post('/internal/triggers/on-app-install', {});
  const day1Opts = JSON.parse((await mockRedis.get(dayVoteOptsKey(1))) ?? '[]') as string[];
  const winner = day1Opts[0] as string;
  await mockRedis.hIncrBy(dayVotesKey(1), winner, 3);
  await mockRedis.hIncrBy(dayVotesKey(1), day1Opts[1] as string, 1);
  const postId1 = (await mockRedis.get(postIdKey(1))) as string;
  const commentsBefore = mockReddit.comments.length;
  const postsBefore = mockReddit.submitCount;

  const adv = await post('/internal/scheduler/daily-advance', {});
  check(adv.status === 200 && adv.body.success === true, 'advance → 200 success');
  check(adv.body.previousDay === 1 && adv.body.newDay === 2, 'response previousDay/newDay');
  check(adv.body.winner === winner, 'winner resolved from tallies');
  check(adv.body.totalVotes === 4, 'totalVotes = 3 + 1');
  check(adv.body.mutationApplied === true, 'mutationApplied true');
  check(adv.body.postCreated === true && typeof adv.body.postId === 'string', 'post created + id returned');
  check(adv.body.commentPosted === true, 'evolution comment posted');
  check((await mockRedis.get(currentDayKey())) === '2', 'drift:day incremented to 2 (Step 6 last)');

  const cfg2 = await getDayConfig(mockRedis as never, 2);
  check(cfg2 !== null && cfg2.seed === seedForDay(2), 'Day 2 config + seed formula');
  check(cfg2 !== null && cfg2.voteOptions.length === 3, 'Day 2 ballot = 3');
  check(
    mockRedis.expirations.get(dayConfigKey(2)) === DAY_KEY_TTL_SECONDS,
    'Day 2 config TTL 8d'
  );
  check(
    mockRedis.expirations.get(dayVoteOptsKey(2)) === DAY_KEY_TTL_SECONDS,
    'Day 2 vote_opts TTL 8d'
  );
  check(mockReddit.lastTitle.includes('Mutations:'), 'Day 2 title lists active emojis');

  const activeAfter = JSON.parse((await mockRedis.get(activeMutationsKey())) ?? '[]') as string[];
  check(activeAfter.length === 4 && activeAfter.includes(winner), 'winner added to active list');
  check(activeAfter[activeAfter.length - 1] === winner, 'oldest-first append (rPush-equivalent)');
  check(
    mockRedis.expirations.get(postIdKey(2)) === DAY_KEY_TTL_SECONDS,
    'postId(2) TTL 8d'
  );

  const dna = JSON.parse((await mockRedis.get(dnaKey())) ?? '[]') as Record<string, unknown>[];
  check(dna.length === 1, 'exactly one DNA node');
  check(
    dna[0]?.day === 1 && dna[0]?.action === 'added' && dna[0]?.mutationId === winner,
    'DNA node day/action/mutation'
  );
  check(dna[0]?.voteCount === 3 && dna[0]?.totalVotes === 4, 'DNA vote counts');
  const hist = JSON.parse((await mockRedis.get(mutationHistoryKey())) ?? '[]') as Record<string, unknown>[];
  check(
    hist.length === 1 && hist[0]?.action === 'added' && hist[0]?.mutationId === winner,
    'mutation history appended (Rule 2 cooldown source)'
  );

  check(mockReddit.comments.length === commentsBefore + 1, 'one comment posted');
  const c1 = mockReddit.comments[commentsBefore] as { id: string; text: string };
  check(c1.id === postId1, 'comment targets YESTERDAY post id');
  check(c1.text.includes('The game has evolved'), 'add-format comment');
  check(c1.text.includes('Play Day 2'), 'comment links Day 2');
  check(c1.text.includes('4 players voted'), 'comment vote stats');
  check(c1.text.includes('75%'), 'comment winner percentage');
  check(mockReddit.submitCount === postsBefore + 1, 'exactly one new post');

  // ── Duplicate cron (idempotency) ──
  const dup = await post('/internal/scheduler/daily-advance', {});
  check(dup.body.success === true && String(dup.body.message).includes('Already advanced'), 'duplicate → skip message');
  check((await mockRedis.get(currentDayKey())) === '2', 'duplicate: clock unchanged');
  check(
    (JSON.parse((await mockRedis.get(dnaKey())) ?? '[]') as unknown[]).length === 1,
    'duplicate: no second DNA node'
  );
  check(
    (JSON.parse((await mockRedis.get(activeMutationsKey())) ?? '[]') as unknown[]).length === 4,
    'duplicate: mutation not re-added'
  );
  check(mockReddit.submitCount === postsBefore + 1, 'duplicate: no second post');
  check(mockReddit.comments.length === commentsBefore + 1, 'duplicate: no second comment');

  // ── Zero-vote day (silent skip, §10.5 Edge 1) ──
  mockRedis.reset();
  mockReddit.comments.length = 0;
  await post('/internal/triggers/on-app-install', {});
  const zv = await post('/internal/scheduler/daily-advance', {});
  check(zv.body.success === true && zv.body.winner === null, 'zero-vote: winner null');
  check(zv.body.totalVotes === 0 && zv.body.mutationApplied === false, 'zero-vote: nothing applied');
  check(
    (JSON.parse((await mockRedis.get(dnaKey())) ?? '[]') as unknown[]).length === 0,
    'zero-vote: no DNA node'
  );
  check(
    (JSON.parse((await mockRedis.get(activeMutationsKey())) ?? '[]') as unknown[]).length === 3,
    'zero-vote: active list unchanged'
  );
  check((await mockRedis.get(currentDayKey())) === '2', 'zero-vote: clock still advances');
  const zc = mockReddit.comments[mockReddit.comments.length - 1] as { text: string };
  check(zc.text.includes('No votes were cast'), 'zero-vote comment format');
  check(mockReddit.lastTitle.includes('Mutations:'), 'post still created on zero-vote day');

  // ── Extinction advance: Day 7 → Day 8 removes the winner ──
  mockRedis.reset();
  mockReddit.comments.length = 0;
  await post('/internal/triggers/on-app-install', {});
  await mockRedis.set(currentDayKey(), '7');
  const cfg7 = await generateDayConfig(mockRedis as never, 7);
  check(cfg7.isExtinction === true, 'Day 7 config is extinction');
  const extWinner = cfg7.voteOptions[0] as string;
  await mockRedis.hIncrBy(dayVotesKey(7), extWinner, 2);
  if (cfg7.voteOptions.length > 1) {
    await mockRedis.hIncrBy(dayVotesKey(7), cfg7.voteOptions[1] as string, 1);
  }
  await mockRedis.set(postIdKey(7), 'mockpostday7');
  const activePre = JSON.parse((await mockRedis.get(activeMutationsKey())) ?? '[]') as string[];

  const ext = await post('/internal/scheduler/daily-advance', {});
  check(ext.body.newDay === 8 && ext.body.winner === extWinner, 'advance → Day 8 with removal winner');
  check(ext.body.mutationApplied === true, 'extinction applied');
  const cfg8 = await getDayConfig(mockRedis as never, 8);
  check(cfg8 !== null && cfg8.isExtinction === false, 'Day 8 is not extinction (8 % 7 !== 0)');
  const activePost = JSON.parse((await mockRedis.get(activeMutationsKey())) ?? '[]') as string[];
  check(
    activePost.length === activePre.length - 1 && !activePost.includes(extWinner),
    'winner removed from active list'
  );
  const dna7 = JSON.parse((await mockRedis.get(dnaKey())) ?? '[]') as Record<string, unknown>[];
  check(dna7[0]?.action === 'removed', 'DNA removed-node');
  const hist7 = JSON.parse((await mockRedis.get(mutationHistoryKey())) ?? '[]') as Record<string, unknown>[];
  check(
    hist7[0]?.action === 'removed' && hist7[0]?.mutationId === extWinner,
    'history removed entry → cooldown armed'
  );
  check(
    cfg8 !== null && !cfg8.voteOptions.includes(extWinner as never),
    'Rule 2 cooldown live: Day 8 ballot excludes the just-removed mutation'
  );
  const ec = mockReddit.comments[mockReddit.comments.length - 1] as { id: string; text: string };
  check(ec.id === 'mockpostday7', 'extinction comment on Day 7 post');
  check(ec.text.includes('EXTINCTION EVENT') && ec.text.includes('removed from DRIFT'), 'remove-format comment');

  // ── Already-active winner (retry after partial run) — no duplicate ──
  mockRedis.reset();
  await post('/internal/triggers/on-app-install', {});
  const bOpts = JSON.parse((await mockRedis.get(dayVoteOptsKey(1))) ?? '[]') as string[];
  const preWinner = bOpts[0] as string;
  const actPre = JSON.parse((await mockRedis.get(activeMutationsKey())) ?? '[]') as string[];
  actPre.push(preWinner);
  await mockRedis.set(activeMutationsKey(), JSON.stringify(actPre));
  await mockRedis.hIncrBy(dayVotesKey(1), preWinner, 1);
  const reAdd = await post('/internal/scheduler/daily-advance', {});
  check(reAdd.body.mutationApplied === false, 'already-active winner → not re-applied');
  const actRe = JSON.parse((await mockRedis.get(activeMutationsKey())) ?? '[]') as string[];
  check(
    actRe.filter((id) => id === preWinner).length === 1,
    'no duplicate entry in active list'
  );
  const dnaRe = JSON.parse((await mockRedis.get(dnaKey())) ?? '[]') as unknown[];
  check(dnaRe.length === 1, 'DNA healed/kept at exactly one node for the day');

  // ── Cap enforcement (MAX_ACTIVE_MUTATIONS = 7) ──
  mockRedis.reset();
  await post('/internal/triggers/on-app-install', {});
  const capOpts = JSON.parse((await mockRedis.get(dayVoteOptsKey(1))) ?? '[]') as string[];
  const capWinner = capOpts[0] as string;
  const seven = ALL_MUTATION_IDS.filter((id) => id !== capWinner);
  check(seven.length === 7, 'cap fixture: 7 other mutations');
  await mockRedis.set(activeMutationsKey(), JSON.stringify(seven));
  await mockRedis.hIncrBy(dayVotesKey(1), capWinner, 1);
  const capRun = await post('/internal/scheduler/daily-advance', {});
  check(capRun.body.mutationApplied === false, 'cap: winner not applied');
  const actCap = JSON.parse((await mockRedis.get(activeMutationsKey())) ?? '[]') as string[];
  check(actCap.length === 7, 'cap: active list stays at 7');
  const dnaCap = JSON.parse((await mockRedis.get(dnaKey())) ?? '[]') as unknown[];
  check(dnaCap.length === 0, 'cap: no DNA node for an unapplied change');
  check(mockReddit.lastTitle.includes('mutation capacity') === false, 'title unaffected by cap');
  const capComment = mockReddit.comments[mockReddit.comments.length - 1] as { text: string };
  check(capComment.text.includes('mutation capacity'), 'capacity-format comment');

  // ── Post creation failure → partial success, clock NOT rolled back ──
  mockRedis.reset();
  await post('/internal/triggers/on-app-install', {});
  mockReddit.failNextPost = true;
  const pf = await post('/internal/scheduler/daily-advance', {});
  check(pf.body.success === true && pf.body.postCreated === false, 'post failure → partial success');
  check((await mockRedis.get(currentDayKey())) === '2', 'post failure: clock stays advanced');
  check((await mockRedis.get(postIdKey(2))) === undefined, 'post failure: no postId stored');
  const backfill = await post('/internal/menu/create-post', {});
  check(backfill.status === 200, 'mod can backfill the missing post via menu');

  // ── Comment failure → tolerated ──
  mockRedis.reset();
  await post('/internal/triggers/on-app-install', {});
  mockReddit.failNextComment = true;
  const cf = await post('/internal/scheduler/daily-advance', {});
  check(cf.body.success === true && cf.body.commentPosted === false, 'comment failure tolerated');
  check((await mockRedis.get(currentDayKey())) === '2', 'comment failure: clock advanced');

  // ── Resume: config written, clock rewound → completes without dupes ──
  mockRedis.reset();
  await post('/internal/triggers/on-app-install', {});
  const rOpts = JSON.parse((await mockRedis.get(dayVoteOptsKey(1))) ?? '[]') as string[];
  await mockRedis.hIncrBy(dayVotesKey(1), rOpts[0] as string, 2);
  await post('/internal/scheduler/daily-advance', {});
  // Simulate crash-before-Step-6: rewind clock, clear the duplicate marker.
  await mockRedis.set(currentDayKey(), '1');
  await mockRedis.del(lastAdvanceKey());
  const rPosts = mockReddit.submitCount;
  const rComments = mockReddit.comments.length;
  const rDna = (JSON.parse((await mockRedis.get(dnaKey())) ?? '[]') as unknown[]).length;
  const rActive = (JSON.parse((await mockRedis.get(activeMutationsKey())) ?? '[]') as unknown[]).length;
  const res = await post('/internal/scheduler/daily-advance', {});
  check(res.body.success === true && res.body.newDay === 2, 'resume: advance completes');
  check((await mockRedis.get(currentDayKey())) === '2', 'resume: clock finally increments');
  check(
    (JSON.parse((await mockRedis.get(dnaKey())) ?? '[]') as unknown[]).length === rDna,
    'resume: no duplicate DNA'
  );
  check(
    (JSON.parse((await mockRedis.get(activeMutationsKey())) ?? '[]') as unknown[]).length === rActive,
    'resume: no duplicate mutation'
  );
  check(mockReddit.submitCount === rPosts, 'resume: post not recreated');
  check(mockReddit.comments.length === rComments, 'resume: comment not duplicated (marker)');

  // ── Force-advance menu: works, double-tap blocked, stale window re-arms ──
  mockRedis.reset();
  mockReddit.comments.length = 0;
  await post('/internal/triggers/on-app-install', {});
  const f1 = await post('/internal/menu/force-advance', {});
  check(f1.body.success === true && f1.body.newDay === 2, 'force advance Day 1 → 2');
  check(
    typeof f1.body.navigateTo === 'string' && String(f1.body.navigateTo).includes('/comments/'),
    'force advance returns navigateTo'
  );
  const f2 = await post('/internal/menu/force-advance', {});
  check(String(f2.body.message).includes('Already advanced'), 'double-tap → skipped (5min window)');
  check((await mockRedis.get(currentDayKey())) === '2', 'double-tap: clock unchanged');
  // Age the marker beyond 5 minutes → force-advance may run again (multi-day testing).
  await mockRedis.set(lastAdvanceKey(), String(Date.now() - 6 * 60 * 1000));
  const f3 = await post('/internal/menu/force-advance', {});
  check(f3.body.success === true && f3.body.newDay === 3, 'stale force-advance → Day 3');
  // …but the scheduler's 2h window still suppresses an immediate cron duplicate.
  const sc2 = await post('/internal/scheduler/daily-advance', {});
  check(String(sc2.body.message).includes('Already advanced'), 'scheduler 2h window after fresh advance');
  check((await mockRedis.get(currentDayKey())) === '3', 'clock still 3 after suppressed cron');

  // ── Midnight-race submit-score (Phase 10 pitfall) ──
  mockRedis.reset();
  await post('/internal/triggers/on-app-install', {});
  await mockRedis.set(currentDayKey(), '2');
  await generateDayConfig(mockRedis as never, 2);
  mockReddit.setCurrentUsername('alice');
  const r1 = await post('/api/submit-score', { ...aliceScore, dayNumber: 1 });
  check(r1.status === 200, 'rollover: Day 1 score accepted while on Day 2');
  const r2 = await post('/api/submit-score', { ...aliceScore, dayNumber: 1 });
  check(r2.status === 409, 'rollover: double-play still guarded on Day 1 keys');
  const r3 = await post('/api/submit-score', { ...aliceScore, dayNumber: 0 });
  check(r3.status === 409, 'rollover: day 0 rejected');
  const r4 = await post('/api/submit-score', { ...aliceScore, dayNumber: 3 });
  check(r4.status === 409, 'rollover: future day rejected');
  const streakRaw = await mockRedis.hGet(playerKey('alice'), 'streak');
  const lastPlayed = await mockRedis.hGet(playerKey('alice'), 'lastPlayedDay');
  check(streakRaw === '1' && lastPlayed === '1', 'rollover submit books streak against Day 1');
  mockReddit.setCurrentUsername(undefined);
}

// ── Run ───────────────────────────────────────────────────────────────

run()
  .then(() => runS12())
  .then(() => runS13())
  .then(() => runS14())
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
