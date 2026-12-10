# DRIFT — Runbook 22: Phase 8 (Scoring, Leaderboard & Player Systems)

**Status:** ✅ COMPLETE — 2026-12-08
**Suites:** tsc 0 · lint 0 · engine **102/102** · mutations **68/68** · ui-verify **154/154** (was 78) · routes-verify **218/218** (was 200) · build 0
**Playtest:** **v0.0.4.2** — Results ceremony live; Day-1 forced mutation triple still active (runbook 21 §3 removal still pending)

---

## 1. What shipped

### 1.1 Results ceremony (§8.1/§8.2)
- `components/Results.tsx` — full-screen overlay sliding up over the dimmed final board (`.app-shell:has(.results-overlay) .game-zone { opacity:.3; blur(4px) }`, panel 78% height). Layout: score hero → rank line → tier message → breakdown accordion → stat row → streak → share → leaderboard preview → vote CTA.
- **Sequential reveal** — pure CSS `animation-delay` inline per element (200/600/800/900/1000/1200/1400/1500/1600ms); `prefers-reduced-motion` zeroes delays + forces final state.
- `hooks/useCountUp.ts` — RAF count-up, **ease-out-cubic** (`1−(1−t)³`), elapsed from the RAF timestamp (pitfall handled), duration `clamp(800, 800+(score/100)×20, 1500)` (exported `countUpDuration` + `easeOutCubic` for tests), comma display + `tabular-nums` + `min-width`. SSR/reduced-motion → target immediately. **Tick sound skipped** (spec-optional polish).
- **Rank logic** (exported pure fns, fully tested): `percentileOf` (NaN-guarded), `tierForPercentile` (all 8 tiers + literal `Top {100−pct+1}%` formula), `formatCount` (1,234 / 12.0k), `ordinalSuffix` (11/12/13), `rankEmoji`.
- Edge cases: **rank 1** → gold `🥇 #1 TODAY` banner + 12-bit CSS confetti (rotate+translateX, 800ms); **total 1** → "First player today!"; **total <10** → "Early player — {rank} of {total} so far." with tier + Top% suppressed.
- `components/ScoreBreakdown.tsx` — collapsed-by-default accordion (`max-height 0→320px`, 200ms ease-out), rows fade in with 30ms stagger, penalty red / bonus green / total bold; dev `console.assert` when `total !== score`.
- Stat row: `⚡ {used} / {max}` · `✨ {matches}` · `🔗 ×{combo}` (— muted at 0, warm at ≥3).

### 1.2 Leaderboard (§8.3)
- `components/Leaderboard.tsx` — split into `<LeaderboardRows>` (pure, SSR-testable) + `<Leaderboard>` container (fetch **on mount only** + manual ⟳ refresh with spinner; abortable).
- Rows: 44px, circular 28px rank badges (gold/silver/bronze/muted), username ellipsis at 18 chars, 80px tabular score; player row `YOU` + accent 15% bg + 3px left border; `⋯` gap row (20px) whenever the player falls outside the shown window (top-10 full / top-3 preview); skeleton loading; empty state ("Be the first to play Day N!").
- Results integration: collapsed preview (top 3 + gap + player) + "See full leaderboard ▸" → bottom sheet with full list + drag-handle close (tap; see D8).

### 1.3 Streak (§8.4/§8.5)
- `services/streakService.ts` expanded: `updateStreak` → `{newStreak, lastPlayedDay, isNewMilestone, milestoneValue}`; `STREAK_MILESTONES = [3,5,7,10,14,25,30,50,100]` (constants); **`highestStreak`** written via `max(highest, current, new)` (repairs legacy hashes — a stored streak-15 with no highest field is never rewritten down to 1 by a reset).
- **`effectiveStreak()`** — `/api/init` now returns the read-only derivation (missed day → 0 even when stored is 15); **init never writes** the stored streak (only submit does) — asserted in S12.
- `PlayerState` += `highestStreak` (shared-types amendment; parsePlayer + submit re-read flow it).
- `components/Streak.tsx` — `<StreakChip>` (0 → null, 1 grey, 3+ orange, 7+ gradient, title `"{N} day streak — keep it going!"`) now used by **Header and Splash**; full `<Streak>`: mode 1 standard, mode 2 gradient+glow (5–14), mode 3 milestone (bounce `0.8→1.1→1.0`, 2.5rem flame, uppercase title, badge+flavor table, 8-particle 🔥 burst 600ms), broken state `💔 Streak reset — was {N} days` + "Play tomorrow…".
- Milestone celebration gated on **fresh play** (`isReadOnly === false`) — a returning visitor re-reading results never re-celebrates (truthful numbers, §8.5).

