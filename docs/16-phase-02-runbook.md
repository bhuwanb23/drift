# 16 — Phase 2 Runbook: Shared Types & Constants (The Contract) (EXECUTION)

> **Status: ✅ COMPLETE (local).** Deep-dive checklist executed 2026-12-08. The contract layer is live; client and server both import from `@shared/*`.

---

## File map (as built)

| File | Lines | Contents |
|------|-------|----------|
| `src/shared/types.ts` | 346 | 2.1–2.14: TileColor enum, Position, TileState, Board, MatchResult, MutationId, MutationDifficulty, OverlayDefinition, Mutation hooks, DayConfig, PlayerState, ScoreBreakdown, GameResult, VoteOption, DNANode, all API req/res types |
| `src/shared/mutation-meta.ts` | 91 | MutationMeta interface + `MUTATION_META: Record<MutationId, MutationMeta>` — all 8 (fog, gravity, contagion, timebomb, mirror, vortex, frozen, ghost) with emoji/name/description/difficulty/**flavourText** |
| `src/shared/constants.ts` | 74 | 2.15 all constants + `DAY_KEY_TTL_SECONDS = 691_200` (TTL lives here so scheduler doesn't magic-number it) |
| `src/server/utils/redis-keys.ts` | 57 | 2.16 — all 11 key builders + TTL/naming policy doc header |

## Exit checklist

- [x] `src/shared/types.ts` — all interfaces 2.1–2.14
- [x] `src/shared/mutation-meta.ts` — interface + all 8 metadata objects
- [x] `src/shared/constants.ts` — all constants 2.15
- [x] `server/utils/redis-keys.ts` — 11 builders + TTL policy documented
- [x] `@shared/*` path alias — **`tools/tsconfig.base.json`** (not root: template uses project references; all four sub-configs extend base)
- [x] `vite.config.ts` — `resolve.alias['@shared']` via `fileURLToPath(new URL(...))` (ESM-safe, no `__dirname`)
- [x] `tsc --build` (`npm run test:types`) — **0 errors**
- [x] No `any` in the shared layer — grep-verified
- [x] Test import of `TileColor` from `@shared/types` worked in **both** a client file and a server file (transient smoke files `__phase2_smoke.ts`, verified, then removed; build re-verified green after removal)
- [x] All 8 MutationId values defined; all 8 have metadata entries (Record forces exhaustiveness)
- [x] `ScoreBreakdown` defined (used by GameResult + SubmitScoreRequest)
- [x] `LeaderboardEntry` defined (used by LeaderboardResponse)
- [x] `OverlayDefinition` defined (`{ type: string; data: unknown }` — expandable in Phase 7)
- [x] Lint clean · Vite build green · **no unresolved `@shared/` specifiers in either bundle**

## Decisions & deviations (vs the written deep-dive)

1. **`baseUrl` omitted** — installed TypeScript is **6.0.3**, where `baseUrl` is deprecated (TS5101 error). Modern behavior: `paths` resolve **relative to the config file containing them** → `"@shared/*": ["../src/shared/*"]` in `tools/tsconfig.base.json`. Same result, no deprecation.
2. **Paths live in `tools/tsconfig.base.json`**, not root `tsconfig.json` — root is a references-only orchestrator (`files: []`); children extend base.
3. **Vite alias required** regardless: esbuild reads the *root* tsconfig (nearest to `src/`), which has no `paths` — `resolve.alias` handles bundling; `tsc` handles type-checking. Verified both.
4. **`DAY_KEY_TTL_SECONDS` added to constants.ts** (beyond literal 2.15 list) so the Phase 10 scheduler imports it instead of repeating `691200`.
5. **`MutationDifficulty = 1 | 2 | 3`** type alias (used by MutationMeta + VoteOption) — structurally identical to the inline literals.
6. **`renderOverlay()` takes no args** per this deep-dive (Phase 09 architecture sketch had `renderOverlay(board)`); follow the phase deep-dive — tile-level overlay state already lives on `TileState`.
7. **MutationId set includes `ghost`, not `bullseye`** — Phase 2 deep-dive is the phase authority (matches doc 07's 15-list). Doc 11 flag #2 (master plan Phase 12 built Bullseye instead of Ghost) still open for reconciliation.
8. **Redis key placeholders** `{n}`/`{username}` in docs 09/12 are notation — actual keys interpolate without braces (`drift:day:7:config`). Documented in redis-keys.ts header.
9. **`src/shared/api.ts` (template counter types) left in place** — still imported by template routes/hooks; superseded when Phase 4 rewires routes to `@shared/types`.

## Cross-checks against strict-typing rules

- Rule 1 (no `any`): ✅ grep-verified, `OverlayDefinition.data` is `unknown`
- Rule 2 (no unguarded assertions): ✅ none present
- Rule 3 (exhaustive switches): `Record<MutationId, MutationMeta>` gives compile-time exhaustiveness for metadata; engine switches get `never` defaults in Phase 3/7
- Rule 4 (optional vs nullable): ✅ `ghostTrueColor: TileColor | null` (always-present key), hooks `?` (may be absent), `gameOver?: boolean` (absent-or-true)

## Workspace budget fix (same turn)

- Removed `toolchain/node24/{include,share}` (62M headers + docs — runtime never needs them)
- Removed `/tmp/dvtpl` extraction leftovers; confirmed `bin/node` already stripped
- **Budget: 180.8 MB / 2,871 files → 122.6 MB / 62 files** (limit 128 MB / 10,000) ✅
- `.npm` cache (935M) left in place deliberately — snapshot-excluded, speeds reinstalls

## Still pending (Phase 1 remote tail — blocked on user)

- 🔐 `devvit login --copy-paste` process **still held open** (waiting for code from the authorize URL)
- 🔐 test subreddit → `dev.subreddit` → playtest → live Redis/splash/expand verification

---
**Phase 2 complete. Next: "Phase 3 — GO" (Core Game Engine — pure logic, no UI, no server).**
