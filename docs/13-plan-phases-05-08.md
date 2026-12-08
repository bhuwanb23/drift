# 13 — Master Plan: Phases 5–8 (Playable + Identity Core)

> **Status: OVERVIEW v1 — subject to change.** Sub-phase detail for Phases 5–8. Overview + critical path: [11-master-plan-overview.md](11-master-plan-overview.md).

---

## PHASE 5: Client Shell (React App + Devvit Bridge)
> *Get React running inside Devvit with proper communication.*

| Sub-phase | What exactly | Deliverable |
|-----------|--------------|-------------|
| **5.1** | Build `splash.tsx` — inline preview in the Reddit feed: day number, active mutation emojis, streak (if logged in), "Tap to Play". On tap → `requestExpandedMode()` from `@devvit/web/client` | `client/splash.tsx` |
| **5.2** | Build `game.tsx` — expanded view entry point. Mounts main `<App />`, sets up React root | `client/game.tsx` |
| **5.3** | Build `useDevvit.ts` hook — wraps API communication: `fetchInit()`, `submitScore(score)`, `castVote(mutationId)`, `fetchLeaderboard()`, `fetchDNA()`. Fetch to `/api/*`; handles loading/error states | `client/hooks/useDevvit.ts` |
| **5.4** | Build `api.ts` utility — base fetch wrapper: (a) proper headers, (b) JSON parsing, (c) error handling + retries, (d) typed responses via generics | `client/utils/api.ts` |
| **5.5** | Build `<App />` component — the state machine. States: `LOADING → TUTORIAL (first time) → PLAYING → RESULTS → VOTED`. Renders the appropriate screen; `fetchInit()` on mount sets initial state | `client/components/App.tsx` |
| **5.6** | Build login gate — if not logged in (from `/api/init`), show "Log in to play" + call `showLoginPrompt()` from `@devvit/web/client` | Inside `<App />` |
| **5.7** | Style the shell — dark theme (Reddit dark mode compatible), CSS variables for colors, viewport fills Devvit webview frame, safe-area insets | `client/styles/global.css` |

### Phase 5 exit criteria
- [ ] Splash shows inline in feed with correct day info
- [ ] Tapping "Play" expands to full game view
- [ ] API calls to server work (init returns data)
- [ ] App correctly handles: logged in, not logged in, already played today
- [ ] State machine transitions work: LOADING → PLAYING → RESULTS

---

## PHASE 6: Game UI (Grid, Tiles, Interactions)
> *Make the game visible and playable.*

| Sub-phase | What exactly | Deliverable |
|-----------|--------------|-------------|
| **6.1** | Build `<Tile />` — single tile. Props: `color, row, col, selected, matched, fogged, frozen, bomb, ghost`. Colored rounded square with visual state; handles tap | `client/components/Tile.tsx` |
| **6.2** | Define tile color palette — 5 distinct, colorblind-friendly colors; base / light (selected) / dark (shadow) variants; consider shapes/patterns in addition to colors for accessibility | `client/utils/colors.ts` |
| **6.3** | Build `<Grid />` — renders 5×5 `<Tile />`s. Selection logic: first tap selects, second tap on adjacent → swap, second tap non-adjacent → deselect first + select new | `client/components/Grid.tsx` |
| **6.4** | Build `useGame.ts` — connects `GameEngine` to React state. Initializes `GameState` with day config (seed, mutations, moves). Exposes `board`, `score`, `movesRemaining`, `isGameOver`, `makeMove(pos1, pos2)` | `client/hooks/useGame.ts` |
| **6.5** | Wire Grid → useGame — on swap: `makeMove()`, update board state, animate changes, update score display | Grid ↔ Engine connected |
| **6.6** | Build `<Header />` — day badge ("Day 7"), active mutation pills (emoji + name), streak counter (🔥 5) | `client/components/Header.tsx` |
| **6.7** | Build `<GameInfo />` — below grid: moves remaining + current score, real-time | `client/components/GameInfo.tsx` |
| **6.8** | Build game-over trigger — when `isGameOver` true: brief final board, then Results. Submit score via `useDevvit.submitScore()` | Inside `useGame.ts` + `<App />` |
| **6.9** | Handle "already played" state — if init says played: skip game, show previous result + leaderboard position + vote UI (if not voted) or DNA strand (if voted) | Inside `<App />` |
| **6.10** | Responsive layout — grid fits Devvit webview all sizes (mobile + desktop), centered, touch-friendly (**min 44px tap targets**), CSS Grid/Flexbox | CSS + layout |

### Phase 6 exit criteria
- [ ] 5×5 grid renders with correct colors from seeded board
- [ ] Tapping two adjacent tiles swaps them
- [ ] Matches are detected and cleared
- [ ] New tiles fill gaps
- [ ] Cascades resolve visually
- [ ] Score updates in real-time
- [ ] Game ends at 0 moves or no valid moves
- [ ] Score submits to server on game over
- [ ] Same seed produces same starting board every time

---

## PHASE 7: Mutation System (Engine + First 3 Mutations)
> *This is THE feature. The thing that makes DRIFT different from every other puzzle game.*

