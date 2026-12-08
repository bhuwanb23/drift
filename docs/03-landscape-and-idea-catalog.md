# 03 — Landscape: Existing Games, Competitors & the Idea Catalog

Raw analysis of what already exists (so we don't duplicate), the full mega-idea list, top recommendations, and what not to build.

---

## PART 1 — What already exists on Devvit (don't duplicate)

**Existing Devvit games with UGC:** r/flappygoose, r/pixelary, r/riddonkulous, r/leapcraft, r/Spottit.

**Existing Devvit games with daily challenges:** r/hotandcold, r/colorpuzzlegame, r/syllo, r/pocketgrids.

**Reddit's official repos:** `devvit-corridor` (top-down shooter), `devvit-chipped` (break rocks/find minerals), `devvit-fiddlesticks` (competitive pick-up sticks), `devvit-snoosings` (singing-player game), `devvit-subterrane` (roll dice in the dungeon).

---

## PART 2 — What competitors in THIS hackathon are building (GitHub)

| Project | Concept |
|---------|---------|
| **Carry-On** | Every day everyone gets the same trip, same 12 items, same 7 kg cabin bag — pack the most useful things |
| **SUMMIT** | One puzzle/day, ~2 min, streaks, daily leaderboard, shareable emoji trail |
| **Daily Digits** | A daily number puzzle |
| **Daily Circuit** | Daily puzzle game — same board for everyone, one completed play per day |
| **Daily Detour** | Bite-sized daily puzzle game |

**Pattern:** almost everyone is doing **abstract solo puzzles** (number, path, grid). Very few tap **Reddit-native behaviors.** → This is the gap.

---

## PART 3 — The mega idea list (raw catalog)

### CATEGORY A — "Gamify what Redditors already do" *(highest "Reddit-y" potential)*

| # | Idea | Core mechanic | Why it's Reddit-native |
|---|------|---------------|------------------------|
| 1 | **Daily Verdict** | Read a short moral dilemma → vote YTA/NTA/ESH/NAH → see if you match the community majority | AITA is Reddit's most viral format; gamifies the judgment instinct with a daily fresh scenario + score |
| 2 | **Title Court** | See a post title → guess if it got upvoted or downvoted (and how much) → daily set of 10 | Based on 73% voting on title alone — now make that a game |
| 3 | **Rank the Thread** | 5 comments from a real (anonymized) thread → sort them by actual upvote order | "Think you know what the hivemind likes? Prove it." |
| 4 | **SubReddit Roulette** | See a post → guess which subreddit it came from (4 options) | Tests how well you know Reddit culture; daily rounds |
| 5 | **Predict the Ratio** | Predict the upvote % (controversial ≈50%, popular 95%+) | Based on Reddit's actual upvote-ratio mechanic |
| 6 | **Who Said It?** | Quote → Redditor, celebrity, historical figure, or AI-generated? | Reddit's obsession with authenticity vs bots |
| 7 | **The Hivemind Game** | Answer a question → score ONLY if you match the most common answer from today's players | Family Feud where the "survey" is today's Reddit players |
| 8 | **Daily Debate** | Pick a side → best 1-sentence argument → community votes → daily leaderboard | r/changemyview as a competitive daily game |
| 9 | **Flair or Fake** | See user flairs → guess which subreddit they belong to | Flair culture is unique to Reddit |
| 10 | **Comment Chain** | One word per player, daily theme constraint → best chain wins by votes | r/askouija meets r/WritingPrompts |

### CATEGORY B — Daily puzzle games with a Reddit twist

| # | Idea | Core mechanic | Reddit twist |
|---|------|---------------|--------------|
| 11 | **Daily Detective** | 5 clues/day → identify mystery subreddit/topic/person | r/whatisthisthing, gamified with scoring |
| 12 | **Pixel Wars (mini r/place)** | Daily 20×20 canvas, 5 pixels each; everyone's pixels combine; score for most artistic quadrant | r/place but daily and micro-sized |
| 13 | **Snoo Builder** | Daily prompt ("Snoo for: a pirate who codes") → drag-and-drop parts → community votes | Uses Reddit's Snoovatar identity system |
| 14 | **Karma Clicker** | Incremental/idle: earn karma from good "choices" in simulated Reddit scenarios | Gamifies the karma system directly |
| 15 | **Daily Crossreddit** | Crossword where every clue references Reddit culture, memes, subreddit names, famous posts | Daily puzzle, deeply Reddit |
| 16 | **Thread Untangler** | Scrambled comments → reconnect replies to their parent comments | Literally gamifying thread structure |
| 17 | **Award Rush** | Limited "awards" for scrolling posts → maximize score by matching community awards | Gamifies the awards system |
| 18 | **Mod Simulator** | Daily: remove this post? ban this user? pin this comment? → score vs what real mods did | Every Redditor thinks they'd be a better mod |

### CATEGORY C — Social / multiplayer games

| # | Idea | Core mechanic | Why it works |
|---|------|---------------|--------------|
| 19 | **Daily Alliance** | Randomly assigned Team Upvote or Team Downvote daily; challenges earn team points | Faction-based daily competition |
| 20 | **Subreddit Survivor** | Daily vote to eliminate a subreddit from a bracket; points for picking the survivor | Brackets + community voting |
| 21 | **The Lurker's Game** | Designed for lurkers: no typing, just tapping/choosing; daily visual puzzles; lurker streaks | Directly addresses the 90% lurker population |
| 22 | **Consensus** | "Name something that…" → score if you match another player but NOT if everyone says it | Scattergories-meets-hivemind |
| 23 | **Thread Wars** | Two topics, two teams, best comment wins by cross-vote | Competitive commentary |

### CATEGORY D — Knowledge / trivia games

| # | Idea | Core mechanic | Daily element |
|---|------|---------------|---------------|
| 24 | **TIL Quiz** | 5 TIL facts/day → real r/todayilearned posts or fake? | Fresh content daily |
| 25 | **WikiRace on Reddit** | Start at one sub → click related subs → reach target in fewest clicks | WikiRace for Reddit's ecosystem |
| 26 | **Year Guesser** | See a post (screenshot style) → guess the year it was posted | Reddit archaeology |
| 27 | **Karma Predictor** | Post at "0 minutes old" → predict karma in 24h; closest wins | Posts get most votes in first 24h |

### CATEGORY E — Creative / generative games

| # | Idea | Core mechanic | Daily element |
|---|------|---------------|---------------|
| 28 | **Daily Doodle Duel** | Drawing prompt → draw in 60s → community votes → leaderboard | r/pixelary-style, competitive |
| 29 | **Caption This** | Daily image → funniest caption wins by votes | r/funny distilled into a game |
| 30 | **Two Truths & A Lie** | Write 3 "facts" on today's topic → others guess the lie | Party game + daily topics |
| 31 | **Story Roulette** | Daily first sentence → one sentence each → best thread by votes/AI pick | Collaborative storytelling |

### CATEGORY F — Strategy / resource games

| # | Idea | Core mechanic | Daily element |
|---|------|---------------|---------------|
| 32 | **Upvote Economy** | 100 upvotes/day to "invest" in posts; portfolio grows if posts do well | Stock market, Reddit content |
| 33 | **Mod Tycoon** | Run a simulated sub; daily events (spam wave, viral post, controversy); grow the sub | Management sim |
| 34 | **Karma Dungeon** | Daily roguelike: rooms are Reddit scenarios; good choices = karma = deeper floors | Daily run, Reddit theming |
| 35 | **Flair Collector** | Daily challenges → unique collectible flairs → trade with players | Collectibles via flair system |

---

## PART 4 — Top 5 recommendations (from raw analysis)

| Rank | Concept | Why it wins |
|------|---------|-------------|
| 🥇 1 | **Daily Verdict** (AITA) | Gamifies Reddit's most viral behavior; 80%+ of AITA posts involve an identifiable relationship — content writes itself; daily dilemma + consensus score + streaks; no competitor doing it |
| 🥈 2 | **The Hivemind Game** | Pure Reddit DNA — the game IS the community; score depends on matching other players; changes daily because players change; infinite replayability, zero content burden |
| 🥉 3 | **Title Court** | Based on real research (73% title-only voting); 10 titles ≈ 2 min; seeded/anonymized real data; satisfying reveal; shareable results |
| 4 | **Daily Detective** | Tests Reddit cultural knowledge; easy to build; automatic daily variety; feels native |
| 5 | **Pixel Wars** | r/place caused Reddit's all-time peak DAU; daily + small-scale collective creation *is* the game |

> **Note:** these were pre-DRIFT picks. The final decision (documented in 04/05) is **DRIFT**, which synthesizes the strongest signals: community-as-designer (voting = Reddit's core mechanic), daily freshness with zero content burden, and r/place-style collective ownership.

---

## PART 5 — What NOT to build

- ❌ **Another number puzzle** — Summit, Daily Digits already exist
- ❌ **Another path/grid puzzle** — Daily Circuit, Daily Detour already exist
- ❌ **A Wordle clone** — explicitly warned against
- ❌ **Anything not on Reddit** — you cannot place if it isn't built with Devvit/running on Reddit

**The gap:** the competition is flooded with abstract solo puzzles. Judges want **"Reddit-y"** — games that could ONLY exist on Reddit, that use the community as a game mechanic, and that make players feel part of something bigger.
