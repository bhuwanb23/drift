# DRIFT — Phase 5 Runbook: Client Shell (React App + Devvit Bridge)

**Date:** 2026-12-09 · **Spec:** user-pasted deep dive §5.1–5.7 + verification strategy · **Status:** ✅ CODE COMPLETE (browser steps pending user)
**Verification:** tsc 0 · lint 0 · build 0 · both HTML entries emit · route harness **200/200** · playtest rebuilt → v0.0.2.30+

---

## 1. Deliverables

| File | Lines | Role |
|---|---:|---|
| `src/client/splash.html` / `game.html` | 16+16 | shells: `#root`, own module script, `viewport-fit=cover`, `color-scheme` meta, DRIFT title |
| `src/client/splash.tsx` | 90 | inline preview: `/api/splash` (800ms budget), generic fallback, `requestExpandedMode(e.nativeEvent, 'game')` |
| `src/client/splash.css` | 166 | plain CSS (no Tailwind): gradient card, sweep animation, ≥54px CTA, reduced-motion |
| `src/client/game.tsx` | 95 | boring entry: `global.css` → StrictMode → ErrorBoundary → `<App/>` + window error net |
| `src/client/components/App.tsx` | 895 | state machine (11 phases + overlay field), login gate, minimal wired board, results/vote/share |
| `src/client/hooks/useDevvit.ts` | 101 | React layer: 5 typed actions, `isLoading` (in-flight counter), typed `error`, context accessors |
| `src/client/utils/api.ts` | 203 | transport: `ApiError{code,kind}`, 10s timeout, read-retry-once, no-mutation-retry, defensive JSON |
| `src/client/styles/global.css` | 491 | design system: dark-default vars + light `prefers-color-scheme` override, `@theme` tokens, shell/board/sheets/motion |
| **Deleted:** `hooks/useCounter.ts`, `shared/api.ts`, `index.css` | — | template counter (Phase 4 handoff); `shared/api.ts` removal closes the Phase 4 deferral |

**Server amendments (all four, before client code):**
- `shared/types.ts` += `SplashResponse`/`SplashMutation`, `InitResponse.todayResult?` (375 lines total)
- `server/routes/api.ts` += `GET /api/splash`; identity via `reddit.getCurrentUsername()` on init/submit-score/vote (bodies ignored); submit stores full `GameResult` at `dayResultKey` (TTL 8d); init returns `todayResult` when played (487 lines)
- `server/utils/redis-keys.ts` += `dayResultKey(day, username)`
- Tutorial flag: **cheap option taken** — `totalGames === 0` drives TUTORIAL (no new field/route)

## 2. Exit checklist → verification

