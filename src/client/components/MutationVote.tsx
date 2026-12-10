/* eslint-disable react-refresh/only-export-components */
/**
 * DRIFT — MutationVote (Phase 9 §9.2–§9.5)
 * ===========================================
 * Orchestrates the full vote experience as a scroll-down section of the
 * results panel (not a separate screen — §9.2). Local state machine:
 *
 *   LOCKED_NO_PLAY → (re-mount after play) → PENDING → CONFIRMING →
 *   SUBMITTING → VOTED | ERROR → PENDING
 *   Mount with hasVotedToday → ALREADY_VOTED (bars instant, no reveal).
 *
 * Design guards baked in:
 *  - bars/counts invisible until voted (anchoring bias),
 *  - inline confirmation with a 10s auto-cancel (never a modal),
 *  - snapshot tallies + manual refresh only (no live updates),
 *  - 410 = fatal "vote has ended" (no retry), other errors retryable.
 */
import { context } from '@devvit/web/client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DayConfig, MutationId, VoteResponse } from '@shared/types';
import { MUTATION_META } from '@shared/mutation-meta';
import type { MutationMeta } from '@shared/mutation-meta';
import { toApiError, getVoteTallies, postVote } from '../utils/api';
import { getLeaderboard } from '../utils/api';
import { ExtinctionHeader } from './ExtinctionHeader';
import { VoteCard } from './VoteCard';
import type { VoteCardOption, VoteCardPhase } from './VoteCard';

export type VoteUiState =
  | 'LOCKED_NO_PLAY'
  | 'PENDING'
  | 'CONFIRMING'
  | 'SUBMITTING'
  | 'VOTED'
  | 'ALREADY_VOTED'
  | 'ERROR';

export interface TallyView {
  count: number;
  percentage: number;
}

export interface TallyViews {
  views: Record<string, TallyView>;
  total: number;
  /** All shown options tied (§9.3) — suppresses leading badges. */
  tied: boolean;
  winnerId: MutationId | null;
}

/**
 * Raw counts → display views. Percentage = count/total × 100 rounded to
 * 1 decimal; total 0 → 0.0% everywhere (NaN guard). Winner mirrors the
 * server (first strictly-higher count); ties suppress the badge via
 * `tied`.
 */
export function computeTallyViews(
  tallies: Record<string, number>,
  ballot: MutationId[]
): TallyViews {
  const total = ballot.reduce((sum, id) => sum + (tallies[id] ?? 0), 0);
  const views: Record<string, TallyView> = {};
  for (const id of ballot) {
    const count = tallies[id] ?? 0;
    views[id] = {
      count,
      percentage: total > 0 ? Math.round((count / total) * 1000) / 10 : 0,
    };
  }
  const counts = ballot.map((id) => tallies[id] ?? 0);
  const tied =
    ballot.length > 1 && total > 0 && counts.every((c) => c === counts[0]);
  let winnerId: MutationId | null = null;
  let best = 0;
  for (const id of ballot) {
    const count = tallies[id] ?? 0;
    if (count > best) {
      best = count;
      winnerId = id;
    }
  }
  return { views, total, tied, winnerId };
}

export interface MutationVoteProps {
  dayConfig: DayConfig;
  /** Current active mutations — context line on normal days. */
  activeMutations: MutationMeta[];
  hasPlayedToday: boolean;
  hasVotedToday: boolean;
  userVotedFor: MutationId | null;
  /** Tally snapshot from /api/init (voters only). */
  initialTallies: Record<string, number> | null;
  onVoteSuccess: (response: VoteResponse) => void;
  isExtinction: boolean;
}

const CONFIRM_TIMEOUT_MS = 10_000;

