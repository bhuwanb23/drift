/**
 * DRIFT — Leaderboard (Phase 8 §8.3)
 * ====================================
 * Secondary to the vote — a glance feature: check your position, feel
 * something, move on to voting. Data shape follows the spec:
 * fixed 44px rows, circular rank badges (gold/silver/bronze), truncated
 * usernames, accent-highlighted YOU row, `⋯` gap row when the player is
 * outside the top 10, skeleton loading, and an explicit empty state.
 *
 * Fetch policy: on MOUNT only + a manual refresh button (spinner while
 * fetching). Never auto-refresh — real-time updates during results would
 * create anxiety (§8.3 "Leaderboard Refresh").
 *
 * Split: <LeaderboardRows /> is the pure presentational view (SSR-testable
 * with data), <Leaderboard /> is the fetching container (skeleton on the
 * first paint — effects do not run in renderToStaticMarkup).
 */
import { useCallback, useEffect, useState } from 'react';
import type { LeaderboardEntry, LeaderboardResponse } from '@shared/types';
import { getLeaderboard } from '../utils/api';

// ── Presentational ────────────────────────────────────────────────────────

export interface LeaderboardRowsProps {
  entries: LeaderboardEntry[];
  playerEntry: LeaderboardEntry | null;
  totalPlayers: number;
  dayNumber: number;
  hasPlayed: boolean;
  /** 'preview' = top 3 + player row (Results inline); 'full' = top 10. */
  variant: 'preview' | 'full';
  /** Skeleton rows instead of data. */
  loading?: boolean;
}

const rankBadgeClass = (rank: number): string => {
  if (rank === 1) return 'lb-badge lb-gold';
  if (rank === 2) return 'lb-badge lb-silver';
  if (rank === 3) return 'lb-badge lb-bronze';
  return 'lb-badge';
};

/** Truncate ~18 chars with ellipsis — long names must not break layout. */
const displayUsername = (entry: LeaderboardEntry): string =>
  entry.isCurrentPlayer ? 'YOU' : entry.username.length > 18 ? `${entry.username.slice(0, 17)}…` : entry.username;

const SkeletonRow = ({ i }: { i: number }) => (
  <div className="lb-row lb-skeleton" aria-hidden="true">
    <span className="lb-badge lb-skeleton-dot" />
    <span className="lb-skeleton-bar" style={{ width: `${60 + ((i * 17) % 40)}%` }} />
    <span className="lb-skeleton-bar lb-skeleton-score" />
  </div>
);

export const LeaderboardRows = ({
  entries,
  playerEntry,
  totalPlayers,
  dayNumber,
  hasPlayed,
  variant,
  loading = false,
}: LeaderboardRowsProps) => {
  const header = (
    <div className="lb-header">
      Day <span className="num">{dayNumber}</span> Leaderboard •{' '}
      <span className="num">{totalPlayers.toLocaleString('en-US')}</span> player
      {totalPlayers === 1 ? '' : 's'}
    </div>
  );

  if (loading) {
    return (
      <div className="lb" data-loading="true">
        {header}
        {Array.from({ length: variant === 'preview' ? 3 : 10 }, (_, i) => (
          <SkeletonRow key={i} i={i} />
        ))}
      </div>
    );
  }

  if (totalPlayers === 0) {
    return (
      <div className="lb">
        {header}
        <div className="lb-empty">
          {hasPlayed ? (
            <>
              <strong>Be the first to play Day {dayNumber}!</strong>
              <span className="dim">Scores will appear as players complete today’s puzzle.</span>
            </>
          ) : (
            <>
              <strong>Be the first to play Day {dayNumber}!</strong>
              <span className="dim">Play now to claim the top of the board.</span>
            </>
          )}
        </div>
      </div>
    );
  }

  const shown = variant === 'preview' ? entries.slice(0, 3) : entries.slice(0, 10);
  const playerInShown =
    playerEntry !== null && shown.some((e) => e.username === playerEntry.username);
  // Both variants: top-N + gap + the player's own row when they fall
  // outside the shown window (§8.3 preview = "top 3 + player, if different").
  const showGap = playerEntry !== null && !playerInShown;

  const rowFor = (entry: LeaderboardEntry, key: string) => (
    <div
      key={key}
      className={`lb-row${entry.isCurrentPlayer ? ' lb-row-you' : ''}`}
    >
      <span className={rankBadgeClass(entry.rank)}>{entry.rank}</span>
      <span className="lb-username" title={entry.username}>
        {displayUsername(entry)}
      </span>
      <span className="lb-score num">{entry.score.toLocaleString('en-US')}</span>
    </div>
  );

  return (
    <div className="lb">
      {header}
      {shown.map((e) => rowFor(e, `e-${e.rank}-${e.username}`))}
      {showGap ? (
        <div className="lb-gap" aria-hidden="true">
          <span>⋯</span>
          <span>⋯</span>
          <span>⋯</span>
        </div>
      ) : null}
      {showGap && playerEntry ? rowFor(playerEntry, 'you') : null}
    </div>
  );
};

// ── Container ─────────────────────────────────────────────────────────────

export interface LeaderboardProps {
  dayNumber: number;
  username: string;
  hasPlayed: boolean;
  variant: 'preview' | 'full';
}

export const Leaderboard = ({ dayNumber, username, hasPlayed, variant }: LeaderboardProps) => {
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);

  // Fetch only — loading starts true (mount) and clears in the async
  // callbacks; set-loading lives in the refresh EVENT, never in an effect
  // body (react-hooks/set-state-in-effect).
  const load = useCallback(
    (signal?: AbortSignal) => {
      getLeaderboard(dayNumber, username || undefined)
        .then((resp) => {
          if (signal?.aborted !== true) {
            setData(resp);
            setLoading(false);
          }
        })
        .catch(() => {
          /* keep last data; refresh button is the retry path */
          if (signal?.aborted !== true) setLoading(false);
        });
    },
    [dayNumber, username]
  );

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const refresh = (): void => {
    setLoading(true);
    load();
  };

  return (
    <div className={`lb-container lb-container-${variant}`}>
      {variant === 'full' ? (
        <button
          type="button"
          className={`lb-refresh${loading ? ' is-spinning' : ''}`}
          aria-label="Refresh leaderboard"
          onClick={refresh}
          disabled={loading}
        >
          ⟳
        </button>
      ) : null}
      <LeaderboardRows
        entries={data?.entries ?? []}
        playerEntry={data?.playerEntry ?? null}
        totalPlayers={data?.totalPlayers ?? 0}
        dayNumber={dayNumber}
        hasPlayed={hasPlayed}
        variant={variant}
        loading={loading}
      />
    </div>
  );
};
