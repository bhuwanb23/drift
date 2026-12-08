# 10 — Build Priority Plan (Blueprint v1)

> **Status: OVERVIEW — subject to change.** Exact build order and time estimates from the blueprint. **Coding has not started** — this is the plan for when the green light is given.
>
> **→ Now superseded in detail by the 13-phase Master Plan ([11-master-plan-overview.md](11-master-plan-overview.md) + 12–14).** This doc remains the compressed P0–P10 MVP view; when the two disagree, the Master Plan wins until revised (consistency flags: 11 §5).

---

## Priority order

| Priority | What | Time est. | Why first |
|----------|------|-----------|-----------|
| **P0** | `devvit.json` + server scaffold + `/api/init` route | 30 min | Nothing works without this |
| **P1** | BoardGenerator + SeededRandom + basic Grid render | 1 hr | The game must display |
| **P2** | Swap mechanic + match detection + scoring | 1.5 hr | The game must be playable |
| **P3** | Score submission + leaderboard (Redis sorted set) | 45 min | Judges need to see scores work |
| **P4** | Mutation system (interface + MutationRunner + 3 mutations: Fog, Gravity, Time Bomb) | 1.5 hr | This is the WOW factor |
| **P5** | Vote UI + vote API + vote tallying | 1 hr | This is what makes it DRIFT |
| **P6** | Daily scheduler (midnight cron: tally, mutate, new post) | 45 min | Proves the daily loop works |
| **P7** | Splash screen (inline preview) + `requestExpandedMode` | 30 min | Feed preview matters for UX |
| **P8** | DNA strand visualization | 45 min | Visual polish, the "wow" cherry |
| **P9** | Streak tracking + Tutorial | 30 min | Polish points from judges |
| **P10** | Remaining mutations (5 more to reach 8 total) | 1 hr | More variety |

---

## MVP definition

> **MVP = P0 through P6 ≈ 6 hours of focused work.**
> That yields a fully playable, votable, evolving game.

- **P0–P3** = playable daily puzzle with leaderboard ( viability gate )
- **P4–P5** = the DRIFT identity (mutations + community vote)
- **P6** = the daily loop (scheduler proving "Daily Content" criterion)

P7–P10 are polish/variance layered on top for the judging criteria (UX, DNA wow, streaks, mutation depth).

---

## Sequencing notes

- Each priority builds on the previous — do not parallelize P0–P6 out of order.
- The mutation count story is consistent across docs: **MVP library = 8** (P4 ships 3, P10 adds 5); full library of 15 is post-hackathon (see 07-game-design-spec.md §5).
- Before P0: confirm template choice (`npm create devvit@latest --template=react`) and restructure per 09-architecture.md §1.
- This plan assumes the blueprint holds; **if details change (user note: they will), re-estimate and re-order here.**
