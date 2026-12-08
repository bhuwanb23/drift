# 11 — Master Plan Overview (13 Phases)

> **Status: OVERVIEW v1 — subject to change.** The end-to-end execution plan for DRIFT. Detailed sub-phases live in docs 12–14. **No coding until explicitly started.**

---

## 1. The 13 phases (map)

```
┌─────────────────────────────────────────────────────────────────┐
│                                                                 │
│  PHASE 1  │ Project Scaffolding & Environment Setup             │
│  PHASE 2  │ Shared Types & Constants (The Contract)             │
│  PHASE 3  │ Core Game Engine (Pure Logic, No UI)                │
│  PHASE 4  │ Server Layer (Hono + Redis + API Routes)            │
│  PHASE 5  │ Client Shell (React App + Devvit Bridge)            │
│  PHASE 6  │ Game UI (Grid, Tiles, Interactions)                 │
│  PHASE 7  │ Mutation System (Engine + First 3 Mutations)        │
│  PHASE 8  │ Scoring, Leaderboard & Player Systems               │
│  PHASE 9  │ Voting System (UI + API + Tallying)                 │
│  PHASE 10 │ Daily Automation (Scheduler + Auto-Post)            │
│  PHASE 11 │ DNA Strand, Streak, Onboarding & Results Screen     │
│  PHASE 12 │ Polish, Animation, Edge Cases & Remaining Mutations │
│  PHASE 13 │ Testing, Submission Prep & Deploy                   │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

| Detail docs | Phases covered |
|-------------|----------------|
| [12-plan-phases-01-04.md](12-plan-phases-01-04.md) | 1 Scaffolding · 2 Types · 3 Engine · 4 Server |
| [13-plan-phases-05-08.md](13-plan-phases-05-08.md) | 5 Client shell · 6 Game UI · 7 Mutations · 8 Scoring/leaderboard |
| [14-plan-phases-09-13.md](14-plan-phases-09-13.md) | 9 Voting · 10 Automation · 11 DNA/onboarding · 12 Polish · 13 Submit |

---

## 2. How this fits the doc set

| Doc | Role |
|-----|------|
| 07-game-design-spec | **What** we're building (design) |
| 08-tech-stack | **With what** (stack) |
| 09-architecture | **Structure** (files, Redis, APIs) |
| 10-build-plan | **Compressed MVP order** (P0–P10) |
| **11–14 (this series)** | **Authoritative detailed execution plan** (13 phases) |

### P0–P10 ↔ 13-phase mapping (10-build-plan.md)

| Build priority | Master phase(s) |
|----------------|-----------------|
| P0 scaffold + `/api/init` | Phase 1 + 2 + 4.1, 4.3 |
| P1 BoardGenerator + Grid render | Phase 3.1–3.2 + 6.1–6.3 |
| P2 Swap + match + scoring | Phase 3.3–3.10 + 6.4–6.5 |
| P3 Score submit + leaderboard | Phase 4.4–4.5 + 8.3 |
| P4 Mutation system + 3 mutations | **Phase 7** |
| P5 Vote UI + API + tallying | **Phase 9** |
| P6 Daily scheduler | **Phase 10** |
| P7 Splash + expanded mode | Phase 5.1 |
| P8 DNA strand | Phase 11.1–11.2 |
| P9 Streak + tutorial | Phase 4.9, 8.4–8.5, 11.3–11.4 |
| P10 Remaining mutations (→ 8 total) | Phase 12.6–12.10 |

**MVP still = the MUST-HAVE critical path below** (≈ compressed P0–P6), then layer SHOULD/NICE.

---

## 3. Time estimate summary

| Phase | Description | Estimated time |
|-------|-------------|----------------|
| 1 | Scaffolding & Setup | 30–45 min |
| 2 | Shared Types & Constants | 30–45 min |
| 3 | Core Game Engine | 2–3 hrs |
| 4 | Server Layer | 2–2.5 hrs |
| 5 | Client Shell | 1–1.5 hrs |
| 6 | Game UI | 2–2.5 hrs |
| 7 | Mutation System + 3 mutations | 2–3 hrs |
| 8 | Scoring & Leaderboard | 1–1.5 hrs |
| 9 | Voting System | 1.5–2 hrs |
| 10 | Daily Automation | 1–1.5 hrs |
| 11 | DNA, Streaks, Onboarding | 1.5–2 hrs |
| 12 | Polish, Animations, +5 mutations | 3–4 hrs |
| 13 | Testing & Submission | 1.5–2 hrs |
| **TOTAL** | | **~18–26 hrs** |

---

## 4. 🚨 Critical path (if time is tight — non-negotiable)

### MUST HAVE (game is judgeable)
- ✅ Phase 1 (Setup)
- ✅ Phase 2 (Types)
- ✅ Phase 3 (Engine)
- ✅ Phase 4.1–4.5 (Server: init + score)
- ✅ Phase 5 (Client shell)
- ✅ Phase 6 (Playable grid)
- ✅ Phase 7.1–7.6 (Mutation system + **1 mutation: Fog**)
- ✅ Phase 9.1–9.3 (Basic voting)
- ✅ Phase 13.1–13.6, 13.12–13.16 (Test + submit)

### SHOULD HAVE (game scores well)
- ⭐ Phase 7.7–7.10 (Gravity + Time Bomb mutations)
- ⭐ Phase 8 (Leaderboard + Results)
- ⭐ Phase 10 (Daily scheduler)
- ⭐ Phase 11.3–11.4 (Tutorial)

### NICE TO HAVE (game wins)
- 💎 Phase 11.1–11.2 (DNA strand)
- 💎 Phase 12.1–12.5 (Animations)
- 💎 Phase 12.6–12.10 (Mutations 4–8)
- 💎 Phase 13.14 (Demo video)

---

## 5. Consistency flags (reconcile when details change)

Differences spotted between this master plan and earlier docs — **not resolved yet**, flag for the next revision pass:

1. **MAX_MOVES:** master plan constants say **15** (Phase 2.15, Day 1 init in 10.4); UX mock in 07 §2 shows "Moves left: **12**". → confirm which is canonical.
2. **MVP mutation set:** master plan builds **Fog, Gravity, Time Bomb** (Ph 7) then **Mirror, Vortex, Frozen, Contagion, Bullseye** (Ph 12) = 8. Doc 07's library order implied **Ghost** (#8) inside the first 8; master plan defers Ghost (rated Hard) and includes Bullseye (Easy). → master plan set looks intentional; update 07 §5 when confirmed.
3. **Day-1 seed:** master plan 10.4 says seed = **hash of install date**; 08 stack and 09 scheduler step 7 say seed = **day number**. → pick one (day number keeps "same board for everyone" trivially explainable).
4. **File paths:** 09 uses `src/...` root; master plan writes `client/`, `server/` shorthand. → same tree, confirm `src/` prefix in Phase 1.3.
5. **MVP hours:** 10-build-plan said MVP ≈ 6 hrs (P0–P6); master-plan MUST-HAVE path (Phases 1–6 partial + 7.1–7.6 + 9.1–9.3 + 13) is wider — re-estimate once Phase 1 timing is real.

---

## 6. Phase exit criteria (quick index)

| Phase | Exit criteria (details in 12–14) |
|-------|----------------------------------|
| 1 | `devvit dev` runs; empty splash shows inline; expanded view opens; server responds; Redis read/write works |
| 2 | All types compile, zero errors; `@shared/*` imports on client + server; no `any` |
| 3 | Same seed → same board; matches ≥3 found; invalid swaps rejected; cascades resolve; scoring correct; both game-over conditions work |
| 4 | init correct; double-play blocked; double-vote blocked; leaderboard sorted; mod menu posts; install trigger creates Day 1 |
| 5 | Splash + expand work; API init works; logged-out/played states handled; state machine transitions |
| 6 | Grid renders; swap/match/clear/fill/cascade work; real-time score; game over at 0 moves/no moves; score submits; deterministic board |
| 7 | Zero-mutation game unchanged; Fog/Gravity/Time Bomb each work; combos conflict-free; fogged bomb = emergent |
| 8 | Results stats correct; top-10 + player position; streak inc/reset; share text copies |
| 9 | 3 options post-game; one vote each; % updates; extinction red variant; server guards; already-voted state |
| 10 | Scheduler advances day; auto-post; evolution comment; Day 1 init; zero-vote handled; manual advance; idempotent |
| 11 | DNA renders + scrolls; tutorial first-play only + skippable; tooltips; mutation intro; NEW badge |
| 12 | 8 mutations all work alone + combined; 60fps animations; edge cases graceful; dark+light themes; <2MB; no console errors |
| 13 | Demo live + playable; listing URL valid; sub <200 members; README; Devpost complete; NOT published; video (if time); submitted before deadline |
