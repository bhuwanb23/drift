# DRIFT — Reddit's Game of the Day Hackathon

**Docs + running code.** This folder holds the organized brief, research, playbooks, *and* the Devvit app source for **DRIFT** (app slug **`drift-v2`**) on Reddit's Developer Platform.

---

## ⏰ Key facts (read first)

| Item | Value |
|------|-------|
| Hackathon | Reddit's Game of the Day Hackathon (public, online, Devpost) |
| Platform requirement | Must run on Reddit via **Devvit** (Devvit Web approach) |
| Submissions open | **Nov 11, 2026 @ 12:00pm PST** (Nov 12 @ 1:30am IST) |
| **Submission deadline** | **Dec 8, 2026 @ 6:00pm PST** = **Dec 9, 2026 @ 7:30am IST** ⚠️ imminent |
| Judging window | Dec 9, 2026 12:00am PST → Dec 16, 2026 6:00pm PST |
| Winners announced | On or around Dec 17, 2026 @ 3:00pm PST |
| Prize pool | **$35,000** total (Best Daily Game $15k · Best Port $6k · 10 Honorable Mentions $1k · 6 Devvit Helpers $500 · 5 Feedback Awards $200) |
| Chosen concept | **DRIFT** — the daily game whose rules the community votes to change |

> Time-left context from the raw brief: as of **Dec 7, 2026 11:51pm PST** there were **~18.14 hours** to the deadline. Always use the absolute deadline above.

---

## 📁 Document index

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

---

## 🧭 Current phase & rules of engagement

- **Phase: CODING — Phase 1 ✅, Phase 2 ✅, Phase 3 ✅ (engine, 102/102), Phase 4 ✅ (server layer, 181/181 harness + live trigger).** Awaiting Phase 5 deep-dive from user (Client Shell — React App + Devvit Bridge). Each phase gets a runbook doc (15+) and execution in the workspace.
- **Auth & app (2026-12-08):** logged in as **u/SuspiciousYak2676**; app slug **`drift-v2`** (platform code redeemed via `devvit init --force`); `devvit list apps` shows drift-v1 + drift-v2. Token at `~/.devvit/token`. See [docs/15-phase-01-runbook.md](docs/15-phase-01-runbook.md).
- **Runtime:** toolchain **removed** (user request) — using **system Node v20.20.2** + npm 10.8.2; CLI via **`npx devvit …`**. tsc/lint/build green on node 20.
- **Workspace budget:** 180.8 MB/2,871 files → **0.6 MB/62 files** (limit 128 MB / 10,000) ✅
- **Phase 2 status:** ✅ — `src/shared/{types,mutation-meta,constants}.ts` + `server/utils/redis-keys.ts` + `@shared/*` aliases; zero `any`. See [docs/16-phase-02-runbook.md](docs/16-phase-02-runbook.md).
- **Phase 3 status:** ✅ — `src/client/engine/{SeededRandom,BoardGenerator,GameEngine}.ts` + `__tests__/engine-verify.ts` (102/102); determinism/immutability/zero-side-effects proven; `Board.tiles` now nullable. See [docs/17-phase-03-runbook.md](docs/17-phase-03-runbook.md) (2 deviations flagged: per-move movesBonus, onMatch initial-round-only).
- **Phase 4 status:** ✅ — `src/server/` rebuilt: `index.ts` (log + error boundary + mounts), `routes/{api,triggers,menu,scheduler}.ts`, `services/{game,score,vote,streak}Service.ts`, `utils/{errors,seeded-random}.ts` + `postIdKey`; forms.ts/core/post.ts deleted; `devvit.json` menu → `/internal/menu/create-post`. Verification: tsc/lint/build 0, route harness **181/181**, **live** `[trigger] on-app-install: Day 1 config written` via `devvit logs` (fresh install v0.0.2). See [docs/18-phase-04-runbook.md](docs/18-phase-04-runbook.md) (D1–D6 deviations flagged: context-import pattern, share-Top% formula, 400-on-malformed-JSON, unused breakdown param, menu navigateTo, partial tallies typing).
- **Pipeline:** phase docs → execute → verify → next phase → playtest → submit.
- Runbook deviations logged in docs 15/16/17/18 — reconcile docs 09/12 in a later pass.

## 📥 Inputs still needed (from you)

- [x] App name → **`drift-v2`** (platform-registered) · [ ] Devpost team members
- [ ] **Test subreddit** (public, **<200 members**, you're mod — e.g. `r/DriftGameDev`) → I set `dev.subreddit` + run playtest to close Phase 1's live checks
- [x] **Phase 3 deep-dive** (Core Game Engine) → ✅ executed, runbook 17
- [x] **Phase 4 deep-dive** (Server Layer) → ✅ executed, runbook 18 (D1–D6 await user review)
- [ ] Any remaining raw data / branding prefs
- [ ] Review consistency flags in doc 11 §5 (MAX_MOVES 12 vs 15, MVP mutation set, seed strategy)
