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

### Project structure

```
drift/
├── src/
│   ├── client/              # Runs inside the Reddit iframe
│   │   ├── game.html        # Expanded view entrypoint
│   │   ├── splash.html      # Inline feed entrypoint
│   │   ├── components/      # App, Grid, Tile, Header, Results, Vote*, DNA*, Tutorial…
│   │   ├── engine/          # Pure TS: SeededRandom, BoardGenerator, GameEngine, MutationRunner
│   │   │   └── mutations/   # fog · gravity · timebomb (+ stubs), registry
│   │   ├── hooks/           # useGame · useDevvit · useCountUp · useCounter
│   │   └── utils/           # api · colors · share · mutationTooltips
│   ├── server/             # Runs in the Devvit serverless environment
│   │   ├── index.ts         # Hono app: logging, error boundary, route mounts
│   │   ├── routes/          # api · triggers · menu · scheduler · forms
│   │   ├── services/        # game · score · vote · streak · dailyAdvance
│   │   ├── utils/           # errors · redis-keys · seeded-random
│   │   └── core/            # post helpers
│   └── shared/             # The contract: types · constants · mutation-meta · api
├── assets/                  # Brand + diagram SVGs and PNGs (regenerated by generate.mjs)
├── docs/                    # Brief, research, concept, blueprints, per-phase runbooks (01–25)
├── tools/                   # tsconfig bases + pitch-video renderer
├── devvit.json              # Devvit app config: entrypoints, menu, triggers, scheduler
└── vite.config.ts           # React + Tailwind + Devvit plugins, @shared alias
```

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

**Common commands**

| Command | What it does |
|---------|--------------|
| `npm run dev` | `devvit playtest` — live preview in your test subreddit |
| `npm run build` | Vite production build into `dist/` |
| `npm run test:types` | TypeScript project build (`tsc --build`) |
| `npm run lint` | ESLint over `src/**/*.{ts,tsx}` |
| `npm run test:unit` | Node test runner over `src/**/*.test.ts` |
| `npm run deploy` | Type-check + lint + `devvit upload` |
| `npm run launch` | Deploy + `devvit publish` |
| `npm run prettier` | Format the repo |

## 🧪 Testing & verification

Beyond the unit runner, each subsystem has a **standalone verification suite** (pure Node, no
browser, no Devvit needed) that is bundled with esbuild and exits non-zero on any failed check:

| Suite | Covers |
|-------|--------|
| `src/client/engine/__tests__/engine-verify.ts` | determinism, immutability, matching, cascades, scoring |
| `src/client/engine/__tests__/mutations-verify.ts` | mutation hooks, seed offsets, move-step replay |
| `src/client/__tests__/ui-verify.tsx` | headless component markup (React static render) |
| `src/server/__tests__/routes-verify.ts` | every route/guard against in-memory Devvit mocks |

Example (the pattern is documented at the top of each file):

```bash
npx esbuild src/client/engine/__tests__/engine-verify.ts --bundle \
  --platform=node --format=cjs --tsconfig=tools/tsconfig.base.json \
  --outfile=verify.cjs && node verify.cjs
```

`routes-verify.ts` additionally needs
`--alias:@devvit/web/server=./src/server/__tests__/mock-devvit.ts`.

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

## 📚 Document index