export const MutationVote = ({
  dayConfig,
  activeMutations,
  hasPlayedToday,
  hasVotedToday,
  userVotedFor,
  initialTallies,
  onVoteSuccess,
  isExtinction,
}: MutationVoteProps) => {
  const [ui, setUi] = useState<VoteUiState>(() =>
    !hasPlayedToday ? 'LOCKED_NO_PLAY' : hasVotedToday ? 'ALREADY_VOTED' : 'PENDING'
  );
  const [selectedId, setSelectedId] = useState<MutationId | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fatal, setFatal] = useState(false);
  const [tallies, setTallies] = useState<Record<string, number> | null>(initialTallies);
  const [animateBars, setAnimateBars] = useState(false);
  const [revealKey, setRevealKey] = useState(0);
  const [totalPlayers, setTotalPlayers] = useState<number | null>(null);
  const checkingRef = useRef(false);

  const ballot = dayConfig.voteOptions;
  const showBars = (ui === 'VOTED' || ui === 'ALREADY_VOTED') && tallies !== null;
  const view = tallies !== null ? computeTallyViews(tallies, ballot) : null;
  const currentChoice = ui === 'VOTED' ? selectedId : userVotedFor;

  // Total-players context for the "N voted • M played" line (§9.3).
  useEffect(() => {
    let cancelled = false;
    getLeaderboard(dayConfig.dayNumber, context.username || undefined)
      .then((resp) => {
        if (!cancelled) setTotalPlayers(resp.totalPlayers);
      })
      .catch(() => {
        /* optional context — line degrades gracefully */
      });
    return () => {
      cancelled = true;
    };
  }, [dayConfig.dayNumber]);

  // 10s confirmation auto-cancel (§9.2) — async timer, not sync setState.
  useEffect(() => {
    if (ui !== 'CONFIRMING') return;
    const id = window.setTimeout(() => {
      setUi('PENDING');
      setSelectedId(null);
    }, CONFIRM_TIMEOUT_MS);
    return () => window.clearTimeout(id);
  }, [ui]);

  // Returning voter with a missing choice row (field added after they
  // voted): degrade gracefully — fetch tallies once, no card highlight.
  useEffect(() => {
    if (ui !== 'ALREADY_VOTED' || userVotedFor !== null || checkingRef.current) return;
    checkingRef.current = true;
    getVoteTallies(dayConfig.dayNumber)
      .then((resp) => {
        setTallies(resp.tallies);
        setRevealKey((k) => k + 1);
      })
      .catch(() => {
        /* stay in the "checking" message */
      });
  }, [ui, userVotedFor, dayConfig.dayNumber]);

  const refresh = useCallback(async () => {
    try {
      const resp = await getVoteTallies(dayConfig.dayNumber);
      setTallies(resp.tallies);
      setAnimateBars(true);
      setRevealKey((k) => k + 1);
    } catch {
      /* keep the current snapshot */
    }
  }, [dayConfig.dayNumber]);

  const confirm = async (): Promise<void> => {
    if (!selectedId) return;
    setUi('SUBMITTING');
    try {
      const resp = await postVote({
        username: context.username ?? '',
        mutationId: selectedId,
        dayNumber: dayConfig.dayNumber,
      });
      const fresh: Record<string, number> = {};
      for (const option of resp.updatedOptions) fresh[option.mutationId] = option.voteCount;
      setTallies(fresh);
      setAnimateBars(true);
      setRevealKey((k) => k + 1);
      setUi('VOTED');
      onVoteSuccess(resp);
    } catch (raw) {
      const err = toApiError(raw);
      if (err.kind === 'http' && err.code === 410) {
        // Vote period over — not recoverable without a new day (§9.6).
        setFatal(true);
        setErrorMsg(err.message);
        setUi('ERROR');
      } else if (err.kind === 'http' && err.code === 409) {
        // Voted in another session — recover to the read-only view.
        setUi('ALREADY_VOTED');
        void refresh();
      } else {
        setFatal(false);
        setErrorMsg(err.kind === 'network' ? 'Connection failed.' : err.message);
        setUi('ERROR');
      }
    }
  };

  const cardPhase = (id: MutationId): VoteCardPhase => {
    switch (ui) {
      case 'LOCKED_NO_PLAY':
        return 'locked';
      case 'CONFIRMING':
        return id === selectedId ? 'confirming' : 'dimmed';
      case 'SUBMITTING':
        return id === selectedId ? 'submitting' : 'dimmed';
      case 'ERROR':
        return 'dimmed';
      case 'VOTED':
      case 'ALREADY_VOTED':
        return id === currentChoice ? 'voted' : 'dimmed';
      default:
        return 'idle';
    }
  };

  const optionFor = (id: MutationId): VoteCardOption => {
    const meta: MutationMeta = MUTATION_META[id];
    return {
      id,
      emoji: meta.emoji,
      name: meta.name,
      description: meta.description,
      difficulty: meta.difficulty,
    };
  };

  const activeLine =
    !isExtinction && activeMutations.length > 0 ? (
      <div className="vote-active-line dim">
        Live now: {activeMutations.map((m) => `${m.emoji} ${m.name}`).join(' · ')}
      </div>
    ) : null;

  return (
    <div className="mutation-vote" data-vote-state={ui}>
      <hr className="vote-divider" />
      <h3 className="vote-section-title">
        {isExtinction
          ? `Extinction Event — Day ${dayConfig.dayNumber}`
          : `Vote for Day ${dayConfig.dayNumber + 1}`}
      </h3>
      {activeLine}

      {isExtinction ? <ExtinctionHeader dayNumber={dayConfig.dayNumber} /> : null}

      {ui === 'LOCKED_NO_PLAY' ? (
        <div className="vote-locked" role="status">
          Complete today&apos;s puzzle to unlock voting 🔒
        </div>
      ) : null}

      {ui === 'ERROR' && errorMsg ? (
        <div className="vote-error" role="alert">
          <span className="vote-error-msg">
            {fatal ? errorMsg : `Vote failed — ${errorMsg}`}
          </span>
          {!fatal ? (
            <button
              type="button"
              className="ghost-btn"
              onClick={() => {
                setErrorMsg(null);
                setUi('PENDING');
              }}
            >
              Try again
            </button>
          ) : null}
        </div>
      ) : null}

      {ui === 'ALREADY_VOTED' ? (
        <div className="vote-already" role="status">
          ✓ You voted earlier today • Tallies refresh at midnight
        </div>
      ) : null}
      {ui === 'ALREADY_VOTED' && userVotedFor === null ? (
        <div className="vote-checking dim">You voted today — checking your selection…</div>
      ) : null}

      {view?.tied ? <div className="vote-tied">Tied</div> : null}

      <div className="vote-cards" key={revealKey}>
        {ballot.map((id, i) => (
          <VoteCard
            key={id}
            option={optionFor(id)}
            phase={cardPhase(id)}
            isExtinction={isExtinction}
            showBar={showBars && view !== null}
            bar={
              showBars && view
                ? {
                    voteCount: view.views[id]?.count ?? 0,
                    percentage: view.views[id]?.percentage ?? 0,
                    isWinning: view.winnerId === id,
                  }
                : undefined
            }
            isUserChoice={currentChoice === id}
            isLeading={view?.winnerId === id}
            barDelayMs={i * 100}
            animateBar={animateBars}
            tied={view?.tied ?? false}
            onOpen={(oid) => {
              setSelectedId(oid);
              setUi('CONFIRMING');
            }}
            onCancel={() => {
              setSelectedId(null);
              setUi('PENDING');
            }}
            onConfirm={() => void confirm()}
          />
        ))}
      </div>

      {view ? (
        <div className="vote-total dim">
          <span className="num">{view.total}</span> player{view.total === 1 ? '' : 's'} have voted
          today
          {totalPlayers !== null ? (
            <>
              {' '}
              • <span className="num">{totalPlayers.toLocaleString('en-US')}</span> have played
            </>
          ) : null}
        </div>
      ) : null}

      {showBars ? (
        <button type="button" className="vote-refresh" onClick={() => void refresh()}>
          ⟳ Refresh tallies
        </button>
      ) : null}
    </div>
  );
};
