/**
 * DRIFT — Results (Phase 8 §8.1/§8.2)
 * ======================================
 * The ceremony, not a report: a full-screen overlay that slides up over
 * the dimmed final board (blur + 0.3 opacity) and reveals its data on a
 * staggered CSS-delay timeline — score hero → rank → tier → breakdown →
 * stats → streak → share → vote CTA last (it arrives when the player
 * has absorbed everything else).
 *
 * Rank/tier logic (§8.2) lives in exported pure functions so the test
 * suite can assert all 8 tiers, the percentile guard, and the edge cases
 * (rank 1 banner, single player, <10 "Early player") directly.
 *
 * Reduced motion: the global media rule collapses reveal animations to
 * instant — identical content, ceremony removed.
 */
/* eslint-disable react-refresh/only-export-components -- pure rank/tier
   helpers are exported for the verification suite alongside the component */
import { useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { DayConfig, GameResult, MutationId, PlayerState, VoteResponse } from '@shared/types';
import type { MutationMeta } from '@shared/mutation-meta';
import { formatScore, useCountUp } from '../hooks/useCountUp';
import { shareResult } from '../utils/share';
import { ScoreBreakdown } from './ScoreBreakdown';
import { Streak } from './Streak';
import { Leaderboard } from './Leaderboard';
import { MutationVote } from './MutationVote';

// ── §8.2 pure logic ───────────────────────────────────────────────────────

/** Math.round(((total − rank) / total) * 100) with the NaN guard. */
export function percentileOf(rank: number, totalPlayers: number): number {
  if (totalPlayers <= 0) return 0;
  return Math.round(((totalPlayers - rank) / totalPlayers) * 100);
}

export interface TierSpec {
  name: string;
  icon: string;
  message: string;
}

/**
 * Eight tiers by percentile. `{top}` in messages = 100 − percentile + 1
 * per the spec's literal formula (runbook 22 D-note: this yields e.g.
 * percentile 97 → "Top 4%").
 */
export function tierForPercentile(percentile: number): TierSpec {
  const top = 100 - percentile + 1;
  if (percentile >= 100) {
    return { name: 'Solo', icon: '🥇', message: 'You are today’s DRIFT. Alone at the top.' };
  }
  if (percentile >= 95) {
    return { name: 'Apex', icon: '🏆', message: `Top ${top}%. The board bent to your will.` };
  }
  if (percentile >= 85) {
    return { name: 'Elite', icon: '🔮', message: `Top ${top}%. Chaos, mastered.` };
  }
  if (percentile >= 70) {
    return { name: 'Sharp', icon: '⚡', message: `Top ${top}%. You read the grid.` };
  }
  if (percentile >= 50) {
    return {
      name: 'Solid',
      icon: '🎯',
      message: 'Above average. The mutations didn’t break you.',
    };
  }
  if (percentile >= 30) {
    return {
      name: 'Learning',
      icon: '🌱',
      message: 'The grid is a living thing. You’re learning its language.',
    };
  }
  if (percentile >= 10) {
    return {
      name: 'Rough',
      icon: '🌫️',
      message: 'Rough day. The mutations were unkind, or the grid was.',
    };
  }
  return {
    name: 'Novice',
    icon: '🎲',
    message: 'Sometimes DRIFT wins. Tomorrow is a different game.',
  };
}

/** Player-count formatting: 1,234 commas; 10k+ → "1.2k" (rank stays exact). */
export function formatCount(n: number): string {
  if (n > 9999) return `${(n / 1000).toFixed(1)}k`;
  return n.toLocaleString('en-US');
}

// ── Component ─────────────────────────────────────────────────────────────

export interface ResultsProps {
  result: GameResult;
  playerState: PlayerState;
  dayConfig: DayConfig;
  /** Pre-built by App via generateShareText (§8.6). */
  shareText: string;
  /** True when re-reading an already-played result (no fresh ceremony). */
  isReadOnly: boolean;
  /** Context line + vote flow (Phase 9 §9.2 — vote lives IN this panel). */
  activeMutations: MutationMeta[];
  userVotedFor: MutationId | null;
  initialTallies: Record<string, number> | null;
  onVoteSuccess: (response: VoteResponse) => void;
  onLeaderboardPress: () => void;
}

/** Reveal-timeline delays (ms) — §8.1 table. */
const DELAY = {
  score: 200,
  rank: 600,
  tier: 800,
  breakdown: 900,
  stats: 1000,
  streak: 1200,
  share: 1400,
  leaderboard: 1500,
  vote: 1600,
} as const;

const reveal = (delay: number): { className: string; style: { animationDelay: string } } => ({
  className: 'reveal',
  style: { animationDelay: `${delay}ms` },
});

const Confetti = () => (
  <span className="rank-confetti" aria-hidden="true">
    {Array.from({ length: 12 }, (_, i) => (
      <span key={i} className="confetti-bit" style={{ '--c-i': i } as CSSProperties} />
    ))}
  </span>
);

export const Results = ({
  result,
  playerState,
  dayConfig,
  shareText,
  isReadOnly,
  activeMutations,
  userVotedFor,
  initialTallies,
  onVoteSuccess,
  onLeaderboardPress,
}: ResultsProps) => {
  const [copied, setCopied] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  // Phase 9: the CTA scrolls the vote section into view (§9.2) instead
  // of navigating — results stay visible while voting.
  const voteSectionRef = useRef<HTMLDivElement>(null);

  const score = useCountUp(result.score);
  const percentile = result.percentile;
  const total = result.totalPlayers;
  const isRank1 = result.rank === 1;
  const isFirstPlayer = total === 1;
  const earlyPlayer = total < 10 && !isFirstPlayer; // <10 → suppress tier

  // Dev invariant: receipt always sums to the score.
  if (result.scoreBreakdown.total !== result.score) {
    console.assert(
      false,
      `[Results] breakdown.total (${result.scoreBreakdown.total}) !== score (${result.score})`
    );
  }

  const showToast = (message: string): void => {
    setToast(message);
    window.setTimeout(() => setToast(null), 2000);
  };

  const onShare = async (): Promise<void> => {
    const outcome = await shareResult(shareText);
    if (outcome.success && outcome.method === 'manual') {
      setManualOpen(true);
      return;
    }
    if (outcome.success) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 3000);
      showToast(outcome.method === 'native' ? 'Shared!' : 'Copied!');
      return;
    }
    setManualOpen(true); // Attempt 3 — manual modal
  };

  const hasVoted = playerState.hasVotedToday;
  const combo = result.longestCombo;

  return (
    <div className="results-overlay" role="dialog" aria-modal="true" aria-label="Results">
      <div className="results-backdrop" aria-hidden="true" />
      <div className="results-panel">
        {/* 1 — Score hero (count-up starts at 200ms via the hook) */}
        <div className={`results-hero ${reveal(DELAY.score).className}`} style={reveal(DELAY.score).style}>
          <div className="results-score num" aria-label={`Score ${result.score}`}>
            {formatScore(score)}
          </div>
          <div className="results-score-label">points</div>
        </div>

        {/* 2 — Rank line / #1 banner */}
        {isRank1 ? (
          <div className={`results-rank1 ${reveal(DELAY.rank).className}`} style={reveal(DELAY.rank).style}>
            <Confetti />
            🥇 #1 TODAY
          </div>
        ) : (
          <div className={`results-rank ${reveal(DELAY.rank).className}`} style={reveal(DELAY.rank).style}>
            <strong className="num">#{result.rank}</strong> of{' '}
            <strong className="num">{formatCount(total)}</strong> players
            {!earlyPlayer ? (
              <>
                {' '}
                • <span className="results-top">Top {100 - percentile}%</span>
              </>
            ) : null}
          </div>
        )}

        {/* 3 — Tier message (or edge-case lines) */}
        <div className={`results-tier ${reveal(DELAY.tier).className}`} style={reveal(DELAY.tier).style}>
          {isFirstPlayer ? (
            <>
              <span className="tier-icon" aria-hidden="true">
                🥇
              </span>
              First player today!
            </>
          ) : earlyPlayer ? (
            <>
              <span className="tier-icon" aria-hidden="true">
                🌱
              </span>
              Early player — {result.rank} of {total} so far.
            </>
          ) : (
            (() => {
              const tier = tierForPercentile(percentile);
              return (
                <>
                  <span className="tier-icon" aria-hidden="true">
                    {tier.icon}
                  </span>
                  {tier.message}
                </>
              );
            })()
          )}
        </div>

        {/* 4 — Breakdown accordion (collapsed by default) */}
        <div className={`reveal`} style={{ animationDelay: `${DELAY.breakdown}ms` }}>
          <ScoreBreakdown breakdown={result.scoreBreakdown} />
        </div>

        {/* 5 — Stat row */}
        <div className={`results-stats ${reveal(DELAY.stats).className}`} style={reveal(DELAY.stats).style}>
          <div className="stat-cell">
            <span className="stat-icon" aria-hidden="true">
              ⚡
            </span>
            <span className="stat-value num">
              {result.movesUsed} / {dayConfig.maxMoves}
            </span>
            <span className="stat-label">Moves</span>
          </div>
          <div className="stat-cell">
            <span className="stat-icon" aria-hidden="true">
              ✨
            </span>
            <span className="stat-value num">{result.matchesMade}</span>
            <span className="stat-label">Matches</span>
          </div>
          <div
            className={`stat-cell${combo >= 3 ? ' stat-hot' : ''}${combo === 0 ? ' stat-muted' : ''}`}
          >
            <span className="stat-icon" aria-hidden="true">
              🔗
            </span>
            <span className="stat-value num">{combo > 0 ? `×${combo}` : '—'}</span>
            <span className="stat-label">Best Combo</span>
          </div>
        </div>

        {/* 6 — Streak */}
        <div className={`reveal`} style={{ animationDelay: `${DELAY.streak}ms` }}>
          <Streak
            streak={playerState.streak}
            highestStreak={playerState.highestStreak}
            isReadOnly={isReadOnly}
          />
        </div>

        {/* 7 — Share button */}
        <div className={`reveal`} style={{ animationDelay: `${DELAY.share}ms` }}>
          <button
            type="button"
            className={`share-btn${copied ? ' is-copied' : ''}`}
            onClick={() => void onShare()}
          >
            <span aria-hidden="true">{copied ? '✓' : '⬆'}</span>
            {copied ? 'Copied!' : 'Share Result'}
          </button>
        </div>

        {/* 8 — Leaderboard preview + expand */}
        <div className={`reveal`} style={{ animationDelay: `${DELAY.leaderboard}ms` }}>
          <div className="results-lb-preview">
            <Leaderboard
              dayNumber={dayConfig.dayNumber}
              username={playerState.username}
              hasPlayed={playerState.hasPlayedToday}
              variant="preview"
            />
            <button type="button" className="lb-expand" onClick={onLeaderboardPress}>
              See full leaderboard ▸
            </button>
          </div>
        </div>

        {/* 9 — Vote CTA (last on the timeline; only when unvoted).
            Taps scroll to the MutationVote section below (§9.2). */}
        <div className={`reveal`} style={{ animationDelay: `${DELAY.vote}ms` }}>
          {hasVoted ? (
            <div className="vote-counted" role="status">
              Vote counted 🗳️
            </div>
          ) : (
            <button
              type="button"
              className="primary-btn vote-cta"
              onClick={() =>
                voteSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
              }
            >
              Vote for tomorrow’s mutation →
            </button>
          )}
        </div>

        {/* Phase 9 — the vote itself, a scroll-down section of this panel */}
        <div className="results-vote-section" ref={voteSectionRef}>
          <MutationVote
            dayConfig={dayConfig}
            activeMutations={activeMutations}
            hasPlayedToday={playerState.hasPlayedToday}
            hasVotedToday={hasVoted}
            userVotedFor={userVotedFor}
            initialTallies={initialTallies}
            onVoteSuccess={onVoteSuccess}
            isExtinction={dayConfig.isExtinction}
          />
        </div>

        {toast ? (
          <div className="share-toast" role="status">
            {toast}
          </div>
        ) : null}
      </div>

      {/* Attempt 3 — manual copy modal (§8.6) */}
      {manualOpen ? (
        <div className="manual-share" role="dialog" aria-modal="true" aria-label="Copy share text">
          <div className="manual-share-card">
            <p className="manual-share-hint">Long press → Copy All (mobile) · Ctrl+C / Cmd+C (desktop)</p>
            <textarea
              ref={(el) => {
                if (el) {
                  el.focus();
                  el.select();
                }
              }}
              className="manual-share-text"
              readOnly
              value={shareText}
              aria-label="Share text"
            />
            <button type="button" className="ghost-btn" onClick={() => setManualOpen(false)}>
              Close
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
};
