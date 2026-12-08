# 01 — Hackathon Brief (Canonical Reference)

All facts below are transcribed from the official rules/schedule as provided in the raw brief. This is the single source of truth for dates, requirements, and rules.

---

## 1. What this hackathon is

**"Reddit's Game of the Day Hackathon"** is a public, online Devpost hackathon. Reddit wants developers to **build a "daily game" that runs inside Reddit**, using Reddit's Developer Platform (**Devvit**) — specifically an **Interactive Posts** style experience: a game people play right in a post.

**"Daily game" definition (per the prompt):** a bite-sized experience that refreshes daily (or at least has recurring fresh content) with enough variety/replayability to bring players back — daily puzzles, challenges, prompts, maps, etc. Reddit-native mechanics (comments, flair, snoovatars, streaks, etc.) are encouraged so the game feels like it belongs on Reddit.

---

## 2. Timeline (exact times)

| Milestone | Date & time (PST) | Converted (IST, UTC+5:30) |
|-----------|-------------------|----------------------------|
| Submissions open | **Nov 11, 2026 @ 12:00pm PST** | Nov 12, 2026 @ 1:30am IST |
| **Submission deadline** | **Dec 8, 2026 @ 6:00pm PST** | **Dec 9, 2026 @ 7:30am IST** |
| Judging starts | Dec 9, 2026 @ 12:00am PST | Dec 9, 2026 @ 1:30pm IST |
| Judging ends | Dec 16, 2026 @ 6:00pm PST | Dec 17, 2026 @ 7:30am IST |
| Winners announced | On/around Dec 17, 2026 @ 3:00pm PST | Dec 18, 2026 @ 4:30am IST |

**Time-left context (from raw brief):** as of **Dec 7, 2026 11:51pm PST**, ~**18.14 hours** remained until the Dec 8, 6:00pm PST deadline. If read later, use the absolute deadline.

---

## 3. Non-negotiable requirements (what you must build)

1. **It must actually run on Reddit via Devvit.** They call this out strongly: if the game isn't running on Reddit/Devvit, **you simply cannot place.**
2. Build via **Devvit Web** — Reddit's web-tech approach: use familiar web frameworks (React / Three.js / Phaser, etc.) while integrating Devvit server capabilities.
3. **Ported subcategory:** you *can* port an existing game/IP **if you own it** — must be explicitly labeled as a port in the submission.

### How Devvit Web works (why they keep mentioning it)

- A **web client** (game UI built like a normal web app), plus
- **Server endpoints** you define (webview client ↔ Devvit server), plus
- A clean split between config/permissions (`devvit.json`), client SDK, and server SDK (Reddit API, Redis/storage, etc.).

This is Reddit's intended path for "real games" because it fits standard game/web dev workflows.

---

## 4. Submission requirements (Devpost)

**Required:**

1. **App listing link**: unique app link on `developers.reddit.com/apps/{app-name}` (created after upload).
2. **Demo post link**: link to (a) your test subreddit and (b) a post where the game is running. **This demo link is what judging is based on.**
3. **README.md** in the app root describing the game and how to play.
4. **Text description** on Devpost explaining features/functionality.

**Optional but useful:**

- **Demo video** — optional; if done, **under 1 minute** (judges aren't required to watch beyond that), hosted publicly on **YouTube / Vimeo / Facebook Video / Youku**.
- Public repo link, feedback survey entry, etc.

**Two gotchas people miss:**

- **Testing subreddit expectation:** demo post must be in a **public subreddit with <200 members**; project must be available **free of charge / without restriction** for testing through the end of judging.
- You can submit **multiple projects**, but each must be unique/substantially different (Sponsor/Devpost decide).

---

## 5. "Don't publish your app" (counterintuitive)

For *this* hackathon, your app **does NOT need to be published** to qualify — they'd **prefer you wait until after the hackathon** to publish. Keep it private after uploading; focus on **uploading + playtesting**, not publishing.

---

## 6. Prizes ($35,000 total)

| Prize | Amount | Winners |
|-------|--------|---------|
| Best Daily Game | **$15,000** | 1 |
| Best Ported Daily Game | **$6,000** | 1 |
| Honorable Mentions | **$1,000** each | 10 |
| Devvit Helpers (helping others in Discord / r/Devvit) | **$500** each | 6 |
| Feedback Awards (via feedback form) | **$200** each | 5 |

**Constraint: a project can only win one prize.**

---

## 7. How judging works

- **Stage 1 — pass/fail viability check:** fits theme + uses required APIs/SDKs reasonably.
- **Stage 2 — eligible submissions scored on equally weighted criteria:**
  1. **Delightful UX**
  2. **Polish** (close to publishable + compliant with Devvit Rules)
  3. **"Reddit-y"** (community-minded, native-feeling identity)
  4. **Daily Content** (recurring fresh challenges/content; doesn't have to be strictly daily, but should use freshness smartly)
- **Tie-break:** compare scores starting with the first listed criterion, then next; if still tied, judges vote.

---

## 8. Eligibility + legal/IP

- **Eligibility:** age of majority where you live; open internationally **except excluded regions** — examples listed: Brazil, Quebec, Russia, Crimea, Cuba, Iran, North Korea, Syria, and other OFAC-sanctioned regions.
- **IP:** you generally **keep ownership** of your submission, but grant Reddit a **non-exclusive license** to use submitted materials to run/judge the hackathon. You must have rights to everything submitted (no infringing assets/code; no malware).
- **Disqualification risk:** if the project was developed with **financial or preferential support from Reddit/Devpost** (funding, contract work, commercial license, etc.) before the submission period ends.

---

## 9. Devvit Rules gotchas (affect game submissions)

Devvit apps must follow Reddit's developer policies; Devvit Rules emphasize **honesty, privacy/safety, and compliance with Reddit Terms & Policies.**

- Don't facilitate harmful/illegal content or manipulation of Reddit features; provide warnings/labels for mature content where relevant.
- Don't build **restricted-category** apps: gambling, healthcare, financial/crypto products, political, alcohol, drugs, etc.
- **No linking out to external apps** / don't use Devvit as a funnel to off-Reddit versions.

---

## 10. Fastest safe path (practical, from raw brief)

Goal = **valid + judgeable** as fast as possible:

1. Start from an official **Devvit Web template** (React / Phaser / Three.js starters explicitly supported).
2. Implement a **single daily loop** that resets by date (one daily seed + results screen + streak counter). Aligns directly with **Daily Content** + **Polish**.
3. Create a clean **demo post** in a small public test subreddit; first-time players must understand it **without you present** (onboarding matters in their "stand out" list).
4. Write the README like you're handing it to a judge who has **60 seconds**: objective, controls, what changes daily, what's Reddit-native about it.
5. Don't burn time on publishing/review — **upload + playtest** is what they want during the hackathon.

**Explicitly avoid:** "AI slop," overly literal Reddit theming, common unoriginal ideas without a strong twist — and anything that isn't running on Reddit.
