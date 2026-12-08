# 14 — Master Plan: Phases 9–13 (Democracy → Ship)

> **Status: OVERVIEW v1 — subject to change.** Sub-phase detail for Phases 9–13. Overview + critical path: [11-master-plan-overview.md](11-master-plan-overview.md).

---

## PHASE 9: Voting System (UI + API + Tallying)
> *The democracy layer. What makes DRIFT evolve.*

| Sub-phase | What exactly | Deliverable |
|-----------|--------------|-------------|
| **9.1** | Build vote option selection (server) — when a new day is created, pick 3 mutations that are: (a) not currently active, (b) not the most recently removed, (c) random from remaining pool. On extinction days (`day % 7 === 0`), options = currently active mutations (vote to remove) | Inside `gameService.ts` |
| **9.2** | Build `<MutationVote />` — after Results. 3 option cards: emoji, name, 1-line description, current vote % bar. Tap → cast vote (with confirmation). After voting: card highlighted, vote locked | `client/components/MutationVote.tsx` |
| **9.3** | Build vote percentage display — after casting, show distribution; update initial render from tallies in `/api/vote` response | Inside MutationVote.tsx |
| **9.4** | Build extinction day UI variant — header: "🧬 EXTINCTION EVENT — Vote to REMOVE a mutation." Cards show active mutations; red/dramatic visuals instead of green/positive | Inside MutationVote.tsx |
| **9.5** | Build "already voted" state — on return: their vote highlighted + current tallies; no re-voting | Inside MutationVote.tsx |
| **9.6** | Build vote guard rails (server) — prevent: voting without playing first, voting for a mutation not in today's options, voting on a day that has already ended | Inside `/api/vote` route |

### Phase 9 exit criteria
- [ ] 3 mutation options display after game completion
- [ ] Player can cast exactly one vote
- [ ] Vote percentages update after casting
- [ ] Extinction day shows "remove" variant with red styling
- [ ] Server rejects: double votes, non-option mutations, vote-without-play
- [ ] Already-voted state renders correctly on revisit

---

## PHASE 10: Daily Automation (Scheduler + Auto-Post)
> *The heartbeat. This makes DRIFT alive without manual intervention.*

| Sub-phase | What exactly | Deliverable |
|-----------|--------------|-------------|
| **10.1** | Build scheduler handler — `POST /internal/scheduler/daily-advance`. Most critical server function. Steps: (1) read current day, (2) tally votes, (3) determine winner, (4) extinction → remove from active list, else → add, (5) append DNA history, (6) increment day, (7) generate new seed, (8) pick 3 new vote options, (9) write new day config, (10) create new Reddit post | `server/routes/scheduler.ts` |
| **10.2** | Build auto-post creation — after advancing: `reddit.submitCustomPost()` with title = `"🧬 DRIFT — Day {N} | Mutations: {emoji list}"`, body/metadata = day number | Inside scheduler.ts |
| **10.3** | Build evolution comment — after new post: comment on YESTERDAY's post: "🧬 The game has evolved! {emoji} {MutationName} has been [added/removed]. Play Day {N} → [link]" | Inside scheduler.ts |
| **10.4** | Build Day 1 initialization — `on-app-install`: set `drift:day = 1`, Day 1 config (no mutations, base seed = hash of install date, maxMoves = 15, gridSize = 5, isExtinction = false), pick 3 initial vote options, create first post | `server/routes/triggers.ts` |
| **10.5** | Handle edge cases — nobody votes? → random selection from options. Pool exhausted? → allow re-adding previously removed mutations. Scheduler fails mid-run? → idempotent operations (check if day already advanced) | Inside scheduler.ts |
| **10.6** | Build manual advance (dev tool) — mod menu item "Force advance day" for testing. Same logic as scheduler, immediately. **Only for dev/testing — remove/keep hidden before submission** | Inside menu.ts |

### Phase 10 exit criteria
- [ ] Scheduler runs and advances the day correctly
- [ ] New post auto-creates with correct title and metadata
- [ ] Yesterday's post gets an evolution comment
- [ ] Day 1 initializes correctly on app install
- [ ] Zero-vote edge case handled
- [ ] Manual advance works for testing
- [ ] Operations are idempotent (safe to run twice)

---

## PHASE 11: DNA Strand, Streak, Onboarding & Results Screen
> *The personality layer. What makes DRIFT feel alive and memorable.*

