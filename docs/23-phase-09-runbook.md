# Phase 9 — Voting System (UI + API + Tallying) Runbook

> Executed: 2026-12-08 · app version **0.0.5** · spec = user's Phase 9 deep dive (§9.1–9.6 + exit checklist).
> Suite: tsc 0 · lint 0 · engine 102 ✓ · mutations 68 ✓ · **ui 203/203** · **routes 260/260** · build 0.

## What shipped

### Server (§9.1 + §9.6)

- **`computeVoteOptions(redis, dayNumber, seed)`** in `gameService` — pure function of *(history, active, seed)*:
  - **Rule 1** exclusion: active mutations NEVER enter a normal ballot (never relaxed).
  - **Rule 2** cooldown: `history` last 14 entries, `action === 'removed' && dayNumber - entry.day <= 2` → excluded.
  - **Rule 3** relaxation: if `pool < 3`, cooldown mutations drop first (only after Rule 1/2).
  - **Extinction**: `day % 7 === 0 && active.length > 0` → `pickN(active, 3)`; 1–2 active → show only those; **0 active → converts to a normal add-day**.
  - Same seed + same state ⇒ identical options (determinism tested).
- **Ballot storage**: `DayConfig.voteOptions` (init payload) **and** Redis `dayVoteOptsKey` (vote-time validation), both from one source. TTL 691_200s (8 days).
- **Day-1**: `initializeDay1` now persists `activeMutationsKey` (submission hardcode) + history `[]` **before** computing the ballot → Rule 1 excludes the forced triple; ballot = `pickN(remaining 5, 3)`.

**Vote route guard order (exact, §9.6):**
1. `401` unauthenticated → 2. body/`dayNumber` non-integer → `400`; `< today` → **`410` "Voting for Day N has closed"**; `> today` → `400` "Invalid day number" → 3. unknown `mutationId` (in-memory) → `400` → 4. ballot key missing/unparseable → **`410` "Voting options not available"**; id ∉ ballot → `400` → 5. extinction config && id ∉ `activeMutationsKey` → `400` → 6. `!hasPlayedToday` → `403` "You must complete today's puzzle before voting" → 7. **atomic claim `hSetNX(dayVotedKey, username, '1') === 0` → `409`** → then `castVote` (hIncrBy + choices hash + TTLs).

- **`dayVoteChoicesKey(n)`** HASH `username → mutationId`, TTL 8d — written in `castVote`; read by `getVoteChoice`.
- **`/api/init`**: adds `userVotedFor` + `voteTallies` **only when `hasVotedToday`** (never leak counts pre-vote).
- **`GET /api/vote-tallies?day=`**: `{ dayNumber, tallies, totalVotes }` — `403` until the caller has voted.
- Error bodies remain the Phase 4 shape `{error, code, field?}` (D-note below).

### Client (§9.2–9.5)

- **`MutationVote`** — scroll-down section of the Results panel (below `<hr>`), state machine:
  `LOCKED_NO_PLAY → PENDING → CONFIRMING → SUBMITTING → VOTED`, mount→`ALREADY_VOTED` when `hasVotedToday`, `ERROR → PENDING` via **Try again**.
  - Section header: `Vote for Day {N+1}` / `Extinction Event — Day {N}`.
  - Live-mutation context line on normal days; LOCKED copy **"Complete today's puzzle to unlock voting 🔒"**.
  - 10s auto-cancel timer (async callback only — lint `set-state-in-effect` clean).
  - 410 → fatal `Today's vote has ended…` (no retry); 409 → recover to ALREADY_VOTED + refetch.
- **`VoteCard`** — accent bar, emoji, name + difficulty dots (hidden on extinction), 2-line clamped desc; **inline confirmation inside the card** (150ms max-height expand; Cancel ghost + Confirm filled; other cards `opacity .4 + pointer-events none` during confirm — implemented via `vote-card-dimmed`); VOTED card = 15% tint + full opacity + `✓ Your vote` (`🗑️ Your vote` on extinction); others receded; `🏆 ▲ Leading` badge (suppressed on ties).
- **`VoteBar`** — rendered ONLY after voting (anchoring guard: markup absent pre-vote); fill `min-width:4px`; 600ms `scaleX` grow with **inline `animation-delay` 0/100/200ms per card**; pct label right of track with **1 decimal** (`toFixed(1)`); `(N votes)` hidden under 15%; 🏆/🗑️ lead glyph; snapshot + **⟳ Refresh tallies** (re-animates) — no auto-refresh.
- **`ExtinctionHeader`** — crimson `#1A0A0A→#2D1010` / border `#8B1A1A`, `💀 🧬 💀`, `EXTINCTION EVENT` `#FF4444`, flicker 1→0.85→1 ×3 (reduced-motion off); cards switch to `#CC2200` danger accent + `🗑️ {Name}` + `" — Remove this mutation?"` + confirm `"Remove {Name} from DRIFT forever?"` + `"(It may return in a future vote)"`.
- **Percentages**: `computeTallyViews` = `count/total*100` round 1dp; `total 0 → 0.0%`; all-equal → **`Tied` chip** + no leading badge; total line `{N} players have voted today • {M} have played`.
- **App**: old vote overlay/sheet/panel + `preVoteOptions/handleVote` removed; `handleVoteSuccess` adopts tallies + `userVotedFor` into init state; Results CTA now `scrollIntoView({behavior:'smooth'})` to the section.

