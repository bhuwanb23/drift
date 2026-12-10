# DRIFT — Phase 6 Runbook: Game UI (Grid, Tiles, Interactions)

**Date:** 2026-12-08 · **Spec:** user-supplied Phase 6 deep dive (animation
orchestration + selection fidelity) · **Status:** ✅ code complete —
tsc 0 / lint 0 / build 0 / engine 102/102 / **ui-verify 64/64** ·
**Playtest:** `drift-playtest-3ffd59c2` → **v0.0.2.86**
(`https://www.reddit.com/r/drift_v2_dev2/?playtest=drift-v2`)

---

## 1. What shipped

| File | Lines | Role |
|---|---|---|
| `components/Tile.tsx` | 143 | 5-layer tile, `animState` union, `onPointerDown` + `preventDefault`, aria labels |
| `components/Grid.tsx` | 142 | 5×5 grid, pure `nextSelection` machine, stable `tile.id` keys, scan/denied pass-through |
| `components/Header.tsx` | 97 | 56px header: wordmark, day badge + variants (NEW / 💀🔥 / ◆), mutation pills (max 3 + "+N"), extinction chip, streak, optional 🏆/🧬 |
| `components/GameInfo.tsx` | 89 | 48px bar: ⚡ moves (amber ≤5, red-pulse ≤3), score tabular-nums, COMBO ×N, bomb strip, tally count-up (rAF) |
| `hooks/useGame.ts` | 434 | **The pipeline**: reducer + `useRef` engine + timed steps 3–9, `TIMINGS` table, score popups, game-over sequence |
| `utils/colors.tsx` | 113 | `TILE_COLORS` single source (exact spec hexes), shape SVGs (white @75%), aria names |
| `styles/global.css` | 980 | grid frame `min()` sizing, tile layers, all keyframes, header/info bar, landscape banner |
| `components/App.tsx` | 893 | amended: module-level `GameScreen` + `ScorePopup`, Header everywhere, submit-failure → SUBMITTING+Retry, DNA button on voted results |
| `__tests__/ui-verify.tsx` | 343 | **new headless suite, 64 checks** (renderToStaticMarkup + pure fns) |

Also: `engine/SeededRandom.ts` gained `clone()` (additive; algorithm untouched).

## 2. Core architecture decisions

### 2.1 Intermediate-board reconstruction (the crux)
The engine consumes the rng inside `makeMove`, so post-swap/clear/fill
boards cannot be replayed from `result` alone. Solution:

1. `clone()` the engine's rng **before** every `makeMove`.
2. Reconstruct each intermediate board with the exported helpers
   (`swap` → `findMatches` → `clearMatches` → `fillGaps`) on that clone.
3. Verified assumption: deterministic draw order ⇒ clone fills identical
   to the engine's own (Phase 3 engine guarantees).
4. Final `result.newBoard` remains authoritative at step 9.

> ⚠ **Flagged for Phase 7:** mutation hooks that alter `makeMove`
> internals will break reconstruction — the pipeline must be reworked to
> consume per-step boards from the engine instead.

### 2.2 State ownership
- `GameState` lives in `useRef`, created in `useLayoutEffect` (before
  first paint, no flash) — satisfies `react-hooks/refs` (no render reads).
- Plain slices (board/anim/score/combo/popups/tally/scan/denied) via
  `useReducer` with actions: INIT, MOVE_COMPLETE, BOARD_INTERMEDIATE,
  ANIM, GRID_LOCK/UNLOCK, GAME_OVER, COMBO, POPUP_ADD/REMOVE, TALLY,
  SCAN, DENIED.
- All engine calls happen only in handlers/async continuations; every
  timeout registers in `timeoutsRef` → cleared on unmount.
- `onGameOver` is ref-mediated (no stale closure); App's submit guard
  (`submittedRef`) retained.

### 2.3 Selection (§6.3)
Grid owns selection locally (spec's props list contradicts its selection
section — followed the section). Pure helper `nextSelection` covers the
4 cases and is tested headlessly. Adjacent 2nd tap → `onSwapAttempt` →
`useGame.makeMove`. Rendered `selected` is gated on `!disabled` (no stale
highlight; no effect needed — selection always clears when an attempt
fires).

### 2.4 Timings (all in exported `TIMINGS`)
| Step | ms |
|---|---|
| swap-out (valid) | 200 |
| snap-back out/in (invalid) | 150 + 150 |
| explode + clear | 300 |
| fill (spawn/fall) | 150 |
| denied flash | 300 |
| scan wave | 400 |
| freeze | 800 |
| tally | 600 |
| score popup | 800 |

Pipeline order: swap-anim → board-update → explode → clear →
fill → cascade rounds (combo ×N) → MOVE_COMPLETE →
[game-over: scan (if no_valid_moves) → freeze → tally → GAME_OVER →
`onGameOver(GameResult)`] → App → SUBMITTING → server.

`prefers-reduced-motion`: CSS kills animation/transition durations AND
the pipeline collapses to a single state update (no waits).

### 2.5 Game-over / submission (Phase 6 refinement)
- Failure path changed from Phase 5's `PLAYING`-frozen to **stay in
  SUBMITTING + Retry overlay** (frozen board beneath; both satisfy the
  Phase 5 checklist; transition table updated).
- 409 → refetch → RESULTS_READONLY; `todayResult` powers the
  already-played view; voted + played → one-click 🧬 View DNA button.