### 1.4 Share (§8.6)
- `utils/share.ts` — pure `generateShareText(...)`: headline `🧬 DRIFT Day N — {score}pts ({emoji} #{rank})`, secondary `Top X% · 🔥N day streak` (streak omitted at 0; percentile omitted under 5 players), mutation emoji line (or `Mutations: none (Day 1)`), **5×3 move grid** (🟩 match / ⬛ used-no-match-or-invalid / ⬜ unused; omitted when history is null), closing hook with postUrl/subreddit fallback. Length guard ≤ `SHARE_MAX_LENGTH` (280) trimming in spec order: closing → grid → mutation line abbreviates; score/rank never touched.
- Copy chain: `navigator.share` (AbortError = silent success) → `clipboard.writeText` → `execCommand` → **manual modal** (auto-selected textarea + "Long press → Copy All"). Button flips to `✓ Copied!` (3s), toast `Copied!`/`Shared!` at bottom (2s, above the CTA).

### 1.5 App wiring
- `useGame`/`GameScreen`/`App`: `onGameOver(result, moveHistory)` — history captured for the share grid.
- Fresh session: **GameScreen stays mounted under the Results overlay** (final board visible, dimmed). Returning visitor: Results over shell (no board).
- Vote CTA → `overlay: 'vote'` bottom sheet (existing votePanel); after vote → phase `VOTED` → Results shows `Vote counted 🗳️` chip (CTA hidden). Leaderboard overlay now renders the real `<Leaderboard variant="full">` (placeholder count sheet removed).
- `shareText` = `useMemo(generateShareText…)` in App (server `SubmitScoreResponse.shareText` kept for the Phase 4 contract/tests).
- `postUrl` built from `context.postId` (`https://www.reddit.com/comments/{id}`), fallback `r/{subredditName}` (D2).

## 2. Deviations (D-series, Phase 8)

| # | Spec | Reality | Why |
|---|------|---------|-----|
| D1 | Server generates `shareText` in the results flow | Rich text generated **client-side** (`utils/share.ts`); server field kept as Phase 4 contract | The move grid needs `moveHistory`, which never leaves the engine (SubmitScoreRequest has no history field). |
| D2 | `postUrl` returned in `InitResponse` | Client builds it from Devvit `context.postId` | No server post-URL storage exists; context is authoritative. |
| D3 | `Results` props: `onSharePress`, `activeMutations` | `shareText` prop (precomputed) instead; `activeMutations` folded into share generation | Button state (Copied!/toast/modal) must live where the text is used; mutation emojis already appear in the share line. |
| D4 | Rank line shows ordinal (`1st`, `21st`…) per checklist, but example says `#42, not #42nd` | Example followed: `#42 of 1,203 • Top 3%`; `ordinalSuffix` implemented + unit-tested | Spec self-conflict; exact rank reads better at a glance. |
| D5 | Tier message `Top {100−percentile+1}%` | Kept literally (pct 97 → "Top 4%") while share uses rank-based `Top 2%` | Both formulas are spec'd from different sections (results line vs server share semantics) — each honored where specified. |
| D6 | Accordion `max-height: 0 → none` | `0 → 320px` (200ms ease-out) | `none` cannot transition. |
| D7 | Streak persistence note | Celebration gated on `!isReadOnly`; init effective-streak read-only | "The numbers must be truthful" — no re-celebration or stored-streak writes on view. |
| D8 | Bottom sheet dismissed by drag-down or handle tap | Handle tap + backdrop tap implemented; **drag-down gesture deferred** | MVP parity: both dismiss paths work; gesture is polish (flag if wanted). |
| D9 | `rank===1` banner replaces rank line | Banner + "First player today!" can co-both when total=1 | Both edge cases apply simultaneously; showing both is honest. |
| D10 | Toast "Copied!" on share success | Clipboard/fallback → "Copied!"; native → "Shared!"; manual → modal only | "Copied!" is wrong after a native sheet. |
| D11 | Tick sound during count-up | Skipped | Explicitly optional in §8.1. |

## 3. ⚠️ Still temporary (carried from Phase 7 — remove before final submission)

1. `gameService.initializeDay1` forces `activeMutations: ['fog', 'gravity', 'timebomb']`.
2. routes-verify Day-1 assertion expects the triple.
(Restore `[]` + `=== '[]'`, rebuild, redeploy, **uninstall+install**, restart playtest.)

