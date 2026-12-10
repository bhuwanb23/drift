# DRIFT — Runbook 25 · Phase 11 (DNA Strand, Tutorial & Mutation Intro)

> User phase spec: *"Deep dive — Phase 11: DNA Strand, Streak, Onboarding & Results Screen"*
> (11.1 DNAStrand visual + auto-scroll, 11.2 self-fetching API, 11.3 Tutorial 3 screens,
> 11.4 first-time detection, 11.5 Header mutation tooltips, 11.6 MutationIntro).
> Executed 2026-12-10. Suite: **tsc 0 · lint 0 · engine 102 · mutations 68 ·
> ui 262 (203 + 59 new) · routes 349 (348 + 1)** · build 0 · **deploy v0.0.8 installed** ·
> playtest **v0.0.8.2** (`drift-playtest-e59aaf40`).

---

## What shipped

| Area | File(s) | Summary |
|---|---|---|
| DNA strand | `client/components/DNAStrand.tsx` | Self-fetching wrapper + pure `DNAStrandView`; 4 states (loading skeleton → error → empty → ready) |
| DNA server | `shared/types.ts`, `server/routes/api.ts` | `DNAResponse` gains `currentDay` (fetched at route time — no extra GET) |
| Tutorial | `client/components/Tutorial.tsx` | 3-screen modal, exact copy from spec, dots, Skip, swipe nav |
| Tooltips | `client/utils/mutationTooltips.ts`, `Header.tsx` | 8 tooltip objects (blurb/tip/difficulty + badge colors), tap-to-reveal anchors, ✨ NEW pills |
| Mutation intro | `client/components/MutationIntro.tsx` | 2s pre-game overlay, staggered cards, countdown, tap-to-skip, NEW-first ordering |
| App wiring | `App.tsx` | Tutorial render on `totalGames===0`, intro gate + `introDone` state, `newMutationId` fetch, DNAStrand in the 🧬 overlay |
| CSS | `global.css` Phase 11 block | ~600 lines: helix, skeleton shimmer, tutorial transitions, tooltip, intro animations + self-contained reduced-motion |

---

## Decision log

### D1 — DNAStrand is self-fetching (spec 11.2)
App mounts `<DNAStrand />` anywhere (used in the 🧬 overlay sheet). One `load()` on mount
follows the **Leaderboard pattern**: promise callbacks only — `set-state-in-effect` (eslint
react-hooks v7) forbids setState called (even transitively) from an effect body, so an
`async` load function was rejected and rewritten as `.then()/.catch()`. AbortController
cancels on unmount. Retry is a named `retry` handler (click event → sync loading flip is
legal). The pure `DNAStrandView` is exported so all four states render under SSR tests
(wrapper always shows `loading` in static markup — effects never run).

### D2 — `currentDay` rides on the existing `/api/dna` response
Today's node needs the current day; adding `currentDay: await getCurrentDay(redis)` to the
already-fetched response avoids a second round-trip (no client cache either — history
changes at most once/day). S7 now asserts `currentDay === 1` on the fresh response.
Highlight rule: node with `day === currentDay` gets the gold pulse; if today has no DNA
node (a day with no mutation event records none), the **last node is highlighted instead**
so the pulse never disappears.

### D3 — Helix geometry = zero-width node columns
Center-to-center distance must equal the SVG width (72px). Nodes are `width: 0` with the
circle given `margin: 0 -24px` (net zero flow width) and the Day/name labels overflowing
via `±36px` margins — so `.dna-row` (flex, `justify-content: center`, `width: max-content`)
stays exact and every `HelixConnector` is a plain 72×48 `<svg>`. Paths:
`M 0 24 C 24 8, 48 8, 72 24` + mirrored `C 24 40, 48 40, 72 24`; three base-pair rungs at
x = 18/36/54, y 12→36. Node markup carries `.dna-x` on removals; red fill comes from CSS
(`.dna-circle:has(.dna-x)` → `#E8513A`, border = fill × 0.8 = `#BA412E` — same ×0.8
convention as tiles).

### D4 — Client-side 30-day slice
Server returns full history (unchanged); the view clamps with `slice(-30)` when
`history.length > DNA_MAX_DISPLAY` (30, already in shared constants) and shows
**"Showing last 30 days of history"** above the scroll area. Tests pin days 16–45 of a
45-day fixture.

### D5 — Tutorial gate = `totalGames === 0` only
`applyInit` (Phase 5) already sets the flag; the TUTORIAL phase renders `<Tutorial>` whose
`onComplete` (Start Playing **or** Skip) writes `drift:tutorialSeen = '1'` (soft flag —
never read) and calls `startGame()`. No localStorage-based gating anywhere.

### D6 — MutationIntro-once uses `useState`, not a render-read ref (spec deviation, noted)
The spec's Key Decisions call for `hasIntroPlayed: useRef<boolean>` read during render —
but `react-hooks/refs` (v7) bans reading `ref.current` in render, and the mount gate
(`!introDone && phase === 'PLAYING' && mutationMetas.length > 0`) must be evaluated while
rendering. Implemented as `const [introDone, setIntroDone] = useState(false)` set from
`onComplete`. Behavior is identical (one re-render at intro end); `MutationIntro` also
self-hides internally (`visible` + `doneRef`), so the state only prevents remounts.
**Zero-mutation case needs no effect at all:** the `length > 0` gate means Day 1 (empty
active list) never mounts the intro — and the first mutations appear the next morning,
which is exactly when the announcement should play.

