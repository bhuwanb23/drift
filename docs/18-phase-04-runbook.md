# DRIFT — Phase 4 Runbook: Server Layer

**Date:** 2026-12-08/09 · **Spec:** user-pasted deep dive §4.1–4.13 · **Status:** ✅ COMPLETE
**Verification:** tsc 0 · lint 0 · build 0 · route-harness **181/181** · live trigger proven in `devvit logs`

---

## 1. Deliverables

| File | Lines | Role |
|---|---:|---|
| `src/server/index.ts` | 45 | app assembly: request-log middleware, error boundary, mounts `/api` + `/internal/{menu,triggers,scheduler}`, `serve()` |
| `src/server/routes/api.ts` | 410 | 5 client routes: init / submit-score / vote / leaderboard / dna |
| `src/server/routes/triggers.ts` | 39 | `POST /internal/triggers/on-app-install` → Day-1 init (no auto-post), always 2xx |
| `src/server/routes/menu.ts` | 46 | `POST /internal/menu/create-post` — dedup 409, returns `{success,postId,postUrl,navigateTo}` |
| `src/server/routes/scheduler.ts` | 20 | `POST /internal/scheduler/daily-advance` stub → 200 (Phase 10) |
| `src/server/services/gameService.ts` | 194 | getCurrentDay, get/setDayConfig, initializeDay1, generateDayConfig, `seedForDay` export |
| `src/server/services/scoreService.ts` | 79 | submitScore, getLeaderboard, getPlayerRank, getTotalPlayers |
| `src/server/services/voteService.ts` | 105 | castVote, getVoteTallies, hasVoted, readVoteOptions, getWinningMutation |
| `src/server/services/streakService.ts` | 51 | §4.9 day-counter streak rules |
| `src/server/utils/redis-keys.ts` | 75 | +`postIdKey`; SET/LIST comments corrected → HASH/JSON-STRING reality |
| `src/server/utils/errors.ts` | 25 | `ApiError {error, code, field?}` + `jsonError` |
| `src/server/utils/seeded-random.ts` | 76 | mulberry32 twin of client engine (tsconfig.server rootDir blocks shared import) |
| `src/shared/constants.ts` | 80 | +`MAX_PLAUSIBLE_SCORE = 50_000` |
| `src/shared/mutation-meta.ts` | 98 | +`ALL_MUTATION_IDS` (derived from META keys — never drifts from union) |
| `src/server/__tests__/mock-devvit.ts` | 164 | in-memory redis/reddit/context — bundled via esbuild `--alias` |
| `src/server/__tests__/routes-verify.ts` | 520 | 181-check console harness (10 sections) |

**Deleted:** `routes/forms.ts` + `example-form.html` (template), `core/post.ts` (orphaned after menu rewrite).
**Kept:** `src/shared/api.ts` — client `game.tsx → useCounter` still imports it; removed in Phase 5.
**prod server total:** 1 172 lines (tests 684).

## 2. Exit checklist → verification

| Checklist item | Result | How proven |
|---|---|---|
| `tsc` server clean | ✅ | `npm run test:types` → 0 errors (both tsconfigs) |
| lint clean | ✅ | `npm run lint` → 0 errors |
| `npm run build` succeeds | ✅ | exit 0, "Build complete" (must run when playtest watch is stopped — Vite lock) |
| playtest starts, no server errors | ✅ | fresh session → `Playtest ready v0.0.2.2`, zero error lines |
| `/api/init` returns valid InitResponse | ✅* | harness S3 asserts full shape (dayConfig 3-vote ballot, player defaults, topScore, dna); *live client call lands in Phase 5 — template client only calls `/api/counter` (now 404 by design) |
| trigger initializes Day 1 | ✅ **LIVE** | real install cycle → `devvit logs`: `Dec 9 06:40:13 [trigger] on-app-install: Day 1 config written` + `POST /internal/triggers/on-app-install → 200` |
| no hardcoded redis keys | ✅ | grep `drift:` outside `__tests__` → only `redis-keys.ts` |
| `postIdKey` added | ✅ | helper + menu dedup + 8-day TTL (harness S8) |
| devvit.json menu → `/internal/menu/create-post` | ✅ | endpoint + label "Create DRIFT Daily Post" |
| route harness | ✅ | **181/181** (`esbuild --alias:@devvit/web/server=mock… && node /tmp/routes-verify.cjs`) |

Live cycle used: `npm run deploy` → `devvit uninstall drift_v2_dev2` → `devvit install` (**v0.0.2**) → `devvit logs --since 3m`. Playtest *updates* do **not** re-fire `onAppInstall` — only a fresh install does.

## 3. Design decisions

