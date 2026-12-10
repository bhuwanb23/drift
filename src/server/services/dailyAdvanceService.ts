/**
 * DRIFT — dailyAdvanceService (Phase 10 §10.1)
 * ==============================================
 * The ONLY function in the system that runs without a user: the midnight
 * UTC world advance, also driven by the mod-menu force-advance. Three
 * principles (Phase 10 intro) are load-bearing here:
 *
 *  1. Idempotency — a retry/duplicate must never double-apply anything.
 *     Guards: `lastAdvanceKey` window (duplicate of a FINISHED advance),
 *     nextDay-config existence (resume an INTERRUPTED one), `includes()`
 *     before every list mutation, last-node DNA/history checks, postId +
 *     comment markers for the community actions.
 *  2. Atomic progression — `drift:day` is written LAST among state keys
 *     (Step 6). Everything for Day N+1 exists before players can see it;
 *     a failure before Step 6 leaves a resumable partial state instead of
 *     a frozen clock.
 *  3. Fail gracefully — tallying failure ⇒ zero-vote silent skip; post or
 *     comment failure ⇒ logged, partial success, clock stays advanced.
 *     Never throws: routes always answer 200 (Devvit retries non-2xx).
 *
 * Platform adaptations (D-notes in runbook 24): activeMutations is a JSON
 * STRING (no LIST commands) so lPush/lRem become read-modify-write with
 * `includes()` guards; oldest-first append = the spec's rPush recommendation.
 */
import type { RedisClient } from '@devvit/web/server';
import {
  DAY_KEY_TTL_SECONDS,
  MAX_ACTIVE_MUTATIONS,
} from '@shared/constants';
import { MUTATION_META } from '@shared/mutation-meta';
import type { DayConfig, DNANode, MutationId } from '@shared/types';
import {
  activeMutationsKey,
  currentDayKey,
  dnaKey,
  evolutionCommentKey,
  lastAdvanceKey,
  mutationHistoryKey,
  postIdKey,
} from '../utils/redis-keys';
import { generateDayConfig, getDayConfig, getCurrentDay } from './gameService';
import { getTotalPlayers } from './scoreService';
import { getWinningMutation } from './voteService';

/** Minimal Reddit surface the advance needs (real client + test mock). */
export interface RedditGate {
  submitCustomPost(opts: { title: string; subredditName: string }): Promise<{ id: string }>;
  submitComment(opts: { id: string; text: string }): Promise<unknown>;
}

export interface AdvanceOptions {
  /** Duplicate-suppression window: 2h scheduler, 5min force-advance. */
  windowMs: number;
  subredditName: string;
  source: 'scheduler' | 'menu';
}

export interface DailyAdvanceResult {
  success: boolean;
  message?: string;
  previousDay?: number;
  newDay?: number;
  winner?: MutationId | null;
  postId?: string | null;
  postCreated?: boolean;
  commentPosted?: boolean;
  /** True only when the active list actually changed this run. */
  mutationApplied?: boolean;
  totalVotes?: number;
  totalPlayers?: number;
}

const HOUR_MS = 60 * 60 * 1000;
export const SCHEDULER_WINDOW_MS = 2 * HOUR_MS;
export const FORCE_WINDOW_MS = 5 * 60 * 1000;

/** Read activeMutationsKey (JSON STRING) — missing/junk ⇒ []. */
async function readActive(redis: RedisClient): Promise<MutationId[]> {
  const raw = await redis.get(activeMutationsKey());
  if (raw === undefined) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MutationId[]) : [];
  } catch (error) {
    console.error('[advance] activeMutations unreadable — treating as []:', error);
    return [];
  }
}

