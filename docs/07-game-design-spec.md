# 07 — Game Design Spec (Blueprint v1)

> **Status: OVERVIEW — subject to change.** Transcribed from the "Complete Idea" blueprint. This is the current design intent, not a frozen spec. Amend here when decisions change.

---

## 1. Final definition

**DRIFT is a daily-evolving puzzle game where the community votes to mutate the rules every day. The game starts simple. It becomes something nobody has ever played before.**

---

## 2. Core game loop (what a user actually experiences)

```
┌─────────────────────────────────────────────────────┐
│                   USER OPENS POST                    │
│                                                      │
│  ┌─────────────────────────────────────────────┐     │
│  │  SPLASH SCREEN (inline in Reddit feed)      │     │
│  │                                              │     │
│  │  🧬 DRIFT — Day 7                           │     │
│  │  Active Mutations: Fog · Gravity · Contagion │     │
│  │  [DNA strand visual: ○─●─○─●─●─○─●]         │     │
│  │  Your streak: 🔥 5 days                      │     │
│  │                                              │     │
│  │  ▶ TAP TO PLAY                               │     │
│  └─────────────────────────────────────────────┘     │
│                        │                             │
│                   [tap/click]                         │
│                        ▼                             │
│  ┌─────────────────────────────────────────────┐     │
│  │  EXPANDED GAME VIEW                          │     │
│  │                                              │     │
│  │  ┌─── THE GRID (5×5) ───┐                   │     │
│  │  │ 🔴 🔵 ⬛ 🟢 🔴 │  ← some hidden      │     │
│  │  │ 🟢 🔵 🔴 🔵 🟡 │    (Fog mutation)    │     │
│  │  │ 🔴 🟡 🔵 🔴 🟢 │                      │     │
│  │  │ 🔵 🔴 🟢 🟡 🔵 │  ← tiles fall down   │     │
│  │  │ 🟡 🟢 🔴 🔵 🔴 │    (Gravity mutation) │     │
│  │  └──────────────────┘                        │     │
│  │  Moves left: 12  |  Score: 340               │     │
│  │  Goal: Match 3+ in a row/column              │     │
│  └─────────────────────────────────────────────┘     │
│                        │                             │
│                 [game complete]                       │
│                        ▼                             │
│  ┌─────────────────────────────────────────────┐     │
│  │  RESULTS + MUTATION VOTE                     │     │
│  │                                              │     │
│  │  Your Score: 580  |  Rank: #42 of 1,203      │     │
│  │  🔥 Streak: 6 days!                          │     │
│  │                                              │     │
│  │  ═══════════════════════════════             │     │
│  │  🧬 VOTE FOR TOMORROW'S MUTATION:            │     │
│  │                                              │     │
│  │  [🌀 Vortex] — center tile pulls             │     │
│  │       neighbors inward each move    [47%]    │     │
│  │                                              │     │
│  │  [💣 Minefield] — 2 tiles explode            │     │
│  │       if you don't match them in 3  [31%]    │     │
│  │       moves                                  │     │
│  │                                              │     │
│  │  [🪞 Mirror] — grid flips                    │     │
│  │       horizontally every 4 moves    [22%]    │     │
│  │                                              │     │
│  │  ═══════════════════════════════             │     │
│  │  📊 DNA History [view full strand →]         │     │
│  └─────────────────────────────────────────────┘     │
└─────────────────────────────────────────────────────┘
```

---

## 3. The 3 phases of each day

| Phase | Time | What happens |
|-------|------|--------------|
| **🎮 PLAY** | All day (24h) | Everyone plays today's grid with today's active mutations. **Same seed = same board for everyone.** Score goes on leaderboard. |
| **🗳️ VOTE** | After completing your game | You see 3 mutation candidates. Pick one. Vote is locked — **one per player per day.** |
| **🧬 MUTATE** | At midnight UTC | Votes tallied. Winning mutation added. New post auto-created. The game evolves. |

---

## 4. The Weekly Extinction Event

Every **7th day** (Day 7, 14, 21, 28…), instead of voting to ADD a mutation, players vote to **REMOVE** one of the existing mutations. This:

- Prevents rule bloat (never more than ~6–7 active mutations)
- Creates dramatic "will they kill my favorite rule?" tension
- Forces the game to genuinely evolve, not just accumulate

---

## 5. The Mutation Library (ship with these 15)

Pre-built modifiers, each a small self-contained behavior change:

| # | Mutation | What it does | Complexity |
|---|----------|--------------|------------|
| 1 | **🌫️ Fog of War** | 3–5 random tiles start hidden. Tap to peek (1 sec reveal). | Easy |
| 2 | **⬇️ Gravity** | After each swap, tiles fall to fill gaps. New random tiles drop from top. | Easy |
| 3 | **🦠 Contagion** | Matching 3+ makes adjacent tiles change to the matched color. | Medium |
| 4 | **💣 Time Bomb** | One random tile has a countdown (5 moves). Match it before it hits 0 or lose 100 points. | Medium |
| 5 | **🪞 Mirror** | Grid flips horizontally every 4 moves. | Easy |
| 6 | **🌀 Vortex** | Center tile pulls all adjacent tiles one step inward each move. | Medium |
| 7 | **🔒 Frozen** | 2 random tiles are frozen and can't be swapped. They change each game. | Easy |
| 8 | **👻 Ghost Tile** | One tile looks like color A but actually behaves like color B. | Hard |
| 9 | **⚡ Chain Lightning** | Matching 4+ in a row zaps a random tile elsewhere, clearing it. | Medium |
| 10 | **🎯 Bullseye** | One tile per game is worth 3× points if in a match. It glows. | Easy |
| 11 | **🌊 Tide** | Every 3 moves, the bottom row is swept away and replaced with random tiles. | Medium |
| 12 | **🔄 Shuffle** | After every 5 moves, all unmatched tiles randomly rearrange. | Easy |
| 13 | **🧲 Magnet** | Same-colored adjacent tiles slowly drift toward each other between moves. | Hard |
| 14 | **☠️ Poison** | One color each game is "poisoned." Matching it gives negative points — but you must still clear it to win. | Medium |
| 15 | **🤝 Symbiosis** | Two specific colors, when matched adjacent to each other (not same match), both score bonus points. | Medium |

**Hackathon MVP:** ship mutations **1–8** (8 mutations = 8 days of unique gameplay minimum). Rest post-hackathon.
*(Build plan refines this further: P4 starts with Fog, Gravity, Time Bomb; P10 adds 5 more — see 10-build-plan.md.)*

---

## 6. Scoring system

```
Base match (3 tiles):     100 points
Extended match (4 tiles): 250 points
Extended match (5 tiles): 500 points
Combo (match within 1 move of another): 1.5× multiplier
Bullseye tile bonus:      3× on that match
Time Bomb defused:        +150 bonus
Poison match:             -75 points
Moves remaining bonus:    +20 per unused move
```

**Daily leaderboard** = sorted set in Redis. Everyone plays the same board (same seed), so it's pure skill.

---

## 7. What makes DRIFT different from every other puzzle

| Regular puzzle game | DRIFT |
|---------------------|-------|
| Same rules forever | Rules change daily |
| Developer decides difficulty | Community decides difficulty |
| Play alone | Play the same board as everyone, then vote together |
| Content runs out | Content is infinite (community-generated evolution) |
| No reason to come back | "What did the game become?" is a daily hook |
| Could live anywhere | Voting = Reddit's core. **This can ONLY live on Reddit.** |