| Sub-phase | What exactly | Deliverable |
|-----------|--------------|-------------|
| **7.1** | Build `MutationRunner` — takes mutation IDs → loads objects from registry → hook methods (`applyBoardGenerated`, `applyBeforeSwap`, `applyAfterSwap`, `applyOnMatch`, `applyAfterMatch`, `applyMoveEnd`, `applyScoreCalculation`, `getOverlays`). Each iterates active mutations in order | `client/engine/MutationRunner.ts` |
| **7.2** | Build mutation registry — `MUTATION_REGISTRY: Record<MutationId, Mutation>`; imports all mutation files; export `getMutation(id)` helper | `client/mutations/index.ts` |
| **7.3** | Integrate `MutationRunner` into `GameEngine` — call corresponding hook at each game-loop step (Phase 3.9). Engine must work identically with zero mutations (backward compatible) | `engine/GameEngine.ts` modified |
| **7.4** | Integrate `MutationRunner` into `useGame.ts` — init with active mutation IDs from day config; pass to GameState; collect overlay data for rendering | `hooks/useGame.ts` modified |
| **7.5** | Build Mutation #1 **🌫️ Fog of War** — `onBoardGenerated`: mark 3 random tiles `fogged=true`. UI: gray cloud icon; tap to peek (color for 1 sec, then re-fog). Peeking does NOT count as a swap selection | `client/mutations/fog.ts` |
| **7.6** | Build Fog UI — `<Tile />` fog overlay when `fogged`; tap-to-peek 1-second timeout; CSS reveal/conceal animation | `Tile.tsx` modified |
| **7.7** | Build Mutation #2 **⬇️ Gravity** — `onAfterMatch`: instead of simple gap-fill, tiles visually "fall" with gravity physics; new tiles drop from top with column-staggered delay. Functionally same as base fill + enhanced weight; tiles ALWAYS settle downward even after horizontal matches | `client/mutations/gravity.ts` |
| **7.8** | Build Gravity UI — ease-in fall, slight bounce on landing, column-staggered timing | CSS animations |
| **7.9** | Build Mutation #3 **💣 Time Bomb** — `onBoardGenerated`: 1 random tile `bomb=5`. `onMoveEnd`: decrement. Bomb reaches 0 → explode → **lose 100 points**, bomb tile + adjacent tiles destroyed (cleared without scoring). UI: countdown overlay, pulses red when low | `client/mutations/timebomb.ts` |
| **7.10** | Build Time Bomb UI — countdown number overlay, pulsing red ≤2, explosion particle effect, subtle screen shake | `Tile.tsx` + CSS |
| **7.11** | Build `<MutationOverlay />` — transparent layer over Grid for mutation effects (fog clouds, bomb countdowns…). Data from `MutationRunner.getOverlays()` | `client/components/MutationOverlay.tsx` |
| **7.12** | Test mutation interactions — Fog + Time Bomb both active: a fogged tile CAN be a bomb (countdown hidden until peeked). Emergent gameplay — mutations can interact | Manual testing |

### Phase 7 exit criteria
- [ ] Game with zero mutations plays identically to Phase 6
- [ ] Fog: 3 tiles hidden, peek works with 1-sec reveal
- [ ] Gravity: tiles fall with animation after matches
- [ ] Time Bomb: countdown appears, ticks down, explodes if not matched
- [ ] Multiple mutations active simultaneously work without conflicts
- [ ] Fog + Time Bomb interaction: fogged bomb is hidden (emergent!)

---

## PHASE 8: Scoring, Leaderboard & Player Systems
> *Give players a reason to care.*

| Sub-phase | What exactly | Deliverable |
|-----------|--------------|-------------|
| **8.1** | Build `<Results />` — after game over: final score (animated count-up), rank (#42 of 1,203), percentile (top 3%!), moves used, matches made, best combo chain | `client/components/Results.tsx` |
| **8.2** | Build rank calculation — server returns rank + total; client calculates percentile; congratulatory message by percentile tier | Inside Results.tsx |
| **8.3** | Build `<Leaderboard />` — top 10 today + current player highlighted. Rows: rank, username (truncated), score. Not in top 10 → "…" gap then their row | `client/components/Leaderboard.tsx` |
| **8.4** | Build streak logic (server) — in submit-score: `streakService.updateStreak()`. `lastPlayedDay === currentDay - 1` → `streak += 1`; `=== currentDay` → no change; else → `streak = 1` | `server/services/streakService.ts` |
| **8.5** | Build streak display (client) — `<Streak />` in Results: number + 🔥. Milestones (5, 10, 25, 50, 100) → special badge/animation | `client/components/Streak.tsx` |
| **8.6** | Build "share result" — Wordle-style text card: `🧬 DRIFT Day 7 — 580pts (🏅 #42) 🔥6 | Mutations: 🌫️⬇️💣 | [emoji final board]`. Copy to clipboard on tap | Inside Results.tsx |

### Phase 8 exit criteria
- [ ] Results screen shows all stats correctly
- [ ] Leaderboard displays top 10 + player position
- [ ] Streak correctly increments on consecutive days
- [ ] Streak correctly resets on missed days
- [ ] Share text generates and copies to clipboard