function parseJsonArray<T>(raw: string | undefined): T[] {
  if (raw === undefined) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

/** §10.2 title formats. Extinction outranks the emoji list. */
export function buildPostTitle(day: number, config: DayConfig): string {
  if (config.isExtinction) {
    return `🧬 DRIFT — Day ${day} | ☠️ EXTINCTION EVENT — Vote to Remove a Mutation`;
  }
  if (config.activeMutations.length === 0) {
    return `🧬 DRIFT — Day ${day} | The Grid Is Quiet`;
  }
  const emojis = config.activeMutations
    .map((id) => MUTATION_META[id].emoji)
    .join(' ');
  return `🧬 DRIFT — Day ${day} | Mutations: ${emojis}`;
}

interface CommentInput {
  nextDay: number;
  postUrl: string;
  winner: MutationId | null;
  winnerVotes: number;
  totalVotes: number;
  action: 'added' | 'removed' | 'none';
  active: MutationId[];
  /** Winner won but the list was at capacity — nothing changed. */
  capacityBlocked: boolean;
}

/** §10.3 evolution-comment formats (add / remove / no-vote / capacity). */
export function buildEvolutionComment(input: CommentInput): string {
  const emojis = input.active.map((id) => MUTATION_META[id].emoji).join(' ');
  const playLine = `▶ **Play Day ${input.nextDay}** → ${input.postUrl}`;

  if (input.winner === null || input.action === 'none') {
    return [
      '🧬 DRIFT continues...',
      '',
      'No votes were cast yesterday. The grid remains unchanged.',
      '',
      `Today's mutations: ${emojis}`,
      '',
      playLine,
    ].join('\n');
  }

  const meta = MUTATION_META[input.winner];
  const pct =
    input.totalVotes > 0
      ? Math.round((input.winnerVotes / input.totalVotes) * 100)
      : 0;
  const stats = `${input.totalVotes} players voted. ${input.winnerVotes} ${
    input.action === 'removed' ? 'chose to remove' : 'chose'
  } ${meta.name} (${pct}%).`;

  if (input.capacityBlocked) {
    return [
      '🧬 **The vote is in — but the grid is full.**',
      '',
      `**${meta.emoji} ${meta.name}** won today's vote, but DRIFT is at its mutation capacity. Nothing changed.`,
      '',
      `Today's mutations: ${emojis}`,
      '',
      playLine,
      '',
      stats,
    ].join('\n');
  }

  if (input.action === 'removed') {
    return [
      '☠️ **EXTINCTION EVENT — A mutation has been destroyed!**',
      '',
      `**${meta.emoji} ${meta.name}** has been removed from DRIFT.`,
      '',
      `The survivors: ${emojis}`,
      '',
      playLine,
      '',
      stats,
    ].join('\n');
  }

  return [
    '🧬 **The game has evolved!**',
    '',
    `**${meta.emoji} ${meta.name}** has entered DRIFT.`,
    '',
    `*"${meta.flavourText}"*`,
    '',
    `Today's mutations: ${emojis}`,
    '',
    playLine,
    '',
    stats,
  ].join('\n');
}

interface EvolutionInput {
  day: number;
  winner: MutationId;
  action: 'added' | 'removed';
  winnerVotes: number;
  totalVotes: number;
}

/**
 * Step 4 — append the DNA node + the mutation-history entry (the latter
 * is Rule 2's cooldown source from §9.1 — without it, removals never
 * cool down in production). Both appends are guarded so a retry after a
 * partial run cannot duplicate them.
 */
async function appendEvolution(
  redis: RedisClient,
  input: EvolutionInput
): Promise<void> {
  const meta = MUTATION_META[input.winner];

  const dna = parseJsonArray<DNANode>(await redis.get(dnaKey()));
  const lastDna = dna[dna.length - 1];
  if (!(lastDna && lastDna.day === input.day && lastDna.mutationId === input.winner)) {
    dna.push({
      day: input.day,
      mutationId: input.winner,
      action: input.action,
      emoji: meta.emoji,
      name: meta.name,
      voteCount: input.winnerVotes,
      totalVotes: input.totalVotes,
    });
    await redis.set(dnaKey(), JSON.stringify(dna));
  }

  type HistoryEntry = { day: number; action: string; mutationId: MutationId };
  const history = parseJsonArray<HistoryEntry>(await redis.get(mutationHistoryKey()));
  const lastEntry = history[history.length - 1];
  if (!(lastEntry && lastEntry.day === input.day && lastEntry.mutationId === input.winner)) {
    history.push({ day: input.day, action: input.action, mutationId: input.winner });
    await redis.set(mutationHistoryKey(), JSON.stringify(history));
  }
}

/**
 * The full 10-step daily advance (§10.1). Safe to call from the cron
 * route, the force-advance menu item, or a test — never throws.
 */
export async function runDailyAdvance(
  redis: RedisClient,
  reddit: RedditGate,
  opts: AdvanceOptions
): Promise<DailyAdvanceResult> {
  try {
    const now = Date.now();

    // ── Step 1 — read current state (not-initialized ⇒ benign no-op) ──
    const rawDay = await redis.get(currentDayKey());
    if (rawDay === undefined) {
      return { success: true, message: 'App not initialized — run onAppInstall first' };
    }
    const currentDay = await getCurrentDay(redis);
    const currentConfig = await getDayConfig(redis, currentDay);
    if (currentConfig === null) {
      return { success: true, message: 'App not initialized — run onAppInstall first' };
    }
    const nextDay = currentDay + 1;
    const existingNext = await getDayConfig(redis, nextDay);

    // ── Step 0 — idempotency: a finished advance inside the window ⇒
    // duplicate fire (cron retry / double-tap). Install never sets this
    // key, so force-advance right after install still works. ──
    const lastRaw = await redis.get(lastAdvanceKey());
    if (lastRaw !== undefined) {
      const last = parseInt(lastRaw, 10);
      if (Number.isFinite(last) && now - last >= 0 && now - last < opts.windowMs) {
        return {
          success: true,
          message: `Already advanced — skipping (Day ${currentDay} set ${Math.round(
            (now - last) / 1000
          )}s ago)`,
        };
      }
    }

    // ── Step 1 (cont) — outcome inputs; reads are safe to repeat ──
    const outcome = await getWinningMutation(redis, currentDay, currentConfig.seed);
    const totalPlayers = await getTotalPlayers(redis, currentDay);

    let mutationApplied = false;
    let capacityBlocked = false;

    if (existingNext === null) {
      // ── Steps 2–3 — resolve + apply (idempotent guards) ──
      if (outcome.winner !== null) {
        const active = await readActive(redis);
        const isExtinction = currentConfig.isExtinction;
        let changed = false;
        if (isExtinction) {
          if (active.includes(outcome.winner)) {
            const idx = active.indexOf(outcome.winner);
            active.splice(idx, 1); // remove one occurrence (lRem semantics)
            changed = true;
          } else {
            // Already removed by a partial earlier run (Guard 5 guarantees
            // the winner was active at vote time) — heal, don't duplicate.
            console.warn(
              `[advance] Day ${currentDay}: extinction winner ${outcome.winner} already absent — heal history only`
            );
          }
        } else if (active.includes(outcome.winner)) {
          // Retry after a partial run — already applied, do NOT duplicate.
          console.warn(
            `[advance] Day ${currentDay}: winner ${outcome.winner} already active — skip re-add`
          );
        } else if (active.length >= MAX_ACTIVE_MUTATIONS) {
          capacityBlocked = true;
          console.warn(
            `[advance] Day ${currentDay}: Active mutation cap reached. Winner ${outcome.winner} not added.`
          );
        } else {
          active.push(outcome.winner); // oldest-first append (rPush-equivalent)
          changed = true;
        }

        if (changed) {
          await redis.set(activeMutationsKey(), JSON.stringify(active));
          mutationApplied = true;
        }
        // Step 4 — DNA + history. Runs even when the list write above was
        // skipped as "already applied": a crash BETWEEN Step 3 and Step 4
        // leaves exactly that state, and the appendEvolution day-guard
        // makes the heal idempotent. Capacity-blocked runs wrote nothing,
        // so they must not claim a DNA event.
        if (!capacityBlocked) {
          await appendEvolution(redis, {
            day: currentDay,
            winner: outcome.winner,
            action: isExtinction ? 'removed' : 'added',
            winnerVotes: outcome.winnerVotes,
            totalVotes: outcome.totalVotes,
          });
        }
      }

      // ── Step 5 — Day N+1 config + mirrored ballot (TTL 8d) ──
      await generateDayConfig(redis, nextDay);
    } else {
      console.log(
        `[advance] Day ${nextDay} config exists — resuming interrupted advance (skipping Steps 2–5)`
      );
    }

    // ── Step 6 — CLOCK LAST (point of no return) + duplicate marker ──
    await redis.set(currentDayKey(), String(nextDay));
    await redis.set(lastAdvanceKey(), String(now));

    // Everything below is community-facing and must never roll back Step 6.
    const nextConfig = (await getDayConfig(redis, nextDay)) ?? existingNext;
    const activeNow = await readActive(redis);

    // ── Step 7 — create Day N+1's post (non-critical) ──
    let postId: string | null = await redis.get(postIdKey(nextDay)) ?? null;
    let postCreated = false;
    if (postId === null && nextConfig !== null) {
      try {
        const title = buildPostTitle(nextDay, nextConfig);
        const post = await reddit.submitCustomPost({
          title,
          subredditName: opts.subredditName,
        });
        postId = post.id;
        const key = postIdKey(nextDay);
        await redis.set(key, postId);
        await redis.expire(key, DAY_KEY_TTL_SECONDS);
        postCreated = true;
      } catch (error) {
        // Do NOT roll back — mod can recreate via "Create DRIFT Daily Post".
        console.error(
          `[advance] Post creation failed for Day ${nextDay}. Subreddit: ${opts.subredditName}. Error: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
    }

    // ── Step 8 — evolution comment on yesterday's post (non-critical,
    // idempotent via evolutionCommentKey) ──
    let commentPosted = false;
    const yesterdayPostId = await redis.get(postIdKey(currentDay));
    const commentDone = await redis.get(evolutionCommentKey(nextDay));
    if (
      commentDone === undefined &&
      yesterdayPostId !== undefined &&
      postId !== null &&
      nextConfig !== null
    ) {
      try {
        const text = buildEvolutionComment({
          nextDay,
          postUrl: `https://www.reddit.com/r/${opts.subredditName}/comments/${postId}`,
          winner: outcome.winner,
          winnerVotes: outcome.winnerVotes,
          totalVotes: outcome.totalVotes,
          action:
            outcome.winner === null
              ? 'none'
              : currentConfig.isExtinction
                ? 'removed'
                : 'added',
          active: activeNow,
          capacityBlocked,
        });
        await reddit.submitComment({ id: yesterdayPostId, text });
        const marker = evolutionCommentKey(nextDay);
        await redis.set(marker, '1');
        await redis.expire(marker, DAY_KEY_TTL_SECONDS);
        commentPosted = true;
      } catch (error) {
        console.error(
          `[advance] Evolution comment failed on post ${yesterdayPostId}: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
    }

    // ── Step 9 — summary (the log is the error channel for /internal) ──
    console.log(
      `[advance] Day ${currentDay} → Day ${nextDay} complete. Winner: ${
        outcome.winner ?? 'none'
      }. Post: ${postId ?? 'failed'}. Comment: ${commentPosted}. Total votes: ${
        outcome.totalVotes
      }/${totalPlayers}.`
    );

    return {
      success: true,
      previousDay: currentDay,
      newDay: nextDay,
      winner: outcome.winner,
      postId,
      postCreated,
      commentPosted,
      mutationApplied,
      totalVotes: outcome.totalVotes,
      totalPlayers,
    };
  } catch (error) {
    // Never throw — routes answer 200 either way (§10.1 critical rule).
    console.error('[advance] daily-advance failed:', error);
    return {
      success: false,
      message: `Advance failed: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}
