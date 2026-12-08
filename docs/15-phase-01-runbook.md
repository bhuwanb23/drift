# 15 — Phase 1 Runbook: Scaffolding & Environment Setup (EXECUTION)

> **Status: EXECUTING — local steps ✅, remote steps 🔐 waiting on Reddit login.**
> Live checklist for Phase 1 (master plan Phase 1, docs 11–12). Ticked as steps complete.

---

## Execution log (2026-12-08)

| Step | Result |
|------|--------|
| Node | ✅ **v24.23.0** installed to `/home/user/toolchain/node24` (template `.nvmrc` pins 24.18.0; engines ≥24 OK). *All commands need* `export PATH=/home/user/toolchain/node24/bin:$PATH` |
| npm | ✅ 11.21.3 · Git ✅ 2.47.3 |
| Devvit CLI | ✅ **@devvit/cli 0.15.7** global |
| Project | ✅ Scaffolded from official template `github.com/reddit/devvit-template-react` (main) directly — the `npm create devvit` wizard requires a Reddit web code first (see deviations) |
| Name | ✅ `drift-game` set in `devvit.json` + `package.json` (version 0.0.1) |
| Folders | ✅ All 10 dirs created (1.3 tree) |
| devvit.json | ✅ DRIFT config written (see 1.4) — schema-validated keys |
| Install | ✅ `npm install` clean |
| Type check | ✅ `npm run test:types` (tsc --build) — 0 errors |
| Build | ✅ `npm run build` (vite) — `dist/client/splash.html` + `game.html` + `dist/server/index.cjs` all present |
| Lint | ✅ `npm run lint` clean |
| Login | 🔐 **IN PROGRESS** — `devvit login --copy-paste` held open (process `devvit-login-6e12d347`, FIFO stdin). Awaiting code from user. |

## Pre-work

- [x] Node.js 24.x (`node -v` → v24.23.0)
- [x] npm verified (11.21.3)
- [x] Git installed (2.47.3)
- [ ] Reddit account ready — **user action** (same account as Devpost submission)
- [x] Editor — working in Arena workspace

## 1.1 — CLI & auth

- [x] `npm install -g devvit` → `devvit --version` → **@devvit/cli/0.15.7**
- [ ] `devvit login` completed — 🔐 **waiting:** copy-paste flow started; user opens authorize URL, pastes code back
- [ ] Credentials stored (`~/.devvit/`), token auto-refresh — happens automatically after login

## 1.2 — Create project from React template

- [x] Template obtained — **official `reddit/devvit-template-react` zip** (identical source the CLI clones; used directly because `create-devvit`/`devvit init` requires a web-issued code)
- [x] Project name **`drift-game`** (→ `developers.reddit.com/apps/drift-game`; global uniqueness checked at upload)
- [x] Template files present: `.github/`, `.vscode/`, `public/`, `src/`, `tools/`, `.nvmrc`, `.prettierrc`, `AGENTS.md`, `README.md` (saved as `TEMPLATE_README.reference.md`; our index README stays at root until submission rewrite), `devvit.json`, `eslint.config.js`, `package.json`, `tsconfig.json`, `vite.config.ts`
- [x] Template example files kept for reference: `useCounter.ts`, `routes/forms.ts`, counter API routes, `snoo.png`

## 1.3 — Restructure folders

- [x] `src/client/components/` `engine/` `mutations/` `hooks/` `styles/` `utils/`
- [x] `src/server/routes/` (existed) `services/` `utils/`
- [x] `src/shared/`

## 1.4 — devvit.json ✅

- [x] `$schema` config-file.v1.json
- [x] `name: "drift-game"` (template placeholder `<% name %>` replaced)
- [x] `post`: `dist/client`; `default` inline splash.html; `game` → game.html
- [x] `server`: `dist/server` / `index.cjs`
- [x] `permissions`: `"reddit": true`, `"redis": true` *(template shipped none — added)*
- [x] `menu`: single item **"Post today's DRIFT"** → `/internal/menu/post-create` *(example-form item removed from config; route file kept as reference)*
- [x] `triggers.onAppInstall` → `/internal/triggers/on-app-install`
- [x] `scheduler.tasks.daily-advance` → `/internal/scheduler/daily-advance`, cron `0 0 * * *` *(template had none — added; route stub comes with Phase 10 / minimal stub OK earlier)*
- [ ] `dev.subreddit` — deferred until test sub exists (user)
- [x] JSON validity checked; vite build accepts config

## 1.5 — package.json ✅