| Sub-phase | What exactly | Deliverable |
|-----------|--------------|-------------|
| **11.1** | Build `<DNAStrand />` — horizontal scrollable timeline. Each node = circle with mutation emoji. Green nodes = added, red = removed; connected by double-helix-style line; current day highlighted/pulsing | `client/components/DNAStrand.tsx` |
| **11.2** | Build DNA data fetching — on Results mount (or tap "View DNA"): fetch `/api/dna`, parse history, render nodes left-to-right (Day 1 → today) | Inside DNAStrand.tsx |
| **11.3** | Build `<Tutorial />` — first-time onboarding, 3 tap-through screens: (1) "Welcome to DRIFT. It's a puzzle that evolves." (2) "Match 3+ tiles. Use your moves wisely." (3) "After playing, vote on tomorrow's mutation. The game changes every day." Simple illustration per screen; **skip button always visible** | `client/components/Tutorial.tsx` |
| **11.4** | Build first-time detection — after init: if `playerState.totalGames === 0`, show Tutorial before game; set flag after completing so it never shows again | Inside `<App />` |
| **11.5** | Build mutation info tooltips — tap any active mutation pill in header → brief tooltip explaining it. Dismiss on tap outside. Helps returning players who forgot, and new players on Day 15 facing 6+ mutations | Inside `<Header />` |
| **11.6** | Build "today's mutations" intro — before first move (after tutorial): ~2s animation introducing active mutations; each emoji flies in with name; NEW mutation (added today) gets "✨ NEW" badge. Builds anticipation | `client/components/MutationIntro.tsx` |

### Phase 11 exit criteria
- [ ] DNA strand renders correctly with full history
- [ ] Scroll works on DNA strand for long histories
- [ ] Tutorial shows only on first play, never again
- [ ] Tutorial is skippable
- [ ] Mutation tooltips work during gameplay
- [ ] Mutation intro animation plays before game start
- [ ] New mutations are highlighted

---

## PHASE 12: Polish, Animation, Edge Cases & Remaining Mutations
> *The difference between "it works" and "judges love it."*

| Sub-phase | What exactly | Deliverable |
|-----------|--------------|-------------|
| **12.1** | Tile swap animation — smooth 200ms CSS transition; `transform: translate()` for GPU acceleration | CSS + Tile.tsx |
| **12.2** | Match clear animation — scale-up 1.2× → pop/burst particle → fade out (150ms); CSS `@keyframes` | CSS + Tile.tsx |
| **12.3** | Tile fall animation — ease-in (accelerating like gravity), ~200ms, staggered by row distance | CSS + Grid.tsx |
| **12.4** | Score pop animation — floating "+100" rises and fades from match location | `client/components/ScorePopup.tsx` |
| **12.5** | Combo indicator — cascades show "COMBO ×2!", "COMBO ×3!" with increasing intensity (larger, brighter, screen pulse) | `client/components/ComboIndicator.tsx` |
| **12.6** | Build Mutation #4 **🪞 Mirror** — `onMoveEnd`: every 4th move flip board horizontally; brief card-flip 3D CSS animation | `client/mutations/mirror.ts` |
| **12.7** | Build Mutation #5 **🌀 Vortex** — `onMoveEnd`: center tile (2,2) pulls orthogonally adjacent tiles one step inward; tiles pushed off opposite edges wrap around; spiral particle effect around center | `client/mutations/vortex.ts` |
| **12.8** | Build Mutation #6 **🔒 Frozen** — `onBoardGenerated`: 2 random tiles `frozen=true`. Cannot be swapped (selection rejected with shake animation). CAN be matched if adjacent tiles form a match including them | `client/mutations/frozen.ts` |
| **12.9** | Build Mutation #7 **🦠 Contagion** — `onMatch`: tiles orthogonally adjacent to matched tiles change to matched color; color "bleeds" outward with ripple animation | `client/mutations/contagion.ts` |
| **12.10** | Build Mutation #8 **🎯 Bullseye** — `onBoardGenerated`: 1 random tile `bullseye=true`. If part of a match → match score ×3. Glowing target overlay; after matched, new bullseye appears on random tile | `client/mutations/bullseye.ts` |
| **12.11** | Sound effects — optional but impactful: tap (soft click), swap (whoosh), match (pop), cascade (chime), bomb tick, explosion, game over fanfare. Web Audio API or small mp3s. **INCLUDE A MUTE BUTTON** | `client/utils/audio.ts` |
| **12.12** | Dark/light mode — detect Reddit theme preference; adjust tile colors, backgrounds, text; test both | CSS variables |
| **12.13** | Edge: empty mutation pool — all active + none available to vote → force extinction event | Server logic |
| **12.14** | Edge: board with no valid moves at start — after mutations, zero valid swaps → regenerate with different seed modifier | Engine logic |
| **12.15** | Edge: slow API — loading spinners for init/score/vote; 10s timeout → error + retry button | Client UX |
| **12.16** | Edge: player closes mid-game — client-side until submission; reopen → can play again (not in "played" set yet). By design: only completed games count | Verify only, no change |
| **12.17** | Performance — React app **< 2MB bundle**; lazy-load DNA strand + leaderboard; 25 tiles is trivial for React | Bundle optimization |

