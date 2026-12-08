# 12 — Master Plan: Phases 1–4 (Foundation)

> **Status: OVERVIEW v1 — subject to change.** Sub-phase detail for Phases 1–4. Overview + critical path: [11-master-plan-overview.md](11-master-plan-overview.md).

---

## PHASE 1: Project Scaffolding & Environment Setup
> *Get the skeleton standing. Nothing runs until this is done.*

| Sub-phase | What exactly | Deliverable |
|-----------|--------------|-------------|
| **1.1** | Install Devvit CLI globally, authenticate with Reddit account, verify CLI version | Working `devvit` CLI |
| **1.2** | Create new Devvit project using the React web template (`npm create devvit@latest --template=react`) | Base project folder |
| **1.3** | Restructure folder layout to our architecture (create `client/`, `server/`, `shared/`, `mutations/`, `engine/`, `components/`, `hooks/`, `utils/`, `services/`, `routes/` directories) | Clean folder tree |
| **1.4** | Configure `devvit.json` — app name, version, description, post entrypoints (splash.html inline + game.html expanded), server entry, permissions (reddit + redis), menu items, triggers, scheduler task | Valid `devvit.json` |
| **1.5** | Configure `package.json` — add all dependencies (react, react-dom, tailwindcss, hono, typescript) and devDependencies (@devvit/web, @devvit/start, vite, etc.) | Installable `package.json` |
| **1.6** | Configure `tsconfig.json` — strict mode, path aliases (@shared, @client, @server), JSX settings for React | TypeScript compiles |
| **1.7** | Configure `vite.config.ts` — multi-entry (splash.html + game.html), @devvit/start plugin, build output to `dist/client` | Vite builds both entries |
| **1.8** | Configure Tailwind — `tailwind.config.js` + `global.css` with base/components/utilities directives + custom color tokens for tile colors | Tailwind works |
| **1.9** | Create `splash.html` and `game.html` entry HTML files with root div mounts | HTML shells exist |
| **1.10** | Run `npm install`, then `npm run dev` — verify the app loads a blank page inside Reddit's dev preview | ✅ **Milestone: Empty app runs on Devvit** |

### Phase 1 exit criteria
- [ ] `devvit dev` starts without errors
- [ ] Empty splash shows inline in Reddit post preview
- [ ] Expanded view opens when tapped
- [ ] Server boots and responds to a test route
- [ ] Redis connection works (write + read a test key)

---

## PHASE 2: Shared Types & Constants (The Contract)
> *Define every data shape before writing any logic. Client and server will never disagree.*

