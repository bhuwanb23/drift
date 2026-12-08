# 04 — Concept: **DRIFT** — *The Game That Plays Itself Into Existence*

**The chosen concept.** Full vision, mechanics, judging fit, and hackathon ship scope.

---

## 1. Elevator pitch (10 seconds)

> **A daily game where the RULES change every day — and the COMMUNITY votes on what changes. Day 1 is simple. By Day 30, it's a game nobody has ever seen before. The game EVOLVES.**

## 2. The core insight (why this is novel)

**Nomic** is a game where "changing the rules is a move." Per Peter Suber: *"It differs from almost every other game. The primary activity of Nomic is proposing changes in the rules, debating the wisdom of changing them, voting on the changes, deciding what can and cannot be done afterwards, and doing it."*

- Nomic has **never** been built as a visual, playable, daily game on a social platform — it's always been text-only, forum-based, slow ("It's all words and votes").
- **DRIFT** takes that concept and turns it into a **fast, visual, daily-playable game on Reddit** — something that has literally never been done.
- The mechanism maps perfectly to Reddit: **voting IS Reddit's core mechanic**, and comments debating mutations = instant engagement.

---

## 3. How it works — day by day

### DAY 1: "Genesis"
- Game starts dead simple: a **5×5 grid** of colored tiles. Goal: **match 3 in a row.** Baby mode. Everyone plays, everyone scores.
- After playing → **THE MUTATION VOTE** appears:

> 🧬 **Vote on tomorrow's mutation:**
> - 🔴 **"Gravity"** — tiles fall downward after each move
> - 🔵 **"Fog of War"** — 3 random tiles are hidden each game
> - 🟢 **"Saboteur"** — one tile per game secretly works against you

**The community votes. The winning mutation gets added to tomorrow's game.**

### DAY 2: "First Mutation"
- Say "Fog of War" won → same 5×5 grid, but 3 tiles hidden. Harder, more strategic, new tactics emerge.
- New mutation vote — this time with mutations that **interact with the previous one:**
> - 🔴 **"Echolocation"** — tapping a hidden tile reveals its color for 1 second
> - 🔵 **"Contagion"** — matching 3 tiles changes adjacent tiles to that color
> - 🟢 **"Time Bomb"** — a random tile starts a 5-move countdown; match it or lose points

### DAY 3, 4, 5…
- Each day adds **ONE mutation.** The game becomes a unique organism.
- By Day 7: **7 layered rules that the community chose.** No two weeks of DRIFT ever produce the same game.

### DAY 7: "Extinction Event"
- Once a week, the community votes to **REMOVE** one existing mutation.
- Prevents rule bloat; forces continuous evolution — just like real evolution.

---

## 4. The genius layer: THE DNA STRAND

Every game of DRIFT has a visible **"DNA strand"** — a visual timeline of every mutation added and removed (double-helix-style graphic with colored nodes). Players can:

- **See the full evolutionary history** of their game
- **Compare DNA strands across subreddits** (each subreddit running DRIFT evolves differently!)
- **Share their DNA as a flex:** "Look what our community built"

**The r/place effect:** instead of pixels on a canvas, your community is building a **living game** — collective ownership with an artifact to show for it.

---

## 5. Why this scores max on the judging criteria

| Criterion | Why DRIFT scores max |
|-----------|---------------------|
| **🎨 Delightful UX** | The DNA strand is visually stunning. Each day's mutation reveal is dramatic. "What will the game be tomorrow?" anticipation is intoxicating. |
| **✨ Polish** | Day 1 is literally a simple match-3 — it WORKS from minute one. Complexity grows organically. |
| **🤖 Reddit-y** | **THE COMMUNITY IS THE GAME DESIGNER.** Could ONLY exist on Reddit. Voting IS Reddit's core mechanic. Comments debating mutations = instant engagement. |
| **📅 Daily Content** | No content to create — the community creates it by VOTING. Infinite variety, zero content burden. Every day is different because the PLAYERS made it different. |

---

## 6. Why users will be obsessed

1. **"What did the game become?"** — daily anticipation of the mutation reveal is as compelling as a Wordle guess.
2. **Strategic meta-gaming** — vote for mutations that benefit YOUR play style, or ones that hurt your rivals → "a rich environment for probability analysis and strategic deception."
3. **Subreddit identity** — every subreddit's DRIFT evolves differently (r/gaming's might turn brutal-competitive; r/wholesomememes' cooperative). **The game becomes a mirror of the community.**
4. **"I was there" moments** — like r/place ("in just 72 hours, over a million registered Reddit users placed 16.5 million pixels"), every player can say: *"I voted for the mutation that changed everything on Day 12."*
5. **Streaks have MEANING** — a 30-day streak doesn't just mean you showed up; it means you played through 30 mutations and **adapted — you evolved WITH the game.**

---

## 7. Technical feasibility (why this CAN ship for the hackathon)

- **Base engine is simple:** Day 1 core = a match-3 grid game (React/Phaser on Devvit Web).
- **Mutation system:** each mutation is a **modular game modifier** — a flag/function that modifies core behavior (gravity, hidden tiles, timers…).
- **Voting UI:** Devvit already supports interactive posts — voting is native to Reddit.
- **Storage:** Devvit Redis stores: current mutation set, vote tallies, player scores, DNA history.
- **Daily reset:** a scheduled Devvit job runs at midnight → tallies votes → applies mutation → creates new post.

### Hackathon ship scope

You'd ship with:
- ✅ The core grid game (working, polished)
- ✅ **10–15 pre-built mutations** (enough for 2 weeks of evolution)
- ✅ The voting system
- ✅ The DNA strand visualization
- ✅ Streak tracking + daily leaderboard

> **Key framing: you are NOT building 15 games. You're building ONE game with 15 toggle-able modifiers.** Each mutation is maybe **20–50 lines of code** that modifies existing behavior.

---

## 8. Open design questions (to resolve before coding)

Status vs **Blueprint v1** (docs 07–10, overview — may change):

- [x] Match-3 variant details → **resolved (v1):** swap two adjacent tiles, 12 moves, scoring table defined (07 §6)
- [x] Mutation vote timing → **resolved (v1):** vote appears on results screen after completing your game; one vote per player per day (07 §2–3)
- [x] Global DNA vs per-subreddit DNA → **resolved (v1):** single global game instance (`drift:*` keys, no per-sub namespace) for MVP (09 §2)
- [x] Anti-brigading / vote integrity → **resolved (v1):** `drift:day:{N}:voted` SET guard + `played` SET for one-game-per-day (09 §3)
- [ ] Onboarding: first-time player must understand base game + voting **without the author present** (judge requirement) — `<Tutorial />` component planned (09 §8), flow/copy not designed yet
- [ ] Visual identity: how "double helix" is the DNA strand vs a clean timeline ribbon (mobile-friendly?) — `<DNAStrand />` planned (09 §8), design not chosen yet
- [ ] **New:** blueprint flagged as overview that **will change** — re-verify these resolutions when the next details arrive
