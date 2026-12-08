# 09 — Architecture (Blueprint v1)

> **Status: OVERVIEW — subject to change.** Full system design from the blueprint: file layout, Redis schema, API surface, mutation engine, scheduler, config, and UI hierarchy. Code snippets here are **design sketches**, not final code — coding has not started.

---

## 1. File structure

```
drift/
├── devvit.json                    # App config, permissions, scheduler, triggers, menu
├── package.json                   # Dependencies
├── tsconfig.json
├── vite.config.ts                 # Vite + @devvit/start plugin
│
├── src/
│   ├── client/                    # React webview (what users see)
│   │   ├── splash.html            # Entry: inline preview in feed
│   │   ├── splash.tsx             # Splash component (day #, DNA, streak, tap to play)
│   │   ├── game.html              # Entry: expanded game view
│   │   ├── game.tsx               # Main game entry point
│   │   ├── styles/
│   │   │   └── global.css         # Tailwind + custom animations
│   │   ├── components/
│   │   │   ├── Grid.tsx           # 5×5 grid renderer
│   │   │   ├── Tile.tsx           # Individual tile (color, state, animations)
│   │   │   ├── MutationVote.tsx   # Post-game voting UI
│   │   │   ├── Scoreboard.tsx     # Score display + rank
│   │   │   ├── DNAStrand.tsx      # Visual evolution timeline
│   │   │   ├── Streak.tsx         # Streak counter + fire emoji
│   │   │   ├── Results.tsx        # End-of-game results screen
│   │   │   └── Tutorial.tsx       # First-time player onboarding
│   │   ├── engine/
│   │   │   ├── GameEngine.ts      # Core match-3 logic (swap, match, clear, score)
│   │   │   ├── BoardGenerator.ts  # Seeded board generation (deterministic)
│   │   │   ├── MutationRunner.ts  # Applies active mutations to game behavior
│   │   │   └── SeededRandom.ts    # Mulberry32 PRNG
│   │   ├── mutations/
│   │   │   ├── index.ts           # Mutation registry (all mutations exported)
│   │   │   ├── types.ts           # Mutation interface definition
│   │   │   ├── fog.ts             # 🌫️ Fog of War
│   │   │   ├── gravity.ts         # ⬇️ Gravity
│   │   │   ├── contagion.ts       # 🦠 Contagion
│   │   │   ├── timebomb.ts        # 💣 Time Bomb
│   │   │   ├── mirror.ts          # 🪞 Mirror
│   │   │   ├── vortex.ts          # 🌀 Vortex
│   │   │   ├── frozen.ts          # 🔒 Frozen
│   │   │   └── ghost.ts           # 👻 Ghost Tile
│   │   ├── hooks/
│   │   │   ├── useGame.ts         # Game state management hook
│   │   │   ├── useDevvit.ts       # Communication with Devvit server
│   │   │   └── useMutations.ts    # Active mutation management
│   │   └── utils/
│   │       ├── api.ts             # Fetch wrapper for /api/* calls
│   │       ├── colors.ts          # Tile color definitions
│   │       └── constants.ts       # Grid size, max moves, etc.
│   │
│   ├── server/                    # Hono server (runs on Devvit)
│   │   ├── index.ts               # Server entry point (Hono app + serve())
│   │   ├── routes/
│   │   │   ├── api.ts             # Public API routes (init, submit-score, vote, leaderboard)
│   │   │   ├── menu.ts            # Mod menu: "Create today's DRIFT post"
│   │   │   ├── triggers.ts        # onAppInstall handler
│   │   │   └── scheduler.ts       # Daily cron: tally votes, apply mutation, create post
│   │   ├── services/
│   │   │   ├── gameService.ts     # Game state CRUD (day config, mutations, seeds)
│   │   │   ├── voteService.ts     # Mutation vote tallying
│   │   │   ├── scoreService.ts    # Leaderboard management
│   │   │   └── streakService.ts   # Player streak tracking
│   │   └── utils/
│   │       ├── redis-keys.ts      # Centralized Redis key naming
│   │       └── day.ts             # Day number calculator (days since epoch)
│   │
│   └── shared/                    # Shared types between client & server
│       ├── types.ts               # GameState, Mutation, VoteOption, PlayerScore, etc.
│       └── mutation-meta.ts       # Mutation metadata (names, descriptions, emojis)
│
└── demo/                          # Local dev without Reddit (optional)
    └── mock-devvit.ts             # Mock @devvit/web/client for local testing
```

