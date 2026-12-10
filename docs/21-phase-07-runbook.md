# DRIFT — Runbook 21: Phase 7 (Mutation System — Engine + First 3 Mutations)

**Status:** ✅ COMPLETE — 2026-12-08
**Suites:** tsc 0 · lint 0 · engine-verify **102/102** · mutations-verify **68/68** (new) · ui-verify **78/78** · routes-verify **200/200** · build 0
**Playtest:** `drift-playtest` **v0.0.3.2** — Day 1 initialized with the forced test triple (see TEMPORARY note)

---

## 1. What shipped

### 1.1 Registry + Runner (§7.1/§7.2)
- `src/client/engine/mutations/index.ts` — `MUTATION_REGISTRY` as an exhaustive `Record<MutationId, Mutation>` (8 keys: fog, gravity, contagion, timebomb, mirror, vortex, frozen, ghost — all `MUTATION_META` ids). Three real singletons + five `stub()`s. `getMutation` throws on unknown ids; `getAllMutationIds` returns the list.
- `src/client/engine/MutationRunner.ts` — ctor accepts `MutationId[]` **or** `Mutation[]` objects (engine-verify's blocker fixture pattern), resolves via `getMutation`, dedupes. Seed offsets applied HERE (fog +100 / gravity +200 / timebomb +400, all unique) — mutations receive the raw derived seed. All 8 hooks implement pass-through semantics for empty runners (identity tests in mutations-verify).

### 1.2 Three mutations (§7.5–§7.9)
- **Fog** (`fog.ts`): `onBoardGenerated` uses `SeededRandom(seed + 100)`… *as `seed` verbatim* — the runner already added 100 (spec text is self-referential; offset applied once, at the runner). Picks exactly `FOG_TILE_COUNT = 3` positions, sets `fogged: true`, **never touches color**. `renderOverlay` → per-tile def (tiles can be matched away → count shrinks; never grows).
- **Gravity** (`gravity.ts`): `onAfterMatch` = base `fillGaps` clone + `FallData` for **all 25 tiles** + `skipBaseFill: true`. New tiles spawn with `row = toRow + 1`. `renderOverlay` returns null (CSS handles visuals). Local `tileAt` helper avoids an engine import cycle.
- **TimeBomb** (`timebomb.ts`): `onBoardGenerated` (`seed + 400` applied by runner) → one random tile `isBomb = true, bombCountdown = 5`, color kept. `onMoveEnd` → `findBomb`; ticks **once per player move** (incl. blocked — engine calls moveEnd on both paths); at 0 → bomb + orthogonal **non-null** tiles destroyed (≤5, nulls guarded), `boardGapsCreated: true`, `scoreDelta: −100`, `detonated[]` returned. No bomb (defused by matching / already detonated) → plain `{ board }`.

### 1.3 Engine integration (§7.3)
- `MoveStep` union recorded on `MoveAttemptResult.steps`: `swap | explode | clear | fill(+fallData?) | move-end(+tick?) | detonate(+positions +scoreDelta) | complete`; free-invalid swaps record `[]`.
- `processCascades` gained `CascadeHooks` (3rd param, legacy function normalized) — `onMatch` (bonus summed per match, engine-added), `onAfterMatch` (gravity skip+fallData), `onStep`.
- `GameState(seed, runner, dayConfig?)` — board = `generate → applyBoardGenerated`; score pipeline runs `applyScoreCalculation` with **real rng callCount** (unlike the previously impossible `getOverlays`-time call).
- **Post-move fill:** `boardGapsCreated` → `fillGaps` + `processCascades`; resulting matches are **count-only** (`matchesFound`), not scored (the spec's "score after detonation" route is stateless-ordering-impossible; penalty is exact −100 — D-flag below).
- Detonation penalty: `scoreDelta` → `this.score` + `scoreBreakdown.mutationPenalty`, breakdown re-totaled; `gameOverReason` forced to `'bomb_detonated'` if a future mutation returns gameOver without reason.
- **Zero-mutation parity:** engine-verify re-run on the integrated engine = **102/102** (same fixture outputs as Phase 6).

### 1.4 useGame rewrite (§7.4 — executed, not the deferred variant)
- `useGame(dayConfig, onGameOver)` builds `runnerRef` + `game` together in `useLayoutEffect` (identical seeds → consistent overlays).
- `replaySteps()` drives the UI purely from engine steps: swap 200 → explode 300 → clear 0 → fill 150 (or gravity duration+delay) → move-end 300 (+ `anim-tick`) → detonate 350 (+ blast overlay + shake + red −100 popup) → complete.
- `overlayDefinitions` re-synced after **every** step via `game.runner.getOverlays(board)`; fog def enriched with `data.peekingPositions` from the peeking ref (the overlay def is data-only per §3.5).
- `peekingPositions: Set<"row,col">` + `peekTile()`: manual ref mirror + `PEEK_ADD/REMOVE` dispatches; cloud removed at **850ms** (`ANIM_FOG_REVEAL_MS − 150` conceal window); re-tapping a peeked tile never restarts the timer (Grid routes by peek-set membership, not by fogged flag).
- New snapshot fields: `overlayDefinitions`, `peekingKeys`, `fallMap`, `detonating`, `shaking`. New timings: `DETONATE 350`, `TICK 500`, `FOG_VISIBLE 850`; gravity = `100 + (rows−1)×50` per fall + `30ms×col` stagger.
- Reduced-motion: free-invalid applies instantly; otherwise a single consolidated `applyInstant` after all waits.

### 1.5 UI (§7.6/§7.8/§7.10/§7.11)
- **MutationOverlay** (new): absolute layer over the grid, `pointer-events: none`, z-index 6; per-cell `calc(col × (100%/size) + gap/2)` positioning (D: calc-based, no ResizeObserver). `FogOverlay` = `#4A4A5A` cloud + ☁️ (40% of tile), peek → opacity 0 (150ms ease-out in / ease-in out); `BombOverlay` = 350ms blast (white→red→orange flash → scale 1.3 → collapse).
- **Tile:** keeps `is-fogged` + 👁 corner marker (cloud lives in the overlay layer — D1 below); `fall` prop → `has-fall` class + `--fall-from-y/--fall-duration/--fall-delay`; bomb chip states (3 amber `#B87A00`, 2 red `#CC2200`, 1 `#FF2200` + glow) with tile-level `is-arming` (600ms) / `is-arming-deadly` (300ms) pulses; `anim-tick` ring via `::after`.
- **Grid:** fogged-tap → `onPeek` unless already peeking (then normal selection); forwards `fallMap`/`peekingKeys`.
- **App/GameScreen:** `game-zone is-shaking` (2–3px, 350ms, reduced-motion guarded), MutationOverlay in board-frame, negative score popup red, **GameInfo bomb strip now gated on `timebomb`** (was `fog` — latent bug fixed, D7).
- **global.css:** gravity-fall keyframes (ease-in fall → compress 0.80 @90% → overshoot 1.08 @95% → settle), fog-cloud transitions, bomb-blast, zone-shake, arm-pulse, tick-expand.

### 1.6 Tests
- **mutations-verify (new, 68 checks):** registry 8 + singleton + stubs; seed-offset uniqueness; runner([]) identity on all 8 hooks; zero-mutation determinism + row-0 snapshot; fog = 3 tiles + color-grid identical to base + determinism; timebomb = 1 bomb @5 + color intact + tick −1/defuse no-op + 5-tick detonation unit (blast 1–5, nulls guarded, −100) + engine detonation integration (penalty, post-fill 0 nulls, detonate→fill→complete step order, ≠ game over) + blocked-move tick; gravity fallData 25 tiles, no nulls, row/col consistency, determinism, fog-never-grows; all-3 interactions (fresh-board overlays, 10-move session, forced fogged+bomb dual listing); step contract (swap first, complete last, free-invalid `[]`).
- **ui-verify (64 → 78):** MutationOverlay rendering (clouds, peeking flag, calc positions, blast, idle null), Tile fall vars/arming/chip states, Grid fall pass-through. All prior Phase 6 checks still green.
- **routes-verify 200/200:** one Day-1 assertion updated for the TEMPORARY forced triple.

## 2. Deviations (D-series, Phase 7)

| # | Spec | Reality | Why |
|---|------|---------|-----|
| D1 | Fog cloud as `.tile-fog` background on the tile | Cloud = `.fog-cloud` inside MutationOverlay; tile keeps 👁 marker | §7.6's `pointer-events: none` on a tile-covering element still receives taps in some browsers (bubbling); a separate non-interactive layer is the reliable §7.11 pattern. Peek transitions also live on one element per tile. |
| D2 | Pixel formula `x = col × (tileSize + gap)` | `calc(col × (100%/size) + gap/2)` percentages | No ResizeObserver needed; same geometry (D2-UI). |
| D3 | Tick ripple "half-second" | `TIMINGS.TICK = 500` matches the ring animation | Kept spec-literal (500ms) — costs 0.5s per bomb move. |
| D4 | Bomb penalty via `onScoreCalculation` (−100) | `scoreDelta` on `applyMoveEnd` return | Spec's own statelessness flag: the score hook runs BEFORE moveEnd, so the penalty could never see the live bomb. Engine applies score + `mutationPenalty` + breakdown re-total; `result.scoreGained` stays match-only. |
| D5 | `useGame` 7.4 "deferred" variant if needed | Full step-replay rewrite executed | Steps exist anyway for the engine (blocked path); replaying them is strictly simpler than the Phase-6 clone pipeline and stays spec-faithful. |
| D6 | Fog `onBoardGenerated` "seed+100" inside the mutation | Mutation uses seed verbatim; runner adds offsets once | Single source of truth for offsets (§7.1); avoids double-offsetting. |
| D7 | GameInfo bomb strip | Gate changed `fog` → `timebomb` | Latent Phase 6 copy bug (strip would never render). |
| D8 | Timebomb spec: "score -100 via onScoreCalculation; spec self-corrected" | Documented as D4; detonation ≠ game over enforced (`res.gameOverReason ?? 'bomb_detonated'`) | Spec's own correction accepted. |
| D9 | Post-detonation fill matches scored? | Count-only (`matchesFound`), NOT scored | "score after detonation" is ordering-impossible statelessly; penalty is exact −100. |

## 3. ⚠️ TEMPORARY — remove before final submission

1. `src/server/services/gameService.ts` → `initializeDay1`: `activeMutations: ['fog', 'gravity', 'timebomb']` (§7.12 hardcode — restore `[]`; voting supplies the real list).
2. `src/server/__tests__/routes-verify.ts` → Day-1 check expects the triple (restore `=== '[]'`).
   After removal: rebuild, redeploy, **uninstall + install** (Day-1 init only fires onAppInstall), restart playtest; routes must return 200/200.

## 4. Pitfalls handled

- **Double seed offset** (fog spec text says `seed+100` while the runner also adds 100) → applied once, at the runner (D6).
- **Gravity vs `fillGaps` both consuming the session rng** — avoided: gravity is the sole fill when `skipBaseFill`; base fill untouched otherwise. Determinism test covers it.
- **Bomb tile row/col after gravity** — gravity rewrites `row/col` on every tile it touches; `getOverlays` reads `tile.row/tile.col` (mutations-verify asserts coordinate consistency).
- **Overlay def is data-only** — fog's `peekingPositions` is injected by useGame from the peeking ref, not stored in the Mutation.
- **React 19 lint:** no `useEffect` for runner construction (ref + layout-effect init), no `setState` in effects (gate at render), `refs` reads only inside events/timeouts.
- **esbuild harness** needs `--tsconfig=tools/tsconfig.base.json` for `@shared/*` (dropped it once → unresolved imports).

## 5. Browser checklist (user)

Playtest: `https://www.reddit.com/r/drift_v2_dev2/?playtest=drift-v2` (v0.0.3.2)

1. **Fog:** 3 cloud tiles visible; tap one → peeks ~1s (👁 visible, cloud fades), tap elsewhere during peek → selects; tap a clouded tile WITHOUT peeking → peeks (never selects).
2. **Gravity:** make a match → tiles fall from above with bounce + column stagger (30ms); no flashes of empty cells.
3. **TimeBomb:** 💣 somewhere on the board with chip counting 5→4; each move ticks (+ ripple at 50); at 2 tile pulses (600ms), at 1 fast pulse + glow; at 0 → blast (flash→expand→collapse), screen shake, red −100 popup, gaps refilled, game continues.
4. **Combined:** fogged bomb = cloud with nothing visible; peek reveals 💣+countdown (designed emergent case).
5. **Reduced motion** (OS setting): animations collapse, game fully playable.
6. **GameInfo:** mutation pills show all three; bomb strip counts down; header pills ≤3.

## 6. Suite commands

```bash
npm run test:types && npm run lint
node_modules/.bin/esbuild src/client/engine/__tests__/engine-verify.ts --bundle --platform=node --format=cjs --tsconfig=tools/tsconfig.base.json --outfile=/tmp/engine-verify.cjs && node /tmp/engine-verify.cjs
node_modules/.bin/esbuild src/client/engine/__tests__/mutations-verify.ts --bundle --platform=node --format=cjs --tsconfig=tools/tsconfig.base.json --outfile=/tmp/mutations-verify.cjs && node /tmp/mutations-verify.cjs
node_modules/.bin/esbuild src/client/__tests__/ui-verify.tsx --bundle --platform=node --format=cjs --jsx=automatic --tsconfig=tools/tsconfig.base.json --outfile=/tmp/ui-verify.cjs && node /tmp/ui-verify.cjs
node_modules/.bin/esbuild src/server/__tests__/routes-verify.ts --bundle --platform=node --format=cjs --tsconfig=tools/tsconfig.base.json --alias:@devvit/web/server=./src/server/__tests__/mock-devvit.ts --outfile=/tmp/routes-verify.cjs && node /tmp/routes-verify.cjs
```

## 7. Next

**Phase 8** — awaiting GO.
