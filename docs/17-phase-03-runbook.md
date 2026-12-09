# Phase 3 Runbook — Core Game Engine (Pure Logic, No UI)

**Status:** ✅ COMPLETE (2026-12-08) · **Spec:** user-supplied Phase 3 deep dive (§3.1–3.11)
**Result:** 102/102 verification checks pass · `tsc --build` 0 errors · eslint clean · `vite build` complete · zero forbidden tokens in `engine/`.

---

## 1. Deliverables

```
src/client/engine/
├── SeededRandom.ts        90 lines   §3.1  Mulberry32 PRNG (next/nextInt/shuffle/pick/pickN, callCount)
├── BoardGenerator.ts     114 lines   §3.2  seed → match-free board, seed+1 retry, createTile()
├── GameEngine.ts         733 lines   §3.3–3.10  findMatches · swap · clearMatches · fillGaps ·
│                                                  processCascades · calculateScore · hasValidMoves ·
│                                                  updateTileAt · GameState (14-step makeMove, getResult)
└── __tests__/engine-verify.ts 775 lines   §3.11 console verification suite (NOT in the app bundle)
```

Also: `src/shared/types.ts` §2.4 `Board.tiles` → `(TileState | null)[][]` (mandated by §3.5).

Total new code: **1,712 lines** across 4 files + 1 type amendment.

## 2. Verification (§3.11 + exit checklist)

Runner (node 20 has no `--experimental-strip-types`, so the template's `test:unit` script is unusable — bundled instead):

```bash
npx esbuild src/client/engine/__tests__/engine-verify.ts --bundle --platform=node \
  --format=cjs --tsconfig=tools/tsconfig.base.json --outfile=/tmp/engine-verify.cjs \
  && node /tmp/engine-verify.cjs
# → RESULT: 102 passed, 0 failed — ALL CHECKS PASSED
```

| Exit-checklist item | Verify section |
|---|---|
| Same seed → same float / same board ×10 / same game replay | 1, 2, 12 |
| nextInt bounds; shuffle permutes + never mutates; pick/pickN | 1 |
| 1000 seeds → zero pre-existing matches + always a valid move | 2 |
| findMatches: 1×row-3, L→2, cross→2, null breaks run | 3 |
| swap: out_of_bounds / not_adjacent / empty_tile / frozen / no_match / valid + input untouched | 4 |
| clearMatches: deduped union (5 nulls on cross), input untouched | 5 |
| fillGaps: fills all, row/col fields, survivor ids bottom-packed, deterministic | 6 |
| processCascades: depth 0 on clean board; forced cascade = 1 round, isCombo, runner called | 7 |
| calculateScore: 100 / 150 combo / 330 assembled / 250 / 500 / 375 + breakdown invariant | 8 |
| GameState ctor: board valid, MAX_MOVES, dayConfig honored | 9 |
| makeMove: valid (score, decrement, history), no_match free, frozen costs a move, game-over guard | 10 |
| Full game → game over → getResult (placeholders 0, score === breakdown.total) | 11 |
| **hasValidMoves → false** on cyclic-Latin dead board (provably unsolvable) | 11 |
| Determinism stress: 3 seeds × full playthrough byte-for-byte | 12 |
| No `Math.random()` / `Date.now()` / `console.` / `any` in engine | grep (code tokens: 0) |
| `tsc --build` zero errors; eslint clean; `vite build` complete | pipeline |

Two test-fixture bugs were found and fixed during verification (engine was correct both times): an accidental B,B,B vertical in the L-fixture, and feeding `processCascades` a pre-initial-round board (it expects the board *after* §3.9 Steps 5–6).

## 3. Decisions & deviations (spec was internally inconsistent in places)

1. **`Board.tiles` nullability** — amended in `types.ts` exactly as §3.5 demands.
2. **`swap()` stays pure** — §3.4 Step 4 (hooks inside swap) conflicts with its own signature; `onBeforeSwap` lives in `GameState.makeMove` Step 2 (as §3.9 says). `swap()` *also* rejects `frozen` tiles directly (defense-in-depth, reason `'frozen'`).
3. **`processCascades` marks ALL its rounds `isCombo: true`** — §3.7's loop (`depth>0` starting at 0) contradicts its own interface comment (`allMatches[0] = initial matches`) *and* Test 6 (cascade 3-match must score 150). Resolution: makeMove assembles `[initialRound, ...cascade.allMatches]` → combos land at index ≥ 1, matching the spec's "all_matches[1]+ are combos" sentence exactly.
4. **`processCascades(board, rng, runAfterMatch?)`** — optional 3rd arg keeps the documented 2-arg signature; omitted ⇒ fully pure (tests), GameState passes its onAfterMatch runner.
5. **`onMatch` runs only on the initial round** (§3.7 loop literal) — Contagion will NOT spread on cascade matches. ⚠️ **Flagged for Phase 7 review** — if undesired, add `onMatch` to the cascade loop.
6. **`movesBonus` applied per move** with `movesRemaining − 1` (§3.8 + §3.9 Step 8 literal) and accumulated into the running breakdown. ⚠️ **Flagged for review:** a full 15-move game therefore banks a constant `20×(14+…+0) = 2100` bonus; Phase 2's field doc reads "movesRemaining × MOVES_BONUS" (end-of-game sense). One-line change in `makeMove` if end-only bonus is wanted.
7. **`generate()` retry = seed+1, ≤10 attempts, silent** — §3.2 says "log a warning", but non-negotiable #3 (zero side effects / no console) wins.
8. **Cascade hard cap 20 rounds** — silent break (no error log, same rule).
9. **Tile id = `tile-{row}-{col}-{rng.callCount}`** — the documented `{day}` isn't available inside pure functions; callCount is deterministic and session-unique (survivors keep ids across falls → React keys follow tiles).
10. **`fillGaps` reads `COLORS_COUNT` from constants** — §3.6's signature has no colorCount param (generator takes it as a param for testability).
11. **`MoveAttemptResult.reason` + `MoveRecord.reason` added** — the spec's interface snippets omit them, but its step text requires returning/recording reasons (`"frozen"` etc.).
12. **`updateTileAt()` golden-rule helper** implemented and exported (mutations will need it).
13. **`longestCombo`** = max count of `isCombo` rounds in any single move (initial round excluded).
14. **Invalid swaps change nothing** — if `onBeforeSwap` returned a modified board but the swap then fails (`no_match`), the modification is discarded (free moves stay side-effect-free).
15. **RNG continuity** — one `SeededRandom` per session flows generate → fills → cascades (§3.6), so seed + move sequence fully determines the game (proven by stress test).
16. **Dead-board fixture** = cyclic Latin square — every row/column has 5 distinct colors, so any adjacent swap can create at most a pair: `hasValidMoves` provably false.

## 4. How this phases forward

- **Phase 4** (server) consumes `@shared/*` unchanged; `src/shared/api.ts` supersession still pending per plan.
- **Phase 5/6** (client) imports `GameState` + `MoveAttemptResult` directly — the UI receives everything it needs to animate (board, matches, cascadeDepth, breakdown).
- **Phase 7** (mutations) implements the `Mutation` hook contract already exercised here by the test `blocker` mutation (onBeforeSwap) — all 8 hooks have a live call path in `makeMove`.
- Engine has **zero React/Hono/Redis imports** — safe to import from either side.

## 5. Open items carried from earlier phases

- Devpost field 2 (test-post URL): awaiting user's fresh **public** sub name → deploy fixed post title → install → capture permalink.
- Assets: 10 SVG+PNG pairs in `drift/assets/` (regenerate via `node assets/generate.mjs`).
