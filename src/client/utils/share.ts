/**
 * DRIFT — share.ts (Phase 8 §8.6)
 * =================================
 * Pure share-text generation (no side effects) + the copy/native-share
 * chain. Format follows Wordle's rules: recognizable, non-spoiling,
 * ego-serving — score and rank are NEVER truncated; the closing hook is
 * the first thing dropped when over SHARE_MAX_LENGTH, then the move grid,
 * then the mutation line abbreviates.
 *
 * Deviation D1 (runbook 22): the rich format (move grid + mutation line)
 * is generated CLIENT-side because moveHistory never leaves the engine —
 * the server's SubmitScoreResponse.shareText (Phase 4 §4.5 step 7) stays
 * as a lightweight fallback for anything without history.
 */
import { SHARE_MAX_LENGTH } from '@shared/constants';
import type { MutationMeta } from '@shared/mutation-meta';
import type { GameResult, PlayerState } from '@shared/types';
import type { MoveRecord } from '../engine/GameEngine';

/** 1 → 1st, 2 → 2nd, 3 → 3rd, 4 → 4th, 11/12/13 → th, 21 → 21st … */
export function ordinalSuffix(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

/** Rank emoji for the share headline (§8.6). */
export function rankEmoji(rank: number): string {
  if (rank === 1) return '🥇';
  if (rank === 2) return '🥈';
  if (rank === 3) return '🥉';
  if (rank <= 10) return '🏅';
  if (rank <= 99) return '📊';
  return '🌱';
}

/**
 * Rank-based "Top N%": smallest N that still contains your rank —
 * rank 42/1203 → Top 4% (same semantics as the server's share string).
 */
export function topPercent(rank: number, totalPlayers: number): number {
  if (totalPlayers <= 0) return 1;
  return Math.floor(((rank - 1) / totalPlayers) * 100) + 1;
}

/**
 * 5-wide move grid: 🟩 match made, ⬛ used without a match (or invalid),
 * ⬜ move never used. Rows of 5 → 3 rows for a 15-move game.
 * `moveHistory === null` (read-only visitor, no history) → null (omit).
 */
export function buildMoveGrid(moveHistory: MoveRecord[] | null, maxMoves: number): string | null {
  if (moveHistory === null) return null;
  const cells: string[] = Array(Math.max(maxMoves, 0)).fill('⬜');
  moveHistory.forEach((move, i) => {
    if (i >= cells.length) return;
    const matched = move.matchesFound.flat().length > 0;
    cells[i] = move.valid && matched ? '🟩' : '⬛';
  });
  const rows: string[] = [];
  for (let r = 0; r * 5 < cells.length; r++) {
    rows.push(cells.slice(r * 5, r * 5 + 5).join(''));
  }
  return rows.join('\n');
}

export interface ShareInput {
  result: GameResult;
  playerState: PlayerState;
  dayNumber: number;
  activeMutations: MutationMeta[];
  moveHistory: MoveRecord[] | null;
  maxMoves: number;
  /** Full post URL when known, else '' → fallbackLink. */
  postUrl: string;
  /** Fallback link text when no post URL (e.g. "r/drift_v2_dev2"). */
  fallbackLink: string;
}

/**
 * Full share text. Order of length-trimming (never score/rank):
 *   1. closing hook line  2. move grid  3. mutation line abbreviates.
 */
export function generateShareText(input: ShareInput): string {
  const { result, playerState, dayNumber, activeMutations, moveHistory, maxMoves } = input;

  const headline = `🧬 DRIFT Day ${dayNumber} — ${result.score}pts (${rankEmoji(result.rank)} #${result.rank})`;

  // Secondary: percentile omitted below 5 players (statistically void);
  // streak omitted at 0 (never share a zero-day streak).
  const secondaryParts: string[] = [];
  if (result.totalPlayers >= 5) {
    secondaryParts.push(`Top ${topPercent(result.rank, result.totalPlayers)}%`);
  }
  if (playerState.streak > 0) secondaryParts.push(`🔥${playerState.streak} day streak`);
  const secondary = secondaryParts.join(' · ');

  const mutationLine =
    activeMutations.length > 0
      ? `Mutations: ${activeMutations.map((m) => m.emoji).join(' ')}`
      : `Mutations: none${dayNumber === 1 ? ' (Day 1)' : ''}`;

  const grid = buildMoveGrid(moveHistory, maxMoves);
  const link = input.postUrl !== '' ? input.postUrl : input.fallbackLink;
  const closing = `Play today's mutation + vote to shape tomorrow → ${link}`;

  const lines = [headline];
  if (secondary !== '') lines.push(secondary);
  lines.push(mutationLine);
  if (grid !== null) lines.push(grid);
  lines.push(closing);

  let text = lines.join('\n');
  if (text.length <= SHARE_MAX_LENGTH) return text;

  // 1) drop the closing hook
  const withoutClosing = lines.filter((l) => l !== closing);
  text = withoutClosing.join('\n');
  if (text.length <= SHARE_MAX_LENGTH) return text;

  // 2) drop the move grid
  const withoutGrid = withoutClosing.filter((l) => l !== grid);
  text = withoutGrid.join('\n');
  if (text.length <= SHARE_MAX_LENGTH) return text;

  // 3) abbreviate the mutation line
  const shortMutations = `Mutations: ×${activeMutations.length}`;
  text = withoutGrid
    .map((l) => (l === mutationLine ? shortMutations : l))
    .join('\n');
  if (text.length <= SHARE_MAX_LENGTH) return text;

  // Absolute guard — headline (score/rank) always survives intact.
  return `${text.slice(0, SHARE_MAX_LENGTH - 1)}…`;
}

// ── Copy / native share chain (§8.6) ──────────────────────────────────────

export type ShareMethod = 'native' | 'clipboard' | 'fallback' | 'manual';

export interface ShareOutcome {
  success: boolean;
  method: ShareMethod;
}

/** Attempt 2: legacy execCommand path (older WebViews). */
async function copyViaExecCommand(text: string): Promise<boolean> {
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const okCopy = document.execCommand('copy');
    document.body.removeChild(textarea);
    return okCopy;
  } catch {
    return false;
  }
}

/**
 * Attempt 1 → clipboard API; Attempt 2 → execCommand; caller shows the
 * manual modal on failure (Attempt 3). `navigator.share` is tried first
 * by shareResult below (native sheet preferred on mobile).
 */
export async function copyShareText(text: string): Promise<ShareOutcome> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return { success: true, method: 'clipboard' };
    }
  } catch {
    // fall through to execCommand
  }
  if (typeof document !== 'undefined' && (await copyViaExecCommand(text))) {
    return { success: true, method: 'fallback' };
  }
  return { success: false, method: 'manual' };
}

/**
 * Preferred path: native share sheet → clipboard. AbortError (user
 * dismissed the sheet) is NOT an error — treated as success so the UI
 * shows no failure toast.
 */
export async function shareResult(text: string): Promise<ShareOutcome> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ text });
      return { success: true, method: 'native' };
    } catch (error) {
      const name = (error as { name?: string }).name;
      if (name === 'AbortError') return { success: true, method: 'native' };
      // non-abort failure → clipboard fallback below
    }
  }
  return copyShareText(text);
}