---

## 2. Data model (Redis schema)

| Key | Type | Purpose |
|-----|------|---------|
| `drift:day` | STRING | Current day number (incrementing integer) |
| `drift:day:{N}:config` | HASH | Day N configuration: `.seed` (board RNG seed), `.maxMoves`, `.mutations` (JSON array of active mutation IDs), `.gridSize` ("5", can grow later), `.isExtinction` ("true"/"false") |
| `drift:day:{N}:scores` | ZSET | Leaderboard for Day N — member: username, score: points (desc) |
| `drift:day:{N}:played` | SET | Usernames who played today (prevent replay) |
| `drift:day:{N}:votes` | HASH | Mutation vote tallies — field: mutationId, value: count |
| `drift:day:{N}:voted` | SET | Usernames who voted (prevent double-vote) |
| `drift:day:{N}:vote_opts` | STRING | JSON array of 3 mutation candidates |
| `drift:mutations:active` | LIST | Currently active mutation IDs (ordered) |
| `drift:mutations:history` | LIST | Full evolution log `[{day, action, mutId}]` |
| `drift:player:{username}` | HASH | Player profile: `.streak`, `.lastPlayedDay`, `.totalGames`, `.bestScore`, `.bestRank` |
| `drift:dna` | STRING | JSON full DNA strand `[{day, mutation, action}]` (compact visual data) |

---

## 3. API routes

### Public API (called by React client)

```
POST /api/init
  → { day, seed, gridSize, maxMoves, activeMutations[],
      playerStreak, hasPlayedToday, hasVotedToday, dna[] }
  → Purpose: everything the client needs to render

POST /api/submit-score
  → Body: { score: number }
  → Returns: { rank, totalPlayers, percentile }
  → Guards: reject if already in drift:day:{N}:played set

POST /api/vote
  → Body: { mutationId: string }
  → Returns: { success, currentTallies }
  → Guards: reject if already in drift:day:{N}:voted set

GET  /api/leaderboard
  → { top10: [{username, score}], playerRank, totalPlayers }

GET  /api/dna
  → { strand: [{day, mutationId, action, emoji}] }
```

### Internal (Devvit system routes)

```
POST /internal/menu/create-post         (mod menu item)
POST /internal/triggers/on-app-install  (setup initial state)
POST /internal/scheduler/daily-advance  (cron: midnight UTC)
```

---

## 4. The mutation system (the clever part)

Each mutation implements a simple interface:

```typescript
// src/shared/types.ts

interface Mutation {
  id: string;              // "fog", "gravity", "contagion"
  emoji: string;           // "🌫️", "⬇️", "🦠"
  name: string;            // "Fog of War"
  description: string;     // "3 random tiles are hidden each game"

  // HOOKS into the game engine:
  onBoardGenerated?: (board: Board, rng: SeededRandom) => Board;
  onBeforeSwap?: (board: Board, from: Pos, to: Pos) => SwapResult;
  onAfterSwap?: (board: Board) => Board;
  onMatch?: (board: Board, matched: Pos[]) => Board;
  onAfterMatch?: (board: Board) => Board;
  onMoveEnd?: (board: Board, moveNumber: number) => Board;
  onScoreCalculation?: (baseScore: number, matchInfo: MatchInfo) => number;
  renderOverlay?: (board: Board) => OverlayData[];  // Visual effects
}
```

The **MutationRunner** iterates through active mutations at each hook point:

```typescript
// src/client/engine/MutationRunner.ts

class MutationRunner {
  private activeMutations: Mutation[];

  constructor(mutationIds: string[]) {
    this.activeMutations = mutationIds.map(id => MUTATION_REGISTRY[id]);
  }

  applyBoardGenerated(board: Board, rng: SeededRandom): Board {
    return this.activeMutations.reduce(
      (b, mut) => mut.onBoardGenerated ? mut.onBoardGenerated(b, rng) : b,
      board
    );
  }

  applyAfterSwap(board: Board): Board {
    return this.activeMutations.reduce(
      (b, mut) => mut.onAfterSwap ? mut.onAfterSwap(b) : b,
      board
    );
  }

  // ... same pattern for each hook
}
```

Example mutation implementation:

```typescript
// src/client/mutations/fog.ts

export const FogMutation: Mutation = {
  id: "fog",
  emoji: "🌫️",
  name: "Fog of War",
  description: "3 random tiles are hidden. Tap to peek for 1 second.",

  onBoardGenerated: (board, rng) => {
    const fogCount = 3;
    const positions = getRandomPositions(board, fogCount, rng);
    positions.forEach(pos => {
      board.tiles[pos.row][pos.col].fogged = true;
    });
    return board;
  },

  renderOverlay: (board) => {
    return board.tiles.flat()
      .filter(t => t.fogged)
      .map(t => ({ row: t.row, col: t.col, type: "fog-cloud" }));
  }
};
```

**This is what makes DRIFT buildable fast:** each mutation is ~20–50 lines plugging into the engine via hooks. The engine doesn't know or care which mutations are active.

---

## 5. Daily scheduler flow

```
┌──────────────────────────────────────────────────────┐
│          MIDNIGHT UTC — SCHEDULER RUNS               │
│                                                      │
│  1.  READ current day number from drift:day          │
│  2.  READ votes from drift:day:{N}:votes             │
│  3.  DETERMINE winning mutation (highest votes)      │
│  4.  READ drift:mutations:active                     │
│  5.  IF day % 7 === 0 (extinction):                  │
│        → REMOVE winning vote from active list        │
│      ELSE:                                           │
│        → ADD winning mutation to active list         │
│  6.  INCREMENT day: drift:day = N+1                  │
│  7.  GENERATE seed for new day (day number based)    │
│  8.  PICK 3 new vote candidates (not already active) │
│  9.  WRITE drift:day:{N+1}:config                    │
│  10. WRITE drift:day:{N+1}:vote_opts                 │
│  11. APPEND to drift:dna / drift:mutations:history   │
│  12. CREATE new Reddit post via reddit.submitCustomPost│
│  13. OPTIONALLY: comment on yesterday's post with    │
│      results + "The game has evolved!"               │
└──────────────────────────────────────────────────────┘
```

---

## 6. devvit.json (v1 draft)

```json
{
  "$schema": "https://developers.reddit.com/schema/config-file.v1.json",
  "name": "drift-game",
  "version": "0.0.1",
  "description": "DRIFT — The game that evolves. Daily puzzle + community-voted mutations.",
  "post": {
    "dir": "dist/client",
    "entrypoints": {
      "default": { "inline": true, "entry": "splash.html" },
      "game": { "entry": "game.html" }
    }
  },
  "server": {
    "dir": "dist/server",
    "entry": "index.cjs"
  },
  "permissions": {
    "reddit": true,
    "redis": true
  },
  "menu": {
    "items": [
      {
        "label": "Post today's DRIFT",
        "description": "Create today's DRIFT puzzle post",
        "location": "subreddit",
        "forUserType": "moderator",
        "endpoint": "/internal/menu/create-post"
      }
    ]
  },
  "triggers": {
    "onAppInstall": "/internal/triggers/on-app-install"
  },
  "scheduler": {
    "tasks": {
      "daily-advance": {
        "endpoint": "/internal/scheduler/daily-advance",
        "cron": "0 0 * * *"
      }
    }
  }
}
```

---

## 7. Game engine flow (core match-3 logic)