### Phase 12 exit criteria
- [ ] All 8 mutations work individually and in combination
- [ ] Animations are smooth (60fps) and not jarring
- [ ] All edge cases handled gracefully
- [ ] App works in both dark and light Reddit themes
- [ ] Bundle size reasonable (<2MB)
- [ ] No console errors or warnings

---

## PHASE 13: Testing, Submission Prep & Deploy
> *The finish line. Everything must be bulletproof for judges.*

| Sub-phase | What exactly | Deliverable |
|-----------|--------------|-------------|
| **13.1** | Create test subreddit — new **public** sub (e.g. r/DriftGameTest) with **<200 members**; settings allow custom posts | Live subreddit |
| **13.2** | Upload app — `devvit upload`. **Do NOT publish.** Verify success. Note app listing URL (`developers.reddit.com/apps/drift-game`) | Uploaded app |
| **13.3** | Install app on test subreddit — via Devvit CLI or developer portal; verify it appears in installed apps | App installed |
| **13.4** | Trigger Day 1 — verify on-install trigger creates Day 1 config; else manually trigger via mod menu | Day 1 initialized |
| **13.5** | Create demo post — mod menu "Post today's DRIFT". **This URL is what judges evaluate** | Live demo post |
| **13.6** | Playtest full flow (fresh user) — splash → expand → tutorial → play → score → results → vote → DNA renders | Full flow works |
| **13.7** | Playtest returning user — reopen: "already played" state + results + leaderboard; if not voted → vote; if voted → DNA + "come back tomorrow" | Returning state works |
| **13.8** | Playtest day advance — "Force advance day" → Day 2: winning mutation added, new post created, Day 2 game includes new mutation | Day advance works |
| **13.9** | Playtest extinction — advance to Day 7 (or force extinction mode): extinction UI shows, removing works, Day 8 lacks removed mutation | Extinction works |
| **13.10** | Playtest mobile — Reddit mobile app / mobile web: touch-friendly, grid sized right, no overflow/scroll issues | Mobile works |
| **13.11** | Playtest second account — separate player state, both on leaderboard, vote tallies correct | Multi-player works |
| **13.12** | Write `README.md` (project root) — (1) title + one-liner, (2) how to play (3 bullets), (3) what's unique (evolution), (4) how mutations work, (5) mutations shipped, (6) technical notes, (7) future plans | `README.md` |
| **13.13** | Prepare Devpost submission — (a) project name "DRIFT — The Game That Evolves", (b) tagline, (c) description (features, how it works, what's Reddit-y, tech), (d) app listing link, (e) demo post link, (f) test subreddit link, (g) optional GitHub repo | Devpost draft saved |
| **13.14** | Record demo video (optional, **<1 minute**) — full playthrough: splash → play → results → vote → DNA; minimal text overlay; upload **unlisted** YouTube; add to Devpost | Demo video uploaded |
| **13.15** | Final upload — after all fixes, `devvit upload` final version; verify demo post still works | Final version live |
| **13.16** | Submit on Devpost — before **Dec 8, 2026 6:00pm PST** (= Dec 9, 7:30am IST). Verify confirmation; screenshot it | ✅ **SUBMITTED** |

### Phase 13 exit criteria
- [ ] Demo post is live and playable by judges
- [ ] App listing URL is valid
- [ ] Test subreddit is public with <200 members
- [ ] README.md exists in project root
- [ ] Devpost submission complete with all required fields
- [ ] App is NOT published (uploaded only)
- [ ] Demo video uploaded (if time permits)
- [ ] Submission confirmed before deadline
