# 08 — Tech Stack (Blueprint v1)

> **Status: OVERVIEW — subject to change.** Exact tools per the blueprint; revise here if the stack decision changes.

Devvit Web is Reddit's way of building apps with a standard web development stack — interactive experiences using familiar tools like React and Node.js.

---

## 1. The stack

| Layer | Technology | Why |
|-------|-----------|-----|
| **Config** | `devvit.json` | Declares the app's name, entry points, and permissions. An app that wants Reddit data declares `reddit`; storage declares `redis`. |
| **Client (Game UI)** | **React 19** + **TypeScript** + **Tailwind CSS** | Official Reddit template uses Vite for the webView, React for UI, Hono for backend logic, Tailwind for styles, TypeScript for type safety. |
| **Build tool** | **Vite** | Fast HMR; works with Devvit's `@devvit/start` plugin |
| **Server** | **Hono** (on `@devvit/web/server`) | The new contract is the Hono app that `devvit.json`'s server entry points at. The server is a Node server — Express, Hono, or Koa all work; we use Hono. |
| **Database** | **Devvit Redis** (built-in) | Persistent data should use Redis — no external DB. Sorted sets for leaderboards, hashes for game state. |
| **Scheduler** | **Devvit Scheduler (cron)** | Runs a task on a cron schedule — daily mutation + post creation at midnight. |
| **Client SDK** | `@devvit/web/client` | `requestExpandedMode`, `showLoginPrompt`, postMessage bridge |
| **Server SDK** | `@devvit/web/server` | Only Devvit-provided APIs: redis, `reddit.getCurrentUsername`, `reddit.submitCustomPost`, `reddit.submitComment`, context, the scheduler. |
| **Animation** | **CSS animations + `requestAnimationFrame`** | Lightweight. No heavy game engine needed for a grid game. |
| **RNG (daily seed)** | **Mulberry32** (seeded PRNG) | Deterministic. Same seed → same board for everyone. Seed = day number. |

---

## 2. Why NOT Phaser / Three.js

DRIFT is a **grid-based puzzle** — it doesn't need a full game engine. React with CSS transitions handles tile swaps, falls, fades, and color changes beautifully. **Smaller bundle = faster load = better UX score from judges.**

---

## 3. Devvit constraints to design around

| Constraint | Impact | Our solution |
|------------|--------|--------------|
| Max request time **30s**, max payload **4MB**, max response **10MB** | Keep API calls fast and small | Each API call returns only what's needed. Game state is thin. |
| **localStorage resets after updates** | Can't rely on client-side storage | All persistent state lives in Redis. Client is stateless between sessions. |
| **Nothing is granted by default** | Must declare permissions | Declare `redis`, `reddit` in `devvit.json` |
| **No native modules (no `fs`)** | Can't read files at runtime | All mutation configs compiled into the bundle |

---

## 4. Stack decision log (vs earlier open question)

- ~~React + canvas/Phaser vs pure React/SVG?~~ → **Decided (v1): pure React + Tailwind + CSS animations, no game engine.** Canvas/SVG only if tile animations demand it later.