| Sub-phase | What exactly | Deliverable |
|-----------|--------------|-------------|
| **2.1** | Define `TileColor` enum — the 5 tile colors (RED, BLUE, GREEN, YELLOW, PURPLE) | `shared/types.ts` |
| **2.2** | Define `Position` type — `{ row: number, col: number }` | `shared/types.ts` |
| **2.3** | Define `TileState` interface — `{ color, row, col, fogged, frozen, bomb, ghost, matched, selected }` | `shared/types.ts` |
| **2.4** | Define `Board` interface — `{ tiles: TileState[][], size: number }` | `shared/types.ts` |
| **2.5** | Define `MatchResult` interface — `{ positions: Position[], color: TileColor, length: number, isCombo: boolean }` | `shared/types.ts` |
| **2.6** | Define `MutationId` union type — `"fog" \| "gravity" \| "contagion" \| "timebomb" \| …` | `shared/types.ts` |
| **2.7** | Define `MutationMeta` interface — `{ id, emoji, name, description, difficulty }` | `shared/mutation-meta.ts` |
| **2.8** | Define `Mutation` interface — the hook contract (`onBoardGenerated`, `onBeforeSwap`, `onAfterSwap`, `onMatch`, `onAfterMatch`, `onMoveEnd`, `onScoreCalculation`, `renderOverlay`) | `shared/types.ts` |
| **2.9** | Define `DayConfig` interface — `{ dayNumber, seed, gridSize, maxMoves, activeMutations[], isExtinction, voteOptions[] }` | `shared/types.ts` |
| **2.10** | Define `PlayerState` interface — `{ username, streak, lastPlayedDay, totalGames, bestScore, bestRank }` | `shared/types.ts` |
| **2.11** | Define `GameResult` interface — `{ score, movesUsed, matchesMade, rank, totalPlayers, percentile }` | `shared/types.ts` |
| **2.12** | Define `VoteOption` interface — `{ mutationId, emoji, name, description, voteCount, percentage }` | `shared/types.ts` |
| **2.13** | Define `DNANode` interface — `{ day, mutationId, action: "added" \| "removed", emoji }` | `shared/types.ts` |
| **2.14** | Define API request/response types — `InitResponse`, `SubmitScoreRequest/Response`, `VoteRequest/Response`, `LeaderboardResponse`, `DNAResponse` | `shared/types.ts` |
| **2.15** | Define `constants.ts` — `GRID_SIZE=5`, `MAX_MOVES=15`, `COLORS_COUNT=5`, `MAX_ACTIVE_MUTATIONS=7`, `EXTINCTION_INTERVAL=7`, `VOTE_OPTIONS_COUNT=3`, `POINTS_BASE=100`, `POINTS_EXTENDED_4=250`, `POINTS_EXTENDED_5=500`, `COMBO_MULTIPLIER=1.5`, `MOVES_BONUS=20` | `shared/constants.ts` |
| **2.16** | Define Redis key helpers — functions like `dayKey(n)`, `scoresKey(n)`, `playedKey(n)`, `votesKey(n)`, `votedKey(n)`, `playerKey(username)` that return consistent key strings | `server/utils/redis-keys.ts` |

### Phase 2 exit criteria
- [ ] All types compile with zero errors
- [ ] Both client and server can import from `@shared/*`
- [ ] No `any` types — everything is strictly typed

---

## PHASE 3: Core Game Engine (Pure Logic, No UI)
> *The brain of the game. Runs entirely in the client. Zero dependencies on React, Redis, or Devvit.*

| Sub-phase | What exactly | Deliverable |
|-----------|--------------|-------------|
| **3.1** | Build `SeededRandom` class — Mulberry32 PRNG. Methods: `next()` (0–1 float), `nextInt(min, max)`, `shuffle(array)`, `pick(array)`, `pickN(array, n)` | `engine/SeededRandom.ts` |
| **3.2** | Build `BoardGenerator` — static method `generate(seed, gridSize, colorCount)`. Creates a `Board` with random tiles. MUST ensure no pre-existing matches (re-roll tiles that would cause instant matches) | `engine/BoardGenerator.ts` |
| **3.3** | Build match detection — `findMatches(board): MatchResult[]`. Scans all rows and columns for 3+ consecutive same-color tiles. Must handle overlapping matches (L-shapes, T-shapes, crosses) | `engine/GameEngine.ts` |
| **3.4** | Build swap logic — `swap(board, pos1, pos2): SwapResult`. Validates orthogonally adjacency. Performs swap. Checks if swap produces ≥1 match. If not, swaps back and returns `{ valid: false }` | `engine/GameEngine.ts` |
| **3.5** | Build clear logic — `clearMatches(board, matches): Board`. Removes matched tiles (sets to `null`/empty state) | `engine/GameEngine.ts` |
| **3.6** | Build fill logic — `fillGaps(board, rng): Board`. Tiles above gaps fall down; top slots filled with new random tiles from `rng`. This is NOT the "Gravity" mutation — base behavior after clearing | `engine/GameEngine.ts` |
| **3.7** | Build cascade detection — `processCascades(board, rng): CascadeResult`. After fill, check new matches → clear → fill → repeat until none. Track cascade depth for combo scoring | `engine/GameEngine.ts` |
| **3.8** | Build score calculator — `calculateScore(matches, cascadeDepth, moveNumber): number`. Base points + extended match bonuses + combo multipliers + move-remaining bonus | `engine/GameEngine.ts` |
| **3.9** | Build game state manager — `GameState` class: `board`, `score`, `movesRemaining`, `moveHistory[]`, `isGameOver`. `makeMove(pos1, pos2)` orchestrates swap→match→clear→fill→cascade→score. `getResult()` → `GameResult` | `engine/GameEngine.ts` |
| **3.10** | Build game-over detection — ends when (a) `movesRemaining === 0`, OR (b) no valid moves exist. For (b): `hasValidMoves(board): boolean` checks all possible swaps | `engine/GameEngine.ts` |
| **3.11** | Verification — console test: generate board with seed 12345, make a few moves manually, verify determinism (same seed + same moves = same result every time) | Console test passes |

