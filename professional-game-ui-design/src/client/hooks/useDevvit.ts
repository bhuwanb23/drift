// ─────────────────────────────────────────────────────────────
// useDevvit — client ⇄ server bridge.
// In production this talks to Devvit's /api/* endpoints. Here it is a faithful local mock
// (localStorage + a seeded fake leaderboard) so every state of the UI can be exercised:
//   • InitResponse with todayResult (Phase 5 amendment)
//   • submitScore with latency, network failure, "response lost" (→ 409 on retry)
//   • one-vote-per-day
// ─────────────────────────────────────────────────────────────
import { mulberry32 } from '../../shared/rng';
import { MAX_DAY, MUTATIONS, VOTE_CANDIDATES, getDayConfig, isExtinctionDay } from '../../shared/mutations';
import type { GameResult, InitResponse, MutationMeta, SubmitResponse } from '../../shared/types';
import { TILE_COLORS } from '../utils/colors';

export type FailMode = 'none' | 'network' | 'lost';

export class SubmitError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

interface Stored {
  played: Record<number, { result: GameResult; standing: SubmitResponse }>;
  votes: Record<number, string>;
  selectedDay: number;
  failMode: FailMode;
}

const KEY = 'drift.v2';
const USERNAME = 'u/you';

let memory: Stored = { played: {}, votes: {}, selectedDay: 1, failMode: 'none' };

function load(): Stored {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) memory = { ...memory, ...(JSON.parse(raw) as Partial<Stored>) };
  } catch {
    /* storage unavailable → memory only */
  }
  return memory;
}
function save(next: Stored) {
  memory = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// ── Fake leaderboard ───────────────────────────────────────────
const TOTAL_PLAYERS_BASE = 1180;

function leaderboard(day: number): number[] {
  const rng = mulberry32(day * 977 + 13);
  const total = TOTAL_PLAYERS_BASE + Math.floor(rng() * 160);
  const scores: number[] = [];
  for (let i = 0; i < total; i++) scores.push(Math.round((260 + Math.pow(rng(), 1.55) * 4300) / 10) * 10);
  return scores.sort((a, b) => b - a);
}

function buildStanding(result: GameResult): SubmitResponse {
  const board = leaderboard(result.dayNumber);
  const higher = board.filter((s) => s > result.score).length;
  const total = board.length + 1;
  const rank = higher + 1;
  const percentile = Math.max(1, Math.ceil((rank / total) * 100));
  const grid = result.finalBoard.map((row) => row.map((c) => TILE_COLORS[c].emoji).join('')).join('\n');
  const mutEmoji = result.mutations.map((m) => MUTATIONS[m].emoji).join('');
  const shareText = [
    `DRIFT · Day ${result.dayNumber} ${mutEmoji}`.trim(),
    `🏆 ${result.score.toLocaleString('en-US')} pts · #${rank.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} (Top ${percentile}%)`,
    grid,
    'Can you beat me? r/drift',
  ].join('\n');
  return { rank, percentile, totalPlayers: total, shareText };
}

// ── Votes ──────────────────────────────────────────────────────
export interface VoteOption {
  id: string;
  label: string;
  emoji: string;
  description: string;
  accent: string;
}
export interface VoteState {
  title: string;
  subtitle: string;
  options: VoteOption[];
  tallies: Record<string, number>;
  total: number;
  votedFor: string | null;
}

function voteOptions(day: number): { title: string; subtitle: string; metas: MutationMeta[] } {
  if (isExtinctionDay(day)) {
    return {
      title: 'Which mutation goes extinct?',
      subtitle: 'Today is Extinction Day. The most-voted mutation is retired forever.',
      metas: getDayConfig(day).mutations.slice(0, 4).map((id) => MUTATIONS[id]),
    };
  }
  return {
    title: 'Evolve tomorrow’s board',
    subtitle: 'Vote for the next mutation to join the DNA strand.',
    metas: VOTE_CANDIDATES.map((id) => MUTATIONS[id]),
  };
}

function getVoteState(day: number): VoteState {
  const { title, subtitle, metas } = voteOptions(day);
  const rng = mulberry32(day * 4421 + 7);
  const tallies: Record<string, number> = {};
  metas.forEach((m) => {
    tallies[m.id] = 120 + Math.floor(rng() * 520);
  });
  const votedFor = load().votes[day] ?? null;
  if (votedFor && tallies[votedFor] !== undefined) tallies[votedFor] += 1;
  const total = Object.values(tallies).reduce((a, b) => a + b, 0);
  return {
    title,
    subtitle,
    options: metas.map((m) => ({ id: m.id, label: m.name, emoji: m.emoji, description: m.description, accent: m.accent })),
    tallies,
    total,
    votedFor,
  };
}

// ── Public API ─────────────────────────────────────────────────
function streakFor(day: number, played: Stored['played']): number {
  let d = played[day] ? day : day - 1;
  let n = 0;
  while (d >= 1 && played[d]) {
    n++;
    d--;
  }
  return n;
}

function getInitSync(day: number): InitResponse {
  const s = load();
  const entry = s.played[day];
  return {
    dayNumber: day,
    username: USERNAME,
    hasPlayedToday: !!entry,
    hasVotedToday: s.votes[day] !== undefined,
    todayResult: entry?.result ?? null,
    todayStanding: entry?.standing ?? null,
    streak: streakFor(day, s.played),
    votedFor: s.votes[day] ?? null,
  };
}

export interface DaySummary {
  day: number;
  played: boolean;
  score: number | null;
  mutationEmojis: string[];
  isExtinction: boolean;
}

const api = {
  /** Async init (simulated latency) — used on first load */
  async init(day: number): Promise<InitResponse> {
    await sleep(650);
    return getInitSync(day);
  },
  getInitSync,

  async submitScore(result: GameResult): Promise<SubmitResponse> {
    await sleep(1100);
    const s = load();

    // Server-side double-play guard
    if (s.played[result.dayNumber]) throw new SubmitError('Already played today', 409);

    if (s.failMode === 'network') {
      save({ ...s, failMode: 'none' });
      throw new SubmitError('Network error', 0);
    }

    const standing = buildStanding(result);
    const saved: Stored = { ...s, played: { ...s.played, [result.dayNumber]: { result, standing } } };

    if (s.failMode === 'lost') {
      // Server received it, but the response never made it back
      save({ ...saved, failMode: 'none' });
      throw new SubmitError('Response lost', 0);
    }
    save(saved);
    return standing;
  },

  getVoteState,
  castVote(day: number, optionId: string): VoteState {
    const s = load();
    if (s.votes[day] === undefined) save({ ...s, votes: { ...s.votes, [day]: optionId } });
    return getVoteState(day);
  },

  getDaySummaries(): DaySummary[] {
    const s = load();
    return Array.from({ length: MAX_DAY }, (_, i) => {
      const day = i + 1;
      const cfg = getDayConfig(day);
      return {
        day,
        played: !!s.played[day],
        score: s.played[day]?.result.score ?? null,
        mutationEmojis: cfg.mutations.map((m) => MUTATIONS[m].emoji),
        isExtinction: cfg.isExtinction,
      };
    });
  },

  getSelectedDay: () => Math.min(MAX_DAY, Math.max(1, load().selectedDay)),
  setSelectedDay(day: number) {
    save({ ...load(), selectedDay: day });
  },
  getFailMode: () => load().failMode,
  setFailMode(mode: FailMode) {
    save({ ...load(), failMode: mode });
  },
  resetAll() {
    save({ played: {}, votes: {}, selectedDay: 1, failMode: 'none' });
  },
};

export function useDevvit() {
  return api;
}