| Item | Status | How |
|---|---|---|
| Both HTML inputs → both files in `dist/client` | ✅ | `npm run build` → `splash.html`+`game.html`+`default.js/css`+`game.js/css` (the `@devvit/start` plugin auto-discovers devvit.json entrypoints — **no vite.config change needed**, see D1) |
| `devvit.json` entrypoints inline→splash, expanded→game | ✅ | pre-existing template config: `default{inline,entry:splash.html}` + `game{entry:game.html}` → expansion key **`'game'`** |
| splash renders day/emojis/streak/button ≤300px no scroll | ⏳ browser | code-complete; `overflow:hidden`, `min-height:300px`, verified visually by user (spec steps 2–3) |
| `requestExpandedMode` sync in handler, correct key | ✅ code | `onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}` — no await/timeout; `'game'` matches config |
| splash usable when `/api/splash` fails | ✅ | generic card renders while data is null — button never waits; 800ms budget abort → still generic |
| `game.tsx` StrictMode + `global.css` + render-error fallback | ✅ | ErrorBoundary + `window 'error'` net + `unhandledrejection` log |
| `api.ts` typed fns, defensive parse, `ApiError` kind, relative URLs, retry policy | ✅ | 6 endpoint fns; reads retry once @700ms (network/5xx only); mutations never; 429 → human message |
| `useDevvit` 5 actions + isLoading + typed error | ✅ | + `lastErrorCode`, `username/postId/subredditName` |
| Init effect abort-safe | ✅ | AbortController per boot, `aborted` checks after every await, boot deferred one tick (lint `set-state-in-effect`), StrictMode cleanup cancels the timer → exactly one boot |
| App implements all states | ✅ | BOOT/LOADING/NOT_LOGGED_IN/ERROR_INIT/NOT_READY/TUTORIAL/PLAYING/SUBMITTING/RESULTS/RESULTS_READONLY/VOTED + `overlay` field |
| Submit failure keeps score + retry | ✅ | `pendingResult` + `submitFailed` → frozen PLAYING + "Retry submission"; never resets the board |
| Game-over submits exactly once | ✅ | `submittedRef` check-and-set before network call |
| Login gate only logged-out, prompt on tap only | ✅ | boot pre-checks `context.username` (no 401 round trip); `showLoginPrompt()` inside click handler |
| Post-login recovery | ⏳ browser | focus/visibilitychange re-reads `context.username` → `fetchInit`; 20s timeout → retry + reload instruction. **Which path actually works must be confirmed in playtest (spec: hard-code the verified path)** |
| Loading skeleton + ~350ms minimum | ✅ | 25 pulsing tiles + `ensureMinDisplay(350)` |
| CSS vars, dark default, light override, tiles vivid | ✅ | `:root` dark; `@media (prefers-color-scheme: light)` swaps palette **and** tile values (darker hues) |
| `100dvh`, safe-area, `min-height:0` | ✅ | shell/zone/footer rows; `padding-top: max(safe-area, 40px)` clears Devvit chrome |
| overscroll/touch-action/tap-highlight/user-select | ✅ | global + `touch-action:none` on `.board` |
| `prefers-reduced-motion` | ✅ | global kill-switch + splash sweep off |
| `tsc --noEmit` zero | ✅ | `npm run test:types` → 0 |
| All four amendments applied before Phase 5 code | ✅ | see §1 |

## 3. Contract amendments — as implemented

1. **`GET /api/splash`** → `{dayNumber, isExtinction, activeMutations:[{id,emoji,name}], streak?}`. Best-effort: even an uninitialized server answers 200 (day + `[]`), so the endpoint can never be a gate. Streak only from `?username=` (display-only).
2. **`todayResult`** — submit-score persists the full `GameResult` JSON (`drift:day:{N}:result:{user}`, TTL 8d); init parses it when `hasPlayedToday` (score/rank *and* breakdown/moves for the results screen). Played-but-missing row → `null` → degraded card, never a crash.
3. **Server identity** — `reddit.getCurrentUsername()` on init/submit-score/vote; body usernames ignored (types unchanged → additive). Harness mock grew `setCurrentUsername()` and scenarios switch identity per player.
4. **Tutorial** — `totalGames === 0` (cheap option, as spec recommended under time pressure).

## 4. Design decisions

1. **Engine in `useState`, not a ref** — React Compiler-era lint (`react-hooks/refs`) forbids ref reads during render; the GameState instance is stored as state (identity stable, mutated in place via `makeMove`, `tick` forces re-render). Handlers close over fresh state each render.
2. **Boot deferred `setTimeout(0)`** — satisfies `react-hooks/set-state-in-effect` while keeping StrictMode's cleanup cancelling the timer → a single init request even in dev.
3. **Vote counts hidden until voted** — no pre-vote tallies endpoint exists (Phase 4 scope); showing0s would be noise and the Phase 2 comment warns about anchoring bias. Post-vote → `VoteResponse.updatedOptions` with bars.
4. **Vote 409 recovery** → refetch init → generic "already voted" VOTED view (no tallies GET; D3).
5. **Splash = generic-until-data**, not error states: `data === null` renders the fallback; there is no failure UI at all (spec: never block the play button).
6. **Minimal board in Phase 5** — tap-tap adjacent swap through the real engine (`makeMove`/`getResult`), colored by `TileColor` vars; Phase 6 replaces visuals/interactions. Enough to play → submit → results end-to-end.
7. **No in-app close button** (spec: Devvit owns chrome) → the "abandon mid-game" confirm dialog has no trigger; Devvit's close = abandon, nothing submitted (matches §5.5 abandon handling).
8. **Leaderboard/DNA sheets are stubs that still fetch** — opening one calls `fetchLeaderboard()`/`fetchDNA()` and shows the count + "arrives in a later update" (exercises endpoints without building Phases 8/11 UI).
9. **Chunking**: `utils/api.ts` is shared by both entries → lands in the shared `jsx-runtime.js` chunk (verified in dist); splash-specific code stays in `default.js` (1.5 kB) — no App/Tailwind leakage into the feed bundle.
10. **Theme source**: client `Context` exposes no Reddit theme field (recon of `BaseContext`) → `prefers-color-scheme` is the fallback per spec.