### Phase 3 exit criteria
- [ ] `BoardGenerator.generate(12345, 5, 5)` always produces the exact same board
- [ ] Match detection finds all horizontal and vertical matches ≥ 3
- [ ] Invalid swaps (non-adjacent, no-match) are rejected
- [ ] Cascades resolve completely
- [ ] Score calculation matches the formula
- [ ] Game over triggers correctly on both conditions

---

## PHASE 4: Server Layer (Hono + Redis + API Routes)
> *The backbone. Everything persistent runs here.*

| Sub-phase | What exactly | Deliverable |
|-----------|--------------|-------------|
| **4.1** | Create Hono app scaffold — `index.ts` with `serve()` from `@devvit/web/server`. Mount all route groups | `server/index.ts` |
| **4.2** | Build `gameService.ts` — `getCurrentDay(redis)`, `getDayConfig(redis, day)`, `setDayConfig(redis, day, config)`, `initializeDay1(redis)` (first day config: no mutations + seed) | `server/services/gameService.ts` |
| **4.3** | Build `POST /api/init` — get current user (Devvit context), read day config, player state, played/voted flags, DNA. Return `InitResponse` | `server/routes/api.ts` |
| **4.4** | Build `scoreService.ts` — `submitScore(redis, day, username, score)` (sorted set + marks played), `getLeaderboard(redis, day, limit)`, `getPlayerRank(...)`, `getTotalPlayers(...)` | `server/services/scoreService.ts` |
| **4.5** | Build `POST /api/submit-score` — validate player hasn't played today (SET check), call scoreService, update player profile (streak, totalGames, bestScore). Return rank + percentile | `server/routes/api.ts` |
| **4.6** | Build `voteService.ts` — `castVote(redis, day, username, mutationId)`, `getVoteTallies(...)`, `hasVoted(...)`, `getWinningMutation(...)` | `server/services/voteService.ts` |
| **4.7** | Build `POST /api/vote` — validate not voted today, mutationId ∈ today's options, call voteService. Return current tallies | `server/routes/api.ts` |
| **4.8** | Build `GET /api/leaderboard` — top 10 + current player's rank + total players | `server/routes/api.ts` |
| **4.9** | Build `streakService.ts` — `updateStreak(redis, username, currentDay)`: if `lastPlayedDay === currentDay - 1` → increment; else reset to 1. Update `lastPlayedDay`; return new streak | `server/services/streakService.ts` |
| **4.10** | Build `GET /api/dna` — read `drift:dna`, return full DNA strand array | `server/routes/api.ts` |
| **4.11** | Build `POST /internal/triggers/on-app-install` — on install: initialize Day 1 config (no mutations, base seed, base settings), write Redis, optionally create first post | `server/routes/triggers.ts` |
| **4.12** | Build `POST /internal/menu/create-post` — mod menu: read day config, create custom post via `reddit.submitCustomPost()` with today's day number in metadata | `server/routes/menu.ts` |
| **4.13** | Error handling — try/catch all routes, consistent format `{ error: string, code: number }`. Handle: not logged in, already played, already voted, invalid mutation, day not initialized | All routes |

### Phase 4 exit criteria
- [ ] `/api/init` returns correct day config + player state
- [ ] `/api/submit-score` correctly prevents double-play
- [ ] `/api/vote` correctly prevents double-vote
- [ ] `/api/leaderboard` returns sorted results
- [ ] Mod menu creates a valid custom post
- [ ] On-install trigger initializes Day 1