```
┌─────────────────────────────────────────────────────────┐
│                    GAME ENGINE FLOW                       │
│                                                          │
│  BoardGenerator.generate(seed, gridSize)                 │
│         │                                                │
│         ▼                                                │
│  MutationRunner.applyBoardGenerated(board)               │
│         │                                                │
│         ▼                                                │
│  ┌── GAME LOOP ─────────────────────────────────────┐   │
│  │                                                    │   │
│  │  Player selects two adjacent tiles                 │   │
│  │         │                                          │   │
│  │  MutationRunner.onBeforeSwap(board, from, to)      │   │
│  │         │                                          │   │
│  │  Engine.swap(from, to)                             │   │
│  │         │                                          │   │
│  │  MutationRunner.onAfterSwap(board)                 │   │
│  │         │                                          │   │
│  │  Engine.findMatches(board)                         │   │
│  │         │                                          │   │
│  │  ┌── MATCH FOUND? ────────────────────────────┐   │   │
│  │  │  YES:                                       │   │   │
│  │  │    MutationRunner.onMatch(board, matched)   │   │   │
│  │  │    Engine.clearMatched(board)                │   │   │
│  │  │    MutationRunner.onAfterMatch(board)       │   │   │
│  │  │    Engine.calculateScore(match) →            │   │   │
│  │  │      MutationRunner.onScoreCalculation()    │   │   │
│  │  │    Engine.fillGaps(board, seed)  ← gravity  │   │   │
│  │  │    Loop: check for cascading matches        │   │   │
│  │  │  NO:                                        │   │   │
│  │  │    Engine.swapBack(from, to)  ← invalid     │   │   │
│  │  └────────────────────────────────────────────┘   │   │
│  │                                                    │   │
│  │  MutationRunner.onMoveEnd(board, moveCount)        │   │
│  │  Decrement moves remaining                         │   │
│  │                                                    │   │
│  │  IF movesRemaining === 0 → END GAME               │   │
│  └────────────────────────────────────────────────────┘   │
│                                                          │
│  → Submit score to /api/submit-score                     │
│  → Show Results + MutationVote                           │
└─────────────────────────────────────────────────────────┘
```

---

## 8. Component hierarchy (React)

```
<App>
  ├── <Tutorial />           ← only on first play (checks Redis)
  │
  ├── <GameScreen>
  │     ├── <Header>
  │     │     ├── <DayBadge day={7} />
  │     │     ├── <ActiveMutations mutations={[...]} />
  │     │     └── <StreakCounter streak={5} />
  │     │
  │     ├── <Grid size={5}>
  │     │     └── <Tile key={r-c}
  │     │            color={...} fogged={...} frozen={...}
  │     │            bomb={countdown} ghost={...}
  │     │            selected={...} onTap={handleTap}
  │     │          />  × 25
  │     │
  │     ├── <GameInfo>
  │     │     ├── <MovesLeft count={12} />
  │     │     └── <ScoreDisplay score={340} />
  │     │
  │     └── <MutationOverlay>   ← visual effects layer
  │           ├── <FogCloud />
  │           ├── <BombTimer />
  │           └── <VortexSpiral />
  │
  ├── <ResultsScreen>
  │     ├── <FinalScore score={580} rank={42} total={1203} />
  │     ├── <StreakUpdate oldStreak={5} newStreak={6} />
  │     ├── <MutationVote
  │     │     options={[
  │     │       { id: "vortex", emoji: "🌀", name: "Vortex", desc: "..." },
  │     │       { id: "minefield", emoji: "💣", name: "Minefield", desc: "..." },
  │     │       { id: "mirror", emoji: "🪞", name: "Mirror", desc: "..." }
  │     │     ]}
  │     │     onVote={handleVote}
  │     │   />
  │     └── <DNAStrand history={[...]} />
  │
  └── <LeaderboardModal />
```

---

## 9. Build & deploy commands

```bash
# Initial setup
npm create devvit@latest --template=react
# Then restructure to our file layout above

# Local development
npm run dev                # Starts Devvit dev server + Vite HMR

# Test locally (without Reddit)
npm run vite               # Just the React app for quick UI iteration

# Upload to Devvit (DO NOT PUBLISH)
npm run upload             # Uploads new version

# Playtest
# → Go to your test subreddit
# → Use mod menu: "Post today's DRIFT"
# → Play the post
```
