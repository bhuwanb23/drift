<p align="center">
  <img src="assets/banner-splash.png" alt="DRIFT — the daily game whose rules the community rewrites" width="100%">
</p>

<h1 align="center">DRIFT</h1>

<p align="center"><b>The daily match-3 whose rules the community rewrites.</b><br>
Play once. Vote once. Wake up to a different game.</p>

<p align="center"><b>Devvit Web</b> · <b>React 19</b> · <b>Hono</b> · <b>TypeScript</b> · <b>Redis</b></p>

---

## 🧬 What is DRIFT?

DRIFT is a daily game on Reddit where **the rules evolve by community vote**. It starts as a
simple 5×5 match-3 on Day 1, and every day the players vote on a *mutation* to add: gravity,
fog of war, time bombs, mirrors… Every seventh day an **Extinction Event** flips the vote:
the community removes one mutation instead.

The game is a visual, playable take on **Nomic** — the game where "changing the rules is a
move" — which has never been shipped as a fast, daily, visual game on a social platform.
On Reddit it finally makes sense: **voting is already the core mechanic**.

- 🧬 **One game, infinite directions** — no two subreddits' DRIFT evolves the same way.
- 📅 **Zero content burden** — the community is the game designer; every day is new.
- 🏆 **Streaks mean something** — 30 days of streak = 30 mutations endured and adapted to.
- 🎯 **Same seed, same board** — everyone plays the same puzzle worldwide each day.

Every day's mutation is recorded in the game's **DNA strand** ([diagram below](#-the-dna-strand)),
so players can say *"I voted for the mutation that changed everything on Day 12."*

## 🔁 How a day works

<p align="center">
  <img src="assets/diagram-game-loop.png" alt="The DRIFT daily loop: Play, Vote, Mutate, plus the weekly Extinction Event" width="100%">
</p>

| Phase | When | What happens |
|-------|------|--------------|
| **1 · Play** | All day | 15 moves on a seeded 5×5 board with today's active mutations. Score, rank, streak. |
| **2 · Vote** | After your game | 3 candidate mutations, 1 vote per player. Live percentages. |
| **3 · Mutate** | Midnight UTC (cron) | The winner joins tomorrow's active set, a new post is created, DNA grows a node. |
| **⚰️ Extinction** | Every 7th day | The ballot flips: vote to **remove** one active mutation. Cap: 7 active. |

## 🧫 The mutation system

<p align="center">
  <img src="assets/diagram-mutations.png" alt="MutationRunner hook pipeline and the eight MVP mutations" width="100%">
</p>

The engine is mutation-agnostic: a `MutationRunner` calls each active mutation's hooks in a fixed
order (`onBoardGenerated`, `onBeforeSwap`, `onAfterSwap`, `onMatch`, `onAfterMatch`, `onMoveEnd`,
`onScoreCalculation`, `renderOverlay`). A zero-mutation game runs exactly like the original match-3.

| Mutation | Difficulty | Effect |
|----------|:---:|--------|
| 🌫️ Fog of War | ●● | 3 tiles hidden; tap to peek for 1s |
| 🌀 Gravity | ●● | Tiles fall after every match |
| 🦠 Contagion | ●●● | Adjacent tiles catch the matched color |
| 💣 Time Bomb | ●●● | A tile detonates 5 moves after it appears |
| 🪞 Mirror | ●● | The grid flips left-right every 4 moves |
| 🕳️ Vortex | ●●● | The center pulls neighbors inward |
| ❄️ Frozen | ● | 2 tiles locked in place |
| 👻 Ghost Tile | ●●● | One tile lies about its color |

Fog of War, Gravity and Time Bomb are fully implemented today; the remaining five are
registered stubs scheduled for Phase 12.

## 🧬 The DNA strand

<p align="center">
  <img src="assets/diagram-dna.png" alt="DNA strand history: one node per mutation added, one crossed node per extinction" width="100%">
</p>

Every add and every extinction is appended to a shared DNA history and rendered as a double-helix
timeline in the game (gold pulse on today's node, last 30 nodes shown). The same data powers the
"✨ NEW" pill on freshly added mutations.

## 🎯 A run, in one card

<p align="center">
  <img src="assets/share-card.png" alt="Example DRIFT result card: score, rank, percentile, streak and today's mutations" width="85%">
</p>

Scoring: 3-match **100** · 4-match **250** · 5-match **500** · cascade combo **×1.5** ·
unused move **+20**.

## 🏗️ Architecture

<p align="center">
  <img src="assets/diagram-architecture.png" alt="DRIFT system architecture across client, Hono server and the Devvit platform" width="100%">
</p>

| Layer | Choice |
|-------|--------|
| Frontend | React 19 · Tailwind CSS 4 · Vite — two entrypoints: `splash.html` (inline feed card) and `game.html` (expanded game) |
| Backend | Hono on the Devvit serverless runtime (Node 22), mounted at `src/server/index.ts` |
| Shared contract | Zero-`any` TypeScript in `src/shared` (types, constants, mutation metadata, API shapes) |
| Storage | Devvit Redis (`drift:*` keys; day-scoped keys expire after 8 days) |
| Platform | Reddit Developer Platform via **Devvit Web** · app slug **`drift-v2`** |

## 🚀 Quick start

**Prerequisites**

- Node.js ≥ 24 (see `.nvmrc`) and npm
- A Reddit account with access to the Developer Platform
- A test subreddit you moderate (configured as `dev.subreddit` in `devvit.json` — currently `drift_v2_dev2`)

```bash
# 1. Install dependencies
npm install

# 2. Log in to Devvit (opens the Reddit auth flow)
npm run login

# 3. Start a playtest against the test subreddit
npm run dev
```

## 🎨 Visual identity

<p align="center">
  <img src="assets/brand-sheet.png" alt="DRIFT brand sheet: palette, typography, logo lockup and usage rules" width="100%">
</p>

<p align="center">
  <img src="assets/logo-wordmark.png" alt="DRIFT wordmark" width="46%">
  <img src="assets/icon-square.png" alt="DRIFT app icon" width="12%">
</p>

The brand is a dark plate, Reddit-orange accent, five tile colors and a helix mark built from the
same five colors. All assets in `assets/` are generated from source:

```bash
node assets/generate.mjs   # regenerates every SVG + PNG in assets/
```

## 📄 License

BSD-3-Clause. See [LICENSE](LICENSE).
