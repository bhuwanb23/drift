# Phase 10 — Daily Automation (Scheduler + Auto-Post) Runbook

> Executed: 2026-12-08 · app version **0.0.6** · spec = user's Phase 10 deep dive (§10.1–10.6 + exit checklist).
> Suite: tsc 0 · lint 0 · engine 102 ✓ · mutations 68 ✓ · ui 203 ✓ · **routes 348/348** (+88 Phase 10 checks) · build 0.

## What shipped

### Core — `server/services/dailyAdvanceService.ts` (Approach A)

`runDailyAdvance(redis, redditGate, { windowMs, subredditName, source })` — the single 10-step advance shared by the cron route and the mod menu. Never throws; routes always answer **200** (Devvit treats non-2xx from `/internal` as job failure).

| Step | Implemented as |
|---|---|
| 0 | **Idempotency via `drift:last_advance_at`** (see D1) + resume of interrupted runs (nextDay config exists ⇒ skip Steps 2–5, finish 6–8) |
| 1 | raw `drift:day` missing or dayConfig null ⇒ `{success:true, message:'App not initialized…'}` (Edge 5, HTTP 200) |
| 2 | `getWinningMutation(redis, day, seed)` → `{winner, totalVotes, winnerVotes}`; tie among >0 counts → `SeededRandom(seed+999).pick(tied)`; **0 votes ⇒ winner null (silent skip)** |
| 3 | JSON-array read-modify-write (D2): extinction → splice first occurrence; add → `push` (**oldest-first = the spec's rPush recommendation**); guards: already-present → skip (retry-safe), `MAX_ACTIVE_MUTATIONS (7)` → skip + warn, winner∉active on extinction → warn + heal |
| 4 | DNA node **and** `mutationHistoryKey` entry (D3 — Rule 2's cooldown source) appended together; day+winner guard makes heals idempotent; **capacity-blocked ⇒ no DNA** (nothing evolved) |
| 5 | `generateDayConfig(redis, nextDay)` (already writes config + mirrored `dayVoteOptsKey`, TTL 8d) |
| 6 | `drift:day` set **LAST**, immediately followed by the duplicate marker |
| 7 | post (title per §10.2), `postIdKey(nextDay)` TTL 8d; failure ⇒ log + `postCreated:false`, **no rollback** |
| 8 | evolution comment on `postIdKey(currentDay)` (§10.3 formats: add/remove/no-vote + capacity variant D5); marker `drift:day:{N}:evo_commented` TTL 8d prevents double-posts; failure ⇒ log only; no yesterday-post ⇒ skip silently |
| 9 | summary log + structured response `{success, previousDay, newDay, winner, postId, postCreated, commentPosted, mutationApplied, totalVotes, totalPlayers}` |

### Routes

- **`POST /internal/scheduler/daily-advance`** (cron `0 0 * * *`, already in devvit.json) — window **2h**; always 200, failures in body + logs.
- **`POST /internal/menu/force-advance`** (new devvit.json item `⚡ [DEV] Force Advance Day`, `forUserType: moderator`) — window **5min** (double-tap guard); returns `navigateTo` the new post = the mod's visible confirmation. Same `runDailyAdvance` (no HTTP loopback).
- **onAppInstall** now also attempts the founding post `🧬 DRIFT — Day 1 | The Evolution Begins` → `postIdKey(1)`; failure never fails the install (message says to use the menu).

### Midnight-race fix (spec pitfall)

`/api/submit-score` day sanity now accepts `dayNumber ∈ [currentDay-1, currentDay]` (integers ≥ 1 only). A game started on Day N and finished after rollover lands in **Day N's** keys (`dayPlayedKey`, scores ZSET, `updateStreak`, result, share) — streak math stays correct and the double-play guard still works per-day.

### Post titles / comments (verbatim per spec)

- Normal: `🧬 DRIFT — Day {N} | Mutations: {emojis…}` · Empty: `… | The Grid Is Quiet` · Extinction: `… | ☠️ EXTINCTION EVENT — Vote to Remove a Mutation`
- Comments: add (`🧬 **The game has evolved!**` + flavour text + stats), remove (`☠️ **EXTINCTION EVENT…**` + survivors), no-vote (`🧬 DRIFT continues...`), capacity (D5).

## Deviations (D-notes)

- **D1 — Step 0 reworked (spec's own inconsistency):** the literal check ("nextDay config exists < 2h ⇒ skip") cannot catch a post-increment duplicate (clock already N+1 ⇒ next day is N+2) and would freeze an advance interrupted before Step 6. Implemented instead: **`drift:last_advance_at`** written only at Step 6 (never by install, so install→force-immediately works) with the spec's windows (2h cron / 5min force) for duplicate suppression, **plus** a resume path when nextDay config exists but the clock never moved (skip 2–5, complete 6–8 — no freeze at any retry delay). Both checklist intents (duplicate-safe, retry-safe) hold; tested both ways.
- **D2 — No LIST commands:** `activeMutationsKey` is a JSON STRING (Phase 4 platform gap), so lPush/lRem/lRange became read-modify-write with `includes()` guards — identical semantics, including lRem's "absent ⇒ no-op". Ordering = append-at-tail (oldest first) per the spec's Edge-4 recommendation; MutationRunner executes newest-first.
- **D3 — `mutationHistoryKey` append added** (spec only names DNA): Phase 9 Rule 2 cooldown reads that history — without scheduler writes, removals would never cool down in production. Written in lockstep with DNA, same idempotency guard.
- **D4 — No comment pinning:** the current `@devvit/reddit` surface exposes no `distinguish`/stickies API. Comments are plain.
- **D5 — Fourth comment format:** when the 7-mutation cap blocks the winner (reachable: hardcode triple + Days 2–6 adds), the "has entered DRIFT" claim would be false — added an honest capacity variant; DNA skipped (nothing changed).
- **D6 — Post metadata day not embedded:** the spec's motivation (client inferring the day) is already solved — `/api/init` returns `dayNumber` on every load; `postData` left unused.
- **D7 — Menu feedback:** no toast API on menu responses; success returns `navigateTo` (Devvit opens the new post) + message, matching the existing create-post contract.
- **D8 — Mod-role check:** `forUserType: moderator` is enforced platform-side; no handler-level role API exists in `@devvit/reddit` (defense-in-depth not feasible).
- **D9 — Not-initialized body:** Step 1 says `success:false`, Edge 5 says `true` — chose **`true`** (matches Edge 5 and keeps cron telemetry clean; HTTP is 200 either way).
- **D10 — Edge Case 2 (0 inactive ⇒ force-extinction override) not implemented as written:** it would relax Phase 9's Rule 1 ("active never enter a normal ballot"). Unreachable anyway — `MAX_ACTIVE_MUTATIONS=7` of 8 guarantees ≥1 inactive, and Rule 3 already returns short ballots (1–2 options) when the pool shrinks. Rule 1 stays absolute.
- **D11 — RedditGate adapter:** routes cast the real `RedditClient` to the narrow `{submitCustomPost, submitComment}` interface (branded `t3_`/`t1_` ids otherwise fail strict checking); the service stays mock-friendly.

## Testing (routes-verify S14, 88 checks)

Not-initialized 200 · happy path (winner/seed/ballot/TTLs/title/active-append-order/DNA/history/comment-target+format+stats) · **duplicate cron → "Already advanced", zero side effects** · zero-vote (no DNA, active unchanged, clock advances, no-vote comment) · **extinction Day 7→8** (removal, DNA `removed`, cooldown live on Day 8 ballot, comment on Day 7's post) · already-active retry (no dup, DNA healed to 1) · **cap 7** (no add, no DNA, capacity comment) · post failure (partial success, clock kept, menu backfill works) · comment failure tolerated · **resume** (clock rewind + marker cleared → completes, no dup DNA/post/comment) · force-advance (works, 5min double-tap blocked, stale 6min re-arms → Day 3, scheduler 2h window then suppresses) · **rollover submit-score** (Day-1 score at Day-2 accepted, double-play/day0/future rejected, streak books against Day 1).

**Browser/manual (playtest):** mod menu → `⚡ [DEV] Force Advance Day` → new day live + new post + evolution comment on yesterday's post; second click within 5min = no-op.

**Phase 10 exit checklist:** all items green except the two platform-unavailable ones (comment pinning — D4; handler mod check — D8).

## Redis after a successful advance (spec table, as-built)

Same as spec, plus: `drift:last_advance_at` (global, permanent) · `drift:day:{N+1}:postId` · `drift:day:{N+1}:evo_commented` · `drift:mutations:history` gains `{day, action, mutationId}` · no `lPush` lists (JSON STRING instead — D2).

## Playtest

**v0.0.6** on r/drift_v2_dev2 (:5678) — fresh install re-ran onAppInstall (Day 1 + founding post). **TEMPORARY submission hardcode unchanged** (`initializeDay1` forces the triple; restore `[]` before release — runbooks 21 §3 / 22 §3 / 23 / this file).

**Awaiting Phase 11 GO** (DNA Strand, Streak, Onboarding & Results Screen).