### D7 — Screen transitions = `key` remount + CSS timing
On Next: the current screen gets `.tutorial-exit` (`tutorial-out 200ms ease-out forwards`),
a 200ms `setTimeout` swaps `screen` (React `key` remounts), and the incoming screen plays
`tutorial-in 200ms ease-out 200ms both` — the 200ms delay is the spec's *"incoming screen
has 200ms delay before sliding in."* Base rule precedes `.tutorial-exit` in source order so
the exit animation wins at equal specificity. Swipe: **right = back** (spec), **left =
forward** (exit checklist). All timers live in `useTutorialScreen()` with cleanup on
unmount.

### D8 — Tooltip state local to Header, clamp computed in the click handler
`openTooltip(id, el)` measures `getBoundingClientRect()` **synchronously in the click
handler** and stores `{id, dx}` — no effect, no `setState` in effect (the clamp-at-mount
approach from the spec would trip `set-state-in-effect`). `dx` keeps the 220px card + 8px
margin inside the viewport (`transform: translateX(calc(-50% + dx))`). One tooltip at a
time; same-pill tap toggles it off; outside `touchstart`/`click` closes it unless the
target is inside `[data-pill-anchor]` (pill or its tooltip). `MutationTooltipCard` is
exported for content tests. Difficulty badge colors come from
`TOOLTIP_DIFFICULTY_COLORS` (Easy `#52B788`, Medium `#F0C040`, Hard `#E8513A`,
Brutal `#9B72CF`).

### D9 — NEW badge: last DNA node matching today
`App` fetches `/api/dna` once **per day** (effect dependency = `initDay` number, not the
`init` object — avoids refetching on vote-success init updates) and sets `newMutationId`
when the last node is `day === initDay && action === 'added'`. Header pills render
`✨ ` + `pill-new` (gold `#F0C040` border). `orderIntroCards(active, newMutationId)`
(exported, tested) puts the NEW mutation first in the intro regardless of active-list
order; that card uses `intro-card-new` (scale 0.8→1) plus a `✨ NEW` badge with a
700ms-delayed 1.15× pulse. Header's existing `title` attr + pill markup kept intact —
the Phase 6 regex test (`class="pill …" title=` ×3) still passes.

### D10 — MutationIntro timing implemented exactly
- backdrop `intro-backdrop` 0–300ms fade;
- title `intro-title` 100–500ms (`animationDelay: 100ms`);
- cards `intro-card` from 400ms, `400 + i×150`ms delays (7 cards → 400–1300ms);
- countdown: `setTimeout(1500)` → "Starting in 1s…", `setTimeout(1600)` → "Starting in 0s…";
- auto-dismiss `setTimeout(2000)` → `finish()` (idempotent via `doneRef`);
- tap anywhere (or Enter/Space on the panel) skips instantly;
- board visible beneath but inert: `.app-shell:has(.mutation-intro) .grid { pointer-events: none }`
  (overlay is `position: fixed; inset: 0; z-index: 90`).

### D11 — Deploy typecheck caught two local-only gaps
Local `tsc -p tsconfig.json` doesn't apply `noUncheckedIndexedAccess` (it lives in
`tools/tsconfig.base.json`, which deploy's test typecheck uses): `TUTORIAL_SCREENS[screen]`
→ `!` assertion (screen range is guarded), and two `ok(x?.includes(…) === true)` fixes in
ui-verify. Reminder: **local tsc ≠ deploy typecheck**.

### D12 — Reduced motion
Self-contained Phase 11 block (same pattern as Phases 6/8/9): disables the DNA gold pulse,
skeleton shimmer, tutorial in/out, screen-2 glow, score pop, tooltip entrance, all three
intro layers, and the NEW-badge pulse.

---

## Exit checklist

- [x] 11.1 DNAStrand — horizontal scroll, day labels above / names below, green/red circles
      with ✕, helix connectors with 3 rungs, gold today-pulse, auto-scroll to end
      (`useLayoutEffect` sets `scrollLeft = scrollWidth` on data arrival), Day 1 left / today right
- [x] 11.1+ >30 history → slice to last 30 + "Showing last 30 days of history"
- [x] 11.2 self-fetching (loading skeleton / error + Retry / empty copy / ready) — mount
      `<DNAStrand />` anywhere; `currentDay` rides the existing response
- [x] 11.3 Tutorial 3 screens — exact copy, 3×3 colored grid / match+`+100` / vote cards
      (40/35/25, middle highlighted), dots, Skip, Next →, Start Playing, 200ms
      exit→delayed-enter transitions, right-swipe back
- [x] 11.4 first-time = `totalGames === 0`; localStorage written on completion only;
      Skip ≡ Start Playing
- [x] 11.5 tooltips — 8 blurbs/tips/difficulty, badge colors, tap-to-reveal (one at a time,
      outside tap closes, edge clamp), ✨ NEW gold pill on today's added mutation
- [x] 11.6 MutationIntro — 2s auto-dismiss, exact animation timeline, NEW card first with
      scale emphasis + pulse, countdown, tap-to-skip, grid visible but inert, zero-mutation
      Day 1 never mounts it
- [x] Suites: tsc 0 · lint 0 · engine 102 · mutations 68 · **ui 262/262** ·
      **routes 349/349** · build 0 · **deploy v0.0.8 installed** · playtest **v0.0.8.2**
- [x] Runbook + README index updated

## Known limitations / notes

- `introDone` is component state, not a render-read ref — deliberate (D6, lint rule).
- The 🧬 overlay's old "N recorded generations / arrives in a later update" copy was
  removed — DNAStrand replaces it entirely (and the now-unused `dnaCount` fetch went with it).
- Two deploys ran while fixing the strict typecheck → installed version is **v0.0.8**
  (v0.0.7 superseded, harmless).
- Browser checklists from Phases 5–9 (runbooks 19–23) and D1–D11 of runbook 24 remain
  unanswered — same standing items.

## Next

Await **Phase 12 — GO** (Polish / Animation / Edge Cases / Remaining Mutations deep dive).