## 4. Pitfalls handled

- **Stale streak on results**: Results reads `init.playerState`, which submit replaces with `updatedPlayerState` (spec pitfall) — never the pre-game init value.
- **Percentile NaN**: guarded (`total <= 0 → 0`).
- **`highestStreak` legacy rewrite**: `max(highest, current, new)` prevents a reset from clobbering an implicit lifetime best.
- **init must not write**: effective streak derived read-only; S12 asserts stored value unchanged after init.
- **RAF drift**: elapsed from timestamp arg, not `Date.now()`; ref-free closure (react-hooks/refs clean).
- **Reveal invisibility under reduced motion**: media rule zeroes inline `animation-delay` + forces opacity 1 (otherwise 1.6s of invisible content).
- **SSR count-up**: no RAF → hook derives target directly → tests assert `1,190` in markup.
- **Emoji regex**: `/[🟩⬛⬜]{5}/u` needs the `u` flag (no-misleading-character-class + correct matching).
- **Vote sheet TDZ**: `votePanel` referenced by `overlaySheet` — definitions ordered votePanel → overlaySheet.

## 5. Test coverage vs exit checklist

- **ui-verify 154/154** covers: count-up math/duration/easing, ordinal/emoji/percentile/tier boundaries, Results render (score, rank line, tier, stats, delays, collapsed accordion, vote CTA/voted), rank-1 banner + 12 confetti, early-player + first-player edges, breakdown receipt rows, streak chip tiers + 3 full modes + broken + read-only no-recelebrate, leaderboard rows/badges/truncation/gap/YOU/skeleton/empty/preview, share format (headline, Top%, mutations, grid cells, closing, ≤280, zero-streak omission, <5-player omission, null history, 7-mutation extreme).
- **routes-verify 218/218** covers: milestone detection, highestStreak write/preserve, effectiveStreak derivation, init same-day/lapsed/no-write, submit `highestStreak`.
- **Browser-only** (below): count-up smoothness, sheet slide-up, refresh spinner, native share sheet, toast placement, blur-under-overlay, reduced-motion live pass.

## 6. Browser checklist (user)

Playtest: `https://www.reddit.com/r/drift_v2_dev2/?playtest=drift-v2` (**v0.0.4.2**)

1. Finish a game → Results slides up over the blurred final board; elements reveal in sequence (score counts up, then rank, tier, stats, streak, share, vote last).
2. Expand **Score breakdown** → rows stagger in; penalty red, total bold; total equals score.
3. Streak: chip in header (tier colors); on results shows your streak; (milestone only when hitting 3/5/7… on a fresh play).
4. **Share Result** → on mobile the native sheet may open; otherwise `Copied!` toast + button ✓ for 3s. Paste somewhere to verify format (headline, Top%, mutations, 5×3 grid, link).
5. **See full leaderboard** → bottom sheet: medals, YOU row (after your rank → gap row), ⟳ refresh spins. Play with <10 players to see "Early player".
6. **Vote for tomorrow's mutation →** opens vote sheet; vote → back on results shows `Vote counted 🗳️` (CTA gone).
7. Re-open the game after playing (read-only): results show without ceremony-replay of streak milestones; board not shown beneath.
8. Reduced motion: everything appears instantly, fully playable.

## 7. Suite commands

```bash
npm run test:types && npm run lint
node_modules/.bin/esbuild src/client/engine/__tests__/engine-verify.ts --bundle --platform=node --format=cjs --tsconfig=tools/tsconfig.base.json --outfile=/tmp/engine-verify.cjs && node /tmp/engine-verify.cjs
node_modules/.bin/esbuild src/client/engine/__tests__/mutations-verify.ts --bundle --platform=node --format=cjs --tsconfig=tools/tsconfig.base.json --outfile=/tmp/mutations-verify.cjs && node /tmp/mutations-verify.cjs
node_modules/.bin/esbuild src/client/__tests__/ui-verify.tsx --bundle --platform=node --format=cjs --jsx=automatic --tsconfig=tools/tsconfig.base.json --outfile=/tmp/ui-verify.cjs && node /tmp/ui-verify.cjs
node_modules/.bin/esbuild src/server/__tests__/routes-verify.ts --bundle --platform=node --format=cjs --tsconfig=tools/tsconfig.base.json --alias:@devvit/web/server=./src/server/__tests__/mock-devvit.ts --outfile=/tmp/routes-verify.cjs && node /tmp/routes-verify.cjs
```

## 8. Next

**Phase 9** — Voting System (UI + API + Tallying). Awaiting GO.