1. **Context via direct imports** — `{context, redis, reddit}` from `@devvit/web/server` (installed template pattern). The deep dive's `c.get('devvit')` accessor does not exist in SDK 0.15.7. Services still receive `redis` as a parameter (Rule 1/2 preserved).
2. **Platform-forced adaptations (user-accepted):** no SET commands → `dayPlayedKey`/`dayVotedKey` are HASHes (`hSet`/`hGet!==undefined`, TTL 8d); no LIST commands → `activeMutations`/`mutationHistory` are JSON STRINGs (readers treat missing as `[]`); no `zRevRank` → rank = one full `zRange(by:'rank', reverse)` (tie-exact, O(players)).
3. **Ballot dual-write** — `setDayConfig` writes both the config HASH and the `dayVoteOptsKey` STRING (same JSON). Found by the harness: without the mirror every vote 400'd ("Invalid vote option").
4. **Two "Top%" numbers, on purpose:** `GameResult.percentile` keeps the Phase 2 true-percentile formula; `shareText` uses rank-based `floor((rank−1)/total×100)+1` (spec example: 42/1203 → "Top 4%"; rank 1/1 → "Top 1%", not "Top 100%"). Deviation logged §4-D2.
5. **Validation split per spec:** routes own HTTP guards (401/403/409/400 + plausibility ≤ 50 000 + breakdown sum + movesUsed range); services throw plain Errors → route catch → 500 (Rule 2). Vote option validity is checked in **both** route (clean 400) and `castVote` (defense in depth, spec §4.6).
6. **`submitScore(redis, day, user, score, breakdown)`** — signature kept from §4.4; `breakdown` intentionally unused there (validation is the route's, §4.5 step 4).
7. **Determinism:** `seedForDay(n) = (n×1_000_003 + 42_000_007)>>>0` (Day 1 = 43 000 010 ✓); Day-1 ballot = `SeededRandom(43000010).pickN(ALL_MUTATION_IDS, 3)`; `generateDayConfig` — extinction (`n%7===0`) ballots from ACTIVE mutations (returns all if <3), normal days from INACTIVE; one rng draw per step → identical seeds ⇒ identical configs.
8. **Tie-breaks are first-ballot-option** — `getWinningMutation` and per-option `isWinning` share the rule (deterministic, no name-based sort).
9. **Streak edge:** `lastPlayedDay === currentDay` leaves the streak unchanged (the double-play guard makes it unreachable in practice; we don't punish the impossible case).
10. **Trigger/menu always 2xx-or-mapped:** trigger never leaves 2xx (Devvit retries); menu errors map to `{error,code}` (503/409/500); scheduler stub 200. `TriggerResponse = {}` / `UiResponse` all-optional in SDK → plain objects satisfy both; success adds Devvit's `navigateTo`.
11. **Request log registered before routes** (wraps handlers → logs status after `next()`); `onError` → `{error:'Internal server error', code:500}`, `notFound` → `{error:'Not found', code:404}`.
12. **Harness architecture:** production code carries zero test hooks — esbuild `--alias` swaps `@devvit/web/server` for `mock-devvit.ts` at bundle time. `routes-verify.ts` re-creates the index.ts mount tree (importing index.ts would trigger `serve()`); live playtest proves the real assembly. Mock implements only the methods actually called.
13. **`MAX_PLAUSIBLE_SCORE = 50_000`** in shared constants (server rejects anything above with field `score`).
14. **`ALL_MUTATION_IDS = Object.keys(MUTATION_META)`** — one source of truth for the ballot pool.
15. **SeededRandom server twin** — duplicate of the client class (rootDir prevents sharing); if the algorithm ever changes, change BOTH copies.

## 4. Deviations from the pasted spec

| # | Spec said | We did | Why |
|---|---|---|---|
| D1 | context via `c.get('devvit')` | direct `@devvit/web/server` imports | accessor absent in installed SDK 0.15.7 (recon) |
| D2 | share "Top N%" (example only) | rank-based `floor((rank−1)/n×100)+1`; `percentile` field keeps Phase 2 formula | example pinned 42/1203→4%; both formulas satisfy it, ours also gives rank 1/1 → "Top 1%" |
| D3 | — | malformed JSON body → 400 | not spec'd; `{}`/missing username → 401 exactly as spec |
| D4 | submitScore takes breakdown | kept, unused (`_`-free per lint config) | spec signature fidelity; validation lives in route per §4.5 |
| D5 | menu `{success,postId,postUrl}` | + `navigateTo: postUrl` | Devvit web-view navigation on success |
| D6 | getVoteTallies → full `Record<MutationId,number>` | raw partial record; **route** zero-fills from ballot | hash only stores voted fields; zero-fill happens exactly where spec says ("when building the response") |

Platform-forced structures (HASH guards, JSON-string `activeMutations`, `zRange`-based rank) were pre-accepted by the user as logged deviations — items §3-2.

## 5. Verification commands

```bash
npm run test:types && npm run lint && npm run build          # all exit 0 (stop playtest first for build)
node_modules/.bin/esbuild src/server/__tests__/routes-verify.ts \
  --bundle --platform=node --format=cjs \
  --alias:@devvit/web/server=./src/server/__tests__/mock-devvit.ts \
  --tsconfig=tools/tsconfig.base.json --outfile=/tmp/routes-verify.cjs && node /tmp/routes-verify.cjs
# → 181/181, ROUTE VERIFY OK
npx devvit logs drift_v2_dev2 drift-v2 --since 5m            # after fresh install → [trigger] line
```

## 6. Open items / Phase 5 handoff

- **User review:** D1–D6 above (D1/D2 are the meaningful ones).
- Phase 5 replaces the template client (`game.tsx`, `useCounter`, `shared/api.ts` removal) and is the first live caller of `/api/init`.
- Template `shared/api.ts` counter types still imported by `client/hooks/useCounter.ts` — file stays until Phase 5.
- `/api/counter` no longer exists → template client's counter button will 404 until Phase 5 (expected).
- Phase 10 implements `scheduler/daily-advance` (rollover, vote resolution, DNA append, extinction application).
- Vite build lock: stop playtest (and its orphan `vite build --watch` child) before running `npm run build`.
- Sandbox egress to `oauth.reddit.com` was blocked mid-phase ("network policy") — post-listing checks unavailable; trigger proof came from `devvit logs` instead.