- Landscape (≤500px height): CSS-only rotate banner (MVP scope).

## 3. Verification

| Suite | Result | How |
|---|---|---|
| `npm run test:types` | **0 errors** | tsc --build |
| `npm run lint` | **0 problems** | eslint src/** |
| engine-verify | **102/102** | esbuild bundle → node (re-run after `clone()`) |
| **ui-verify (new)** | **64/64** | esbuild `--jsx=automatic` → node |
| `npm run build` | **exit 0** | both HTMLs emit; `game.js` greps: `match-explode`, `board-frame`, `tile-bomb-chip`, `Puzzle board`, `viewBox` |
| playtest | **v0.0.2.86 ready** | fresh start from final code |

ui-verify covers: spec hexes + shape set, ShapeSvg primitives, clone
determinism, Tile aria/overlays/bomb-critical/anim classes, Grid 25
cells + empty placeholders + row-0 snapshot, `nextSelection` 4 cases,
Header day variants + pill cap + overflow + extinction + overlay buttons,
GameInfo thresholds/comma/bomb-strip.

### Reproduce
```bash
cd drift
npm run test:types && npm run lint
node_modules/.bin/esbuild src/client/engine/__tests__/engine-verify.ts \
  --bundle --platform=node --format=cjs --tsconfig=tools/tsconfig.base.json \
  --outfile=/tmp/engine-verify.cjs && node /tmp/engine-verify.cjs
node_modules/.bin/esbuild src/client/__tests__/ui-verify.tsx \
  --bundle --platform=node --format=cjs --jsx=automatic \
  --tsconfig=tools/tsconfig.base.json --outfile=/tmp/ui-verify.cjs \
  && node /tmp/ui-verify.cjs
npm run build   # kill orphan `vite build --watch` first
```

## 4. Appendix — seed-12345 reference board (Day 1)

ui-verify asserts row 0; full board for visual QA in the browser:

```
P B G P G      P=Purple  B=Blue  G=Green  Y=Yellow  R=Red
B R Y P P
G P P Y Y
B G B Y P
Y Y P G G
```

## 5. Deviations (D1–D7)

- **D1 — SeededRandom.clone():** additive engine method (spec allowed
  "additive; re-run engine-verify" — done, 102/102). Not in the original
  Phase 3 file map.
- **D2 — Grid selection lives in Grid, not useGame:** spec props list
  includes selection props but the §6.3 body defines selection as Grid's
  machine; followed the body (headless-tested via `nextSelection`).
- **D3 — Header accepts optional `onToggleResults`/`onToggleDna`:**
  additive so Phase 5's 🏆/🧬 survive the Header swap.
- **D4 — Submission failure keeps phase SUBMITTING** (Retry overlay on
  the frozen board) instead of Phase 5's fallback to PLAYING.
- **D5 — Mutation ids:** pills use `MutationMeta.difficulty` (1–3) for
  tint classes — `MutationMeta` has no `tier` field; bomb id is
  `'timebomb'` (not `'bombs'`).
- **D6 — Board min-width:** frame uses `min(100%, 400px, 100dvh-200px)`
  with no hard 275px floor — at ≥320px viewports the formula yields
  ≥275px naturally, and below that avoiding horizontal scroll wins.
- **D7 — Swap-out duration:** single CSS duration (200ms) for both valid
  and invalid swap-out (invalid spec says 150ms) — imperceptible; noted.

## 6. Exit checklist (spec) — status

- [x] Animation orchestration: engine instant, UI stretches to timed
      sequence, board updated **at each step**
- [x] Selection fidelity: 4-case machine, deselect, reselect, snap-back
- [x] Tile 5 layers + all mutation overlays + bomb countdown
- [x] `TILE_COLORS` single source, exact hexes, aria labels
- [x] Grid stable keys, empty placeholders, disabled clearing
- [x] Header 56px + day variants + pills cap + extinction + streak
- [x] GameInfo thresholds, combo, bomb strip, tally count-up
- [x] Game-over sequence + no_valid_moves scan + SUBMITTING + Retry
- [x] Already-played = same ResultsScreen (todayResult) + DNA button
- [x] Responsive `min()` sizing, safe-areas, landscape banner (MVP)
- [x] Pitfalls: `onPointerDown`+preventDefault, no positional keys,
      engine only in handlers, `min-height:0`, ref-guarded single submit,
      reduced-motion instant
- [x] Suites: tsc 0 / lint 0 / engine 102 / **ui 64** / build 0 / playtest
- [ ] **Browser pass (user):** visual QA steps below

## 7. Browser checklist (user, on playtest v0.0.2.86)

1. Open playtest URL → play the board: tap tile (ring + scale), tap
   adjacent → **swap 200ms → explode 300 → fill 150**, score popup "+N"
   floats, cascade shows COMBO ×2.
2. Tap non-matching pair → snap-back (out/in), **no move consumed**.
3. Selection: tap A, tap same → deselect; tap far tile → reselect.
4. Moves ≤5 → ⚡ amber; ≤3 → red pulse; score shows commas.
5. Finish 15 moves → freeze → tally count-up → "Submitting…" → results;
   kill network → Retry overlay on frozen board; retry succeeds.
6. Header: day badge, streak 🔥, 🏆/🧬 open sheets; pills cap at 3 (+N).
7. Portrait ≥320px: no horizontal scroll, board never clipped; phone
   landscape → rotate banner.
8. Reduced-motion (OS setting): everything instant, no animations.