- [x] name `drift-game`, version `0.0.1`
- [x] deps: react 19.3.1, react-dom, hono 5.0.0, @devvit/web 0.15.7, @devvit/start 0.15.7, devvit 0.15.7 *(template puts @devvit/* in `dependencies`, not devDependencies — kept template way)*
- [x] devDeps: vite 8.4.2, typescript 6.0.3, tailwindcss 4.3.5, @types/react, @types/react-dom, eslint stack
- [x] scripts present: `build`, `dev` *(= `devvit playtest`, not `devvit dev` — see deviations)*, `deploy` (typecheck+lint+upload), `login`, `test:types`, `test:unit`, `lint`
- [x] `engines.node >= 24.0.0`

## 1.6 — tsconfig.json ✅ (verified, no changes needed)

- [x] `strict: true`, `jsx: "react-jsx"`, `moduleResolution: "Bundler"`, `target: ES2022` — all in `tools/tsconfig.base.json`
- [x] Structure is **project references** (`tools/tsconfig.{client,server,shared,vite}.json`), not a flat config — template's way, works with `tsc --build`
- [x] Path aliases: **skipped** (optional per runbook; relative imports work)

## 1.7 — vite.config.ts ✅ (verified, no changes needed)

- [x] `devvit()` plugin from `@devvit/start/vite` + react + tailwind
- [x] Multi-entry (splash.html + game.html) handled automatically by `devvit()` reading `devvit.json` post entrypoints — confirmed by build output
- [x] Output matches devvit.json: `dist/client/*`, `dist/server/index.cjs`

## 1.8 — Tailwind CSS ✅

- [x] `src/client/index.css` has `@import 'tailwindcss';` (v4)
- [x] 5 tile color tokens defined (CSS vars + `@theme inline` → `bg-tile-red` etc.): red `#E74C3C`, blue `#3498DB`, green `#2ECC71`, yellow `#F1C40F`, purple `#9B59B6`
- [x] Light + dark (`.dark`) drift theme variables (bg/text/accent/border/fog)
- [ ] Shape indicators (circle/diamond/triangle/square/star) — Phase 6 (6.2)
- [x] Content scanning: Tailwind v4 auto-detects source files (no content config needed)

## 1.9 — HTML entry files ✅

- [x] `src/client/splash.html` — `#root` div + module script → `splash.tsx` (inline feed view)
- [x] `src/client/game.html` — `#root` + `game.tsx` (expanded view), viewport meta locks zoom

## 1.10 — Verification

1. [x] `npm install` runs clean
2. [ ] `npm run dev` / `devvit playtest` starts — 🔐 **blocked on login**
3. [ ] Test subreddit created (public, <200 members, user is mod) — **user action**
4. [ ] Test post via mod menu → inline splash renders — 🔐 blocked
5. [ ] Tap → `requestExpandedMode(e.nativeEvent, 'game')` expands — 🔐 blocked *(template already wires this correctly in splash.tsx)*
6. [ ] Server route responds — ✅ build boots Hono (`/api`, `/internal` mounted in `src/server/index.ts`); live check 🔐 blocked
7. [ ] Redis write+read live test — 🔐 blocked *(template api.ts already exercises `redis.get` on `/api/init`)*

## ⚠️ Deviations from the written runbook (real tooling vs docs)

1. **`devvit dev` doesn't exist** — CLI commands are `playtest`, `upload`, `publish`, `login`, `init/new`. Template `npm run dev` = `devvit playtest`. (Runbook 1.10 step 2 + doc 09 §9 wording.)
2. **`devvit build` doesn't exist** — build = `npm run build` (vite). Doc 09 §9 command list needs fixing later.
3. **`devvit.json` has no `version` field** (schema has none) — version lives in `package.json` (0.0.1 set). Runbook 1.4 said otherwise.
4. **`npm create devvit` = `devvit init` wizard** which requires a **code from the web** (app registration) or localhost callback — localhost callback can't reach sandbox. Used `--copy-paste` login flow + direct official template zip instead (same files the CLI would copy).
5. **Template tsconfig is project-references based**, not a single flat file — requirements all met in `tools/tsconfig.base.json`.
6. **`%` scope note:** login URL requests `scope=%2A` (all scopes) — standard for Devvit CLI.
7. **`devvit upload` description confirms hackathon rule:** "Uploaded apps are only visible to you and can only be installed to a small test subreddit with less than 200 subscribers." — matches Devpost requirements.

## 🔐 Blocked on user (in order)

1. **Open the authorize URL** from the running login process → approve on Reddit → copy the code
2. **Paste the code here** → I feed it to the held process → token saved to `~/.devvit/`
3. **Create test subreddit** (public, <200 members, e.g. `r/DriftGameDev`) + tell me the name → set `dev.subreddit`
4. App registration code (if required by upload) via `devvit init <code>` from developers.reddit.com

## Phase 1 exit criteria (master plan 12)

- [ ] `devvit dev` starts without errors → *will verify via `npm run dev` (playtest) after login*
- [ ] Empty splash shows inline in Reddit post preview — 🔐
- [ ] Expanded view opens when tapped — 🔐
- [ ] Server boots and responds to a test route — ✅ code-level / 🔐 live
- [ ] Redis connection works (write + read a test key) — 🔐 live

---
**Local skeleton is standing ✅ — remote verification waiting on login 🔐**
