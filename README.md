# DRIFT — Reddit's Game of the Day Hackathon

**Project workspace — documentation phase.** No code yet: this folder holds the organized brief, research, concept, and submission playbooks for building **DRIFT** on Reddit's Devvit platform.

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

---

## 🧭 Current phase & rules of engagement

- **Phase: CODING — Phase 2 ✅ done; Phase 1 remote tail 🔐 (login process held open).** Phases arrive one by one from the user; each gets a runbook doc (15+) and execution in the workspace.
- **Phase 1 status:** all local steps ✅ (Node 24, CLI 0.15.7, template scaffold, folders, devvit.json, install/typecheck/build/lint green) — remote steps 🔐 waiting on `devvit login --copy-paste` (process held open) + test subreddit. See [docs/15-phase-01-runbook.md](docs/15-phase-01-runbook.md).
- **Phase 2 status:** ✅ complete — `src/shared/{types,mutation-meta,constants}.ts` + `server/utils/redis-keys.ts` + `@shared/*` aliases; tsc/lint/build green, zero `any`. See [docs/16-phase-02-runbook.md](docs/16-phase-02-runbook.md).
- **Workspace budget fixed:** 180.8 MB/2,871 files → **122.6 MB/62 files** (Node headers removed; toolchain intact at `toolchain/node24`).
- **Toolchain note:** Node 24 lives at `/home/user/toolchain/node24` — prefix commands with `export PATH=/home/user/toolchain/node24/bin:$PATH`.
- **Pipeline:** phase docs → execute → verify → next phase → playtest → submit.
- Runbook deviations from earlier docs are logged in docs 15/16 — reconcile docs 09/12 in a later pass.

## 📥 Inputs still needed (from you)

- [ ] App/project name confirmation (**DRIFT** / `drift-game` final?) and Devpost team members
- [ ] Target test subreddit (public, **<200 members**) for the demo post
- [ ] Review/confirm **Blueprint v1 + Master plan** (docs 07–14) — or send the changes you already know are coming (see consistency flags in 11 §5: MAX_MOVES 12 vs 15, MVP mutation set, seed strategy)
- [ ] Any additional raw data you mentioned (extra research, links, assets, branding prefs)
- [ ] Green light to begin coding (**"Phase 1 — GO"** when ready)