## Deviations (D-notes)

- **D1 — Error body shape**: spec's `{success:false, error, data}` replaced with the project-wide `{error, code, field?}` (Phase 4 contract, consistent across all routes). Status codes/order match the spec exactly.
- **D2 — Atomic guard**: platform `@devvit/redis` has **no SET commands**; used **`hSetNX`** (0/1 first-writer-wins) for the double-vote claim — same atomicity as the spec's `sAdd` fallback; `castVote` itself no longer marks voted (route does).
- **D3 — Tally endpoint gating**: `GET /api/vote-tallies` returns `403` to non-voters — this is the primary defense against pre-vote count leakage; the client simply never fetches it before voting (defence in depth).
- **D4 — 409 recovery**: on a lost race the client recovers by fetching tallies + the stored choice instead of a full `fetchInit` round-trip (equivalent data, one less request).
- **D5 — `hasVotedToday` naming**: `hasVotedYesterday` folded into `hasVotedToday` (today = the day being voted on).
- **D6 — Error message mapping**: locked pre-check stays client-side (`LOCKED_NO_PLAY` overlay, no request); server 403 text is the spec's "You must complete today's puzzle before voting".
- **D7 — ui-verify harness**: components under test import `@devvit/web/client`; added `--alias` to `src/client/__tests__/mock-devvit-client.ts` (test double for `context`).
- **D8 — VoteBar structure**: bar markup (track/fill inline, meta siblings) pre-existed from the earlier scaffolding pass; CSS + tests were aligned to it (fill `is-revealing` class, inline `animation-delay`), spec behavior unchanged.
- **D9 — `userVotedFor` fallback**: returning voters from before this deploy lack the choices row → client shows "checking your selection…" + one tally refetch (no crash, no fake highlight).

## Exit checklist (from the spec)

| # | Item | Status |
|---|------|--------|
| 1 | Counts never leak pre-vote (init + gated endpoint) | ✅ routes S13 assertions |
| 2 | Double-vote race atomic (hSetNX 0→409) | ✅ tested incl. no double count |
| 3 | Extinction color overrides mutation color | ✅ `vote-card-extinction` CSS |
| 4 | `userVotedFor` missing → graceful fallback | ✅ D9 + test |
| 5 | Only OTHER cards disabled during confirm | ✅ `vote-card-dimmed` on non-selected |
| 6 | Per-bar stagger 0/100/200 (not simultaneous) | ✅ inline delay tested |
| 7 | Day-1 ballot generated (deterministic, excludes forced triple) | ✅ routes S13 |
| 8 | Ballot key helpers used everywhere (no raw strings) | ✅ `dayVoteChoicesKey` |
| 9 | Guard order exact (410 vs 400 vs 403 vs 409) | ✅ route order tested |
| 10 | Rule 1 never relaxed / Rule 2 cooldown / Rule 3 relax | ✅ S13 incl. 4-active pool case |

## Phase 10 preview (not built)

Scheduler handler on `daily-advance`: read winner = argmax of `dayVoteTalliesKey(day)` → `lPush(mutationHistoryKey, add/removal entry)` + `lRem`/update `activeMutationsKey`; **0 votes → logged no-op**; recompute ballot for `day+1` (TTL 8d) + `setDayConfig`; streak rollover. The vote section itself is complete and stays as-is.

## Playtest

`playtest-638667b6` → **v0.0.5** on r/drift_v2_dev2 (:5678). Day-1 has the submission hardcode triple + a Rule-1-valid ballot (3 of the remaining 5). **Browser checklist:** vote CTA scrolls to section → confirm inline → bars animate → refresh re-animates → voted card highlighted → returning visit shows bars instantly.

**TEMPORARY for submission (unchanged):** `initializeDay1` forces `['fog','gravity','timebomb']` + routes Day-1 assertion — restore `[]` before release (runbook 21 §3 / 22 §3 / this file §exit).
