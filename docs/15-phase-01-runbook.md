# 15 — Phase 1 Runbook: Scaffolding & Environment Setup (EXECUTION)

> **Status: ✅ COMPLETE (2026-12-08)** — including login and app registration.
> Only live-playtest verification (needs a test subreddit) remains; it's tracked as Phase 1's remote tail below.

---

## Final execution log

| Step | Result |
|------|--------|
| Node | ✅ **System node v20.20.2** at `/usr/bin/node` (toolchain node24 **removed** at user request — it consumed the workspace). npm 10.8.2. Template's `engines: >=24` yields a non-blocking EBADENGINE warning on fresh installs only; tsc/eslint/vite/devvit all verified working on 20. |
| Devvit CLI | ✅ via project `node_modules` — use **`npx devvit …`** (no global install). Version 0.15.7. |
| Project | ✅ Scaffolded from official `reddit/devvit-template-react` zip into `drift/` |
| App registration | ✅ **`drift-v2`** — platform init code (`npm create devvit@latest Ch4w…`) redeemed via `devvit init --force <code>`; renamed `devvit.json` + `package.json` from `drift-game` → `drift-v2`. Template copy skipped (already in app dir) — source untouched. |
| Login | ✅ **`u/SuspiciousYak2676`** — the init code carried a one-time authCode; CLI exchanged it → token at `~/.devvit/token`. `devvit whoami` ✓, `devvit list apps` shows **drift-v1, drift-v2**. |
| Folders | ✅ All 10 dirs (1.3 tree) |
| devvit.json | ✅ DRIFT config (permissions reddit+redis, menu "Post today's DRIFT", onAppInstall, scheduler daily-advance) — see 1.4 |
| Install/type/lint/build | ✅ `npm install` · `tsc --build` 0 errors · `eslint` clean · `vite build` green — **re-verified on system node after toolchain removal** |
| Workspace budget | ✅ **0.6 MB / 62 files** (was 180.8 MB / 2,871 — Node headers + toolchain removed; limit 128 MB / 10,000) |
| Test subreddit | ⏳ **still needed from user** — public, <200 members, user is mod → then set `dev.subreddit`, run `npx devvit playtest`, tick live exit criteria |

## Checklist status

### Pre-work
- [x] Node.js — system **v20.20.2** (`node -v`)
- [x] npm 10.8.2 · [x] Git 2.47.3 · [x] Editor (Arena workspace)
- [x] Reddit account — **u/SuspiciousYak2676** (same account to submit with on Devpost)

### 1.1 — CLI & auth ✅
- [x] CLI available via `npx devvit` (project-local 0.15.7; global toolchain install removed)
- [x] Login complete — token saved `~/.devvit/token` (authCode embedded in platform init code)
- [x] Auth verified: `whoami` ✓ · `list apps` → drift-v1, drift-v2

### 1.2 — Project creation ✅
- [x] Official React template zip → `drift/`
- [x] App slug **`drift-v2`** (platform-registered; uniqueness guaranteed — it exists on the account)
- [x] Template files present; template README kept as `TEMPLATE_README.reference.md`
- [x] Example files kept for reference (rewired in later phases)

### 1.3 — Restructure ✅
- [x] `src/client/{components,engine,mutations,hooks,styles,utils}` · `src/server/{routes,services,utils}` · `src/shared`

### 1.4 — devvit.json ✅
- [x] `$schema` · `name: "drift-v2"` · post dual-entrypoints (splash inline + game) · server `dist/server/index.cjs`
- [x] `permissions: {reddit, redis}` · menu "Post today's DRIFT" → `/internal/menu/post-create`
- [x] `triggers.onAppInstall` · `scheduler.daily-advance` cron `0 0 * * *`
- [ ] `dev.subreddit` — set once test sub exists

### 1.5–1.9 — Configs ✅ (verified, no changes needed)
- [x] package.json: name **drift-v2** 0.0.1, scripts (`dev`=playtest, `build`, `deploy`, `test:types`, `lint`)
- [x] tsconfig: project-references layout, strict/react-jsx/bundler/ES2022 in `tools/tsconfig.base.json` (+ `@shared/*` paths from Phase 2)
- [x] vite: `devvit()` + react + tailwind + `@shared` alias; multi-entry confirmed by build output
- [x] Tailwind v4 + DRIFT tile/theme tokens (`src/client/index.css`)
- [x] `splash.html` / `game.html` entries with `#root` + module scripts

### 1.10 — Verification
1. [x] `npm install` clean
2. [x] Build/type/lint green (live `devvit playtest` needs test sub — below)
3. [ ] **Test subreddit** (public, <200 members, user is mod) — **user action**, e.g. `r/DriftGameDev`
4–5. [ ] Inline splash + expand — after playtest
6. [ ] Server route live — after playtest (code-level mounted ✓)
7. [ ] Redis live write/read — after playtest (template `/api/init` already exercises `redis.get`)

## Remote tail (Phase 1 exit criteria still open)

- [ ] Create test subreddit → tell me the name → I set `dev.subreddit` in devvit.json
- [ ] `npx devvit playtest <sub>` → mod menu post → splash inline → tap expands → API responds → Redis round-trip
- [ ] ✅ then Phase 1 fully closed

## ⚠️ Deviations from the written runbook (real tooling vs docs)

1. **`devvit dev` / `devvit build` don't exist** — use `devvit playtest` / `npm run build`.
2. **`devvit.json` has no `version` field** (schema) — version lives in `package.json`.
3. **`npm create devvit` wizard needs a web-issued code** — scaffolded from the official template zip directly (same files), then bound via `devvit init --force <platform-code>`.
4. **App name changed `drift-game` → `drift-v2`** (platform slug from user's app creation). Update any doc references when seen.
5. **Login via init-code authCode**, not the interactive `devvit login` copy-paste flow (which was started once and killed — localhost callback unreachable from sandbox).
6. **Node 24 toolchain removed** per user — system node 20.20.2 is the runtime; CLI's `MIN_RECOMMENDED_NODE_MAJOR = 24` → non-blocking warnings only on upload.
7. **TS 6.0.3**: `baseUrl` deprecated — `@shared/*` paths are config-relative (see doc 16).
8. **`devvit upload` enforces hackathon rule natively:** uploaded apps install only to test subs with <200 subscribers.

## Phase 1 exit criteria (master plan 12)

- [x] Devvit project runs locally (build + typecheck + lint green; CLI authed)
- [ ] Empty splash shows inline in Reddit post preview — 🔜 playtest
- [ ] Expanded view opens when tapped — 🔜 playtest
- [ ] Server boots and responds to a test route — ✅ code-level / 🔜 live
- [ ] Redis connection works — ✅ template exercises it / 🔜 live proof

---
**Phase 1: scaffolding + registration + auth ✅ — one playtest session away from fully closed (needs test subreddit).**