| Doc | Purpose |
|-----|---------|
| [docs/01-hackathon-brief.md](docs/01-hackathon-brief.md) | What the hackathon is, timeline, requirements, prizes, judging, eligibility/IP, Devvit rules, fastest safe path |
| [docs/02-research-why-reddit-needs-games.md](docs/02-research-why-reddit-needs-games.md) | Why daily games work on Reddit: lurker problem, engagement ladder, April Fools' proofs, the 10 "hidden games" Redditors already play |
| [docs/03-landscape-and-idea-catalog.md](docs/03-landscape-and-idea-catalog.md) | Existing Devvit games, hackathon competitors, the full idea catalog (Categories A–F), top-5 picks, what not to build |
| [docs/04-concept-drift.md](docs/04-concept-drift.md) | **The DRIFT concept** — elevator pitch, day-by-day loop, DNA strand, judging fit, technical feasibility, hackathon ship scope |
| [docs/05-alternates-and-verdict.md](docs/05-alternates-and-verdict.md) | Strong alternates SIGNAL & ESCALATION + head-to-head comparison and why DRIFT wins |
| [docs/06-submission-and-judging-playbook.md](docs/06-submission-and-judging-playbook.md) | Devpost deliverables checklist, demo strategy, gotchas, judge-facing README outline |
| [docs/07-game-design-spec.md](docs/07-game-design-spec.md) | **Blueprint v1 — game design:** UX flow, 3 daily phases, Extinction Event, 15 mutations, scoring, differentiation |
| [docs/08-tech-stack.md](docs/08-tech-stack.md) | **Blueprint v1 — stack:** React 19 + Vite + Hono + Tailwind + Redis + Mulberry32; why no Phaser; Devvit constraints |
| [docs/09-architecture.md](docs/09-architecture.md) | **Blueprint v1 — architecture:** file tree, Redis schema, API routes, mutation hooks, scheduler flow, `devvit.json`, engine + component design |
| [docs/10-build-plan.md](docs/10-build-plan.md) | **Blueprint v1 — build order:** P0–P10 priorities, time estimates, MVP = P0–P6 ≈ 6 hrs *(compressed view — superseded in detail by 11–14)* |
| [docs/11-master-plan-overview.md](docs/11-master-plan-overview.md) | **Master plan:** 13-phase map, time estimates (~18–26 hrs), critical path (MUST/SHOULD/NICE), P0–P10 mapping, consistency flags |
| [docs/12-plan-phases-01-04.md](docs/12-plan-phases-01-04.md) | Master plan detail — Phases 1–4: scaffolding, shared types, core engine, server layer |
| [docs/13-plan-phases-05-08.md](docs/13-plan-phases-05-08.md) | Master plan detail — Phases 5–8: client shell, game UI, mutation system + first 3 mutations, scoring/leaderboard |
| [docs/14-plan-phases-09-13.md](docs/14-plan-phases-09-13.md) | Master plan detail — Phases 9–13: voting, daily automation, DNA/onboarding, polish + mutations 4–8, testing & submission |
| [docs/15-phase-01-runbook.md](docs/15-phase-01-runbook.md) | **Phase 1 runbook (EXECUTING):** local ✅ / remote 🔐 login pending |
| [docs/16-phase-02-runbook.md](docs/16-phase-02-runbook.md) | **Phase 2 runbook (✅ complete):** shared types, constants, mutation meta, redis keys, `@shared` aliases — decisions & deviations logged |
| [docs/17-phase-03-runbook.md](docs/17-phase-03-runbook.md) | **Phase 3 runbook (✅ complete):** pure game engine (SeededRandom, BoardGenerator, GameEngine, GameState) — 102/102 verification checks, decisions & flagged deviations |
| [docs/18-phase-04-runbook.md](docs/18-phase-04-runbook.md) | **Phase 4 runbook (✅ complete):** server layer (Hono app, 4 services, 5 API routes, trigger/menu/scheduler groups) — 181/181 harness checks + live Day-1 trigger proof, decisions & D1–D6 deviations |
| [docs/19-phase-05-runbook.md](docs/19-phase-05-runbook.md) | **Phase 5 runbook (✅ code complete):** two-app client shell (splash + game entrypoints), App state machine, api/useDevvit layers, 4 contract amendments — 200/200 harness, browser pass pending |
| [docs/20-phase-06-runbook.md](docs/20-phase-06-runbook.md) | **Phase 6 runbook (✅ code complete):** Game UI — Tile/Grid/Header/GameInfo/useGame/colors, timed animation pipeline (swap/clear/fill + cascades), selection machine, game-over sequence — engine 102/102 + **ui-verify 64/64**, playtest v0.0.2.86, D1–D7 |
| [docs/21-phase-07-runbook.md](docs/21-phase-07-runbook.md) | **Phase 7 runbook (✅ complete):** Mutation System — MutationRunner + registry, engine hook integration + MoveStep replay, Fog/Gravity/TimeBomb, MutationOverlay, useGame rewrite — engine 102/102 + **mutations-verify 68/68** (new) + **ui-verify 78/78** + routes 200/200, playtest **v0.0.3.2**, D1–D9 + temporary test hardcode |
| [docs/22-phase-08-runbook.md](docs/22-phase-08-runbook.md) | **Phase 8 runbook (✅ complete):** Scoring/Leaderboard/Player — Results ceremony (count-up, tiers, #1 banner), Leaderboard + gap row, streak milestones/effective-streak, share text + copy chain — **ui-verify 154/154**, routes **218/218**, playtest **v0.0.4.2**, D1–D11 |
| [docs/23-phase-09-runbook.md](docs/23-phase-09-runbook.md) | **Phase 9 runbook (✅ complete):** Voting System — daily ballots (Rule 1 exclusion / Rule 2 cooldown / Rule 3 relax, extinction ballots), 6-guard vote route (410/400/403/409 hSetNX), choices hash + gated tallies, MutationVote/VoteCard/VoteBar/ExtinctionHeader in the Results panel — **ui-verify 203/203**, routes **260/260**, playtest **v0.0.5.2**, D1–D9 |
| [docs/24-phase-10-runbook.md](docs/24-phase-10-runbook.md) | **Phase 10 runbook (✅ complete):** Daily Automation — cron daily-advance (10-step idempotent world evolution: vote winner → active list → DNA → new config → clock last), post auto-create + evolution comments, force-advance mod menu, midnight-race submit-score fix — **routes 348/348**, playtest **v0.0.6.2**, D1–D11 |
| [docs/25-phase-11-runbook.md](docs/25-phase-11-runbook.md) | **Phase 11 runbook (✅ complete):** Personality layer — self-fetching DNAStrand (helix connectors, gold today-pulse, 30-day slice), 3-screen Tutorial (`totalGames===0` gate), tap-to-reveal mutation tooltips + ✨ NEW pills, 2s MutationIntro (exact animation timeline, NEW card first) — **ui-verify 262/262**, routes **349/349**, playtest **v0.0.8.2**, D1–D12 |

## 📈 Where the build stands

| Phase | Scope | Verification |
|-------|-------|--------------|
| 1 ✅ | Scaffolding + Devvit login (`u/SuspiciousYak2676`, app `drift-v2`) | live |
| 2 ✅ | Shared contract: types, constants, mutation meta, Redis keys | zero `any` |
| 3 ✅ | Pure game engine: seeded RNG, board generator, match/cascade/score | engine **102/102** |
| 4 ✅ | Server layer: Hono app, services, API routes, triggers/menu/scheduler | routes 181→**200/200** + live Day-1 trigger |
| 5 ✅ | Client shell: splash + game entrypoints, App state machine, api/useDevvit | harness **200/200** |
| 6 ✅ | Game UI: grid/tiles/header, timed animation pipeline, selection machine | **ui-verify 64/64** · playtest v0.0.2.86 |
| 7 ✅ | Mutation system: runner, hooks, Fog/Gravity/TimeBomb, overlay, step replay | mutations **68/68** · ui 78/78 · routes 200/200 · v0.0.3.2 |
| 8 ✅ | Scoring, leaderboard, streaks, share card | ui **154/154** · routes 218/218 · v0.0.4.2 |
| 9 ✅ | Voting system: ballots, guards, extinction votes, gated tallies | ui **203/203** · routes 260/260 · v0.0.5.2 |
| 10 ✅ | Daily automation: idempotent cron advance, post creation, force-advance | routes **348/348** · v0.0.6.2 |
| 11 ✅ | Personality: DNA strand, tutorial, tooltips, mutation intro | ui **262/262** · routes 349/349 · v0.0.8.2 |
| 12 ⏳ | Polish / animation / edge cases / remaining 5 mutations | awaiting deep-dive |

**Known follow-ups before submission**

- Remove the Phase 7 playtest hardcode in `initializeDay1` (`src/server/services/gameService.ts`) that forces `['fog','gravity','timebomb']` on Day 1, and restore the `'[]'` expectation in `routes-verify.ts`.
- Browser passes for Phases 5–11 (the automated suites are green; the human pass is pending).
- Devpost team members + any remaining branding inputs.

## 🏆 Hackathon facts

Built for **Reddit's Game of the Day Hackathon** (public, online, Devpost). Full brief in
[docs/01-hackathon-brief.md](docs/01-hackathon-brief.md).

| Item | Value |
|------|-------|
| Platform requirement | Must run on Reddit via **Devvit** (Devvit Web approach) |
| Submissions opened | Nov 11, 2026 @ 12:00pm PST |
| Submission deadline (per brief) | Dec 8, 2026 @ 6:00pm PST |
| Judging window | Dec 9 → Dec 16, 2026 6:00pm PST |
| Winners announced | On or around Dec 17, 2026 @ 3:00pm PST |
| Prize pool | **$35,000** (Best Daily Game $15k · Best Port $6k · 10 Honorable Mentions $1k · 6 Devvit Helpers $500 · 5 Feedback Awards $200) |

## 📄 License

BSD-3-Clause. See [LICENSE](LICENSE).