## 5. Deviations from the pasted spec

| # | Spec said | We did | Why |
|---|---|---|---|
| D1 | "vite.config.ts must declare `rollupOptions.input` for both HTML files" | **no change** — `@devvit/start/vite` plugin auto-discovers `devvit.json` entrypoints | both files already emit (verified in dist); manual input would fight the plugin |
| D2 | PLAYING → back/close → confirm-abandon dialog | no dialog (no own close button) | spec also forbids drawing a close button; Devvit's close abandons cleanly per §5.5 |
| D3 | vote 409 → "refetch tallies" | refetch init → generic voted view | no GET-tallies endpoint in Phase 4 scope; rare path (cross-session double vote) |
| D4 | leaderboard/DNA = stub buttons only | stubs that fetch counts first | exercises the two read endpoints live without building the sheets |
| D5 | boot: LOADING → init → "no username → NOT_LOGGED_IN" | username pre-check → gate directly (401 path also handled) | saves a guaranteed-401 round trip; both transitions still exist |
| D6 | post-login: "verify which behavior your installed version exhibits, hard-code the working path" | focus-retry implemented + reload fallback copy — **unverified** | needs a real browser login flow; listed for playtest (spec step 7) |

## 6. Verification commands

```bash
npm run test:types && npm run lint          # 0 / 0
# stop playtest first (Vite lock), then:
npm run build                               # exit 0; dist/client has splash.html + game.html
node_modules/.bin/esbuild src/server/__tests__/routes-verify.ts \
  --bundle --platform=node --format=cjs \
  --alias:@devvit/web/server=./src/server/__tests__/mock-devvit.ts \
  --tsconfig=tools/tsconfig.base.json --outfile=/tmp/routes-verify.cjs && node /tmp/routes-verify.cjs
# → 200/200, ROUTE VERIFY OK
```

## 7. Open items — user browser pass (spec verification 2–10)

Playtest: `https://www.reddit.com/r/drift_v2_dev2/?playtest=drift-v2`

1. **Inline render (logged in)**: wordmark, Day N, mutation row, streak chip, button — no clipping/scroll at 320px and 390px.
2. **Inline (logged out)**: no streak, button works, no console errors.
3. **Expansion**: tap → game entrypoint opens; ONE `/api/init` in prod build (two in dev is fine).
4. **Fresh player**: TUTORIAL → PLAYING → finish → SUBMITTING → RESULTS with breakdown + share box.
5. **Returning player**: reopen → RESULTS_READONLY with real score/rank (amendment #2); no way to replay.
6. **Login gate** (logged-out expand): prompt only on tap; **confirm which post-login path works** (focus re-read vs reload) → we hard-code it (D6).
7. **Failure modes**: offline → ERROR_INIT + working retry; 503 → human message.
8. **Theme**: dark/light toggle readable, no white flash in dark.
9. **Small screen** 360×640: board fits, footer visible, safe-area clears home indicator.

Also pending user review: Phase 4 D1–D6, Phase 3's 2 deviations, Devpost Field 2 (public sub name), and the **deadline clock discrepancy flagged in the Phase 4 summary** (sandbox clock read Dec 9 12:10 IST vs stated deadline Dec 9 07:30 IST).
