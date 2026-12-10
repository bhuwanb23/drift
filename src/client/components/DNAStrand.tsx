/**
 * DRIFT — DNAStrand (Phase 11 §11.1 + §11.2)
 * =============================================
 * Horizontal scrollable timeline of every mutation event: Day 1 left,
 * today right. Circles (green = added, red = removed with ✕ badge) sit
 * on a zero-width flow axis so SVG double-helix connectors can span the
 * exact node-center distance (NODE_GAP = 72px). The rightmost / today's
 * node pulses gold.
 *
 * Self-fetching (§11.2): mount `<DNAStrand />` anywhere and it loads
 * `/api/dna` itself — `DNAStrandView` is the pure renderer (exported so
 * tests can drive states without effects).
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { DNA_MAX_DISPLAY } from '@shared/constants';
import type { DNANode } from '@shared/types';
import { getDna } from '../utils/api';

/** Center-to-center distance between adjacent nodes (svg width). */
export const NODE_GAP = 72;

export interface DNAStrandViewProps {
  history: DNANode[];
  currentDay: number;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}

/** One node + its labels — zero flow width so the row's math stays exact. */
const StrandNode = ({
  node,
  isToday,
}: {
  node: DNANode;
  isToday: boolean;
}) => (
  <div className={`dna-node${isToday ? ' dna-node-today' : ''}`}>
    <span className="dna-day">Day {node.day}</span>
    <span className="dna-circle">
      <span className="dna-emoji" aria-hidden="true">
        {node.emoji}
      </span>
      {node.action === 'removed' ? (
        <span className="dna-x" aria-hidden="true">
          ✕
        </span>
      ) : null}
    </span>
    <span className="dna-name" title={node.name}>
      {node.name}
    </span>
  </div>
);

/** Double-helix connector: two cubic strands + three base-pair rungs. */
const HelixConnector = () => (
  <svg
    className="dna-helix"
    width={NODE_GAP}
    height={48}
    viewBox={`0 0 ${NODE_GAP} 48`}
    aria-hidden="true"
    focusable="false"
  >
    <path
      d={`M 0 24 C ${NODE_GAP / 3} 8, ${(2 * NODE_GAP) / 3} 8, ${NODE_GAP} 24`}
      stroke="#444"
      strokeWidth="1.5"
      fill="none"
    />
    <path
      d={`M 0 24 C ${NODE_GAP / 3} 40, ${(2 * NODE_GAP) / 3} 40, ${NODE_GAP} 24`}
      stroke="#444"
      strokeWidth="1.5"
      fill="none"
    />
    {[0.25, 0.5, 0.75].map((f) => (
      <line
        key={f}
        x1={NODE_GAP * f}
        y1={12}
        x2={NODE_GAP * f}
        y2={36}
        stroke="#333"
        strokeWidth="1"
      />
    ))}
  </svg>
);

/** Pure renderer — every checklist state is reachable via props. */
export const DNAStrandView = ({
  history,
  currentDay,
  isLoading,
  isError,
  onRetry,
}: DNAStrandViewProps) => {
  const scrollRef = useRef<HTMLDivElement>(null);

  // Show today (rightmost) without a left-start flash (§11.1).
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [history, isLoading]);

  if (isLoading) {
    return (
      <div className="dna-scroll" data-dna-state="loading" aria-busy="true">
        <div className="dna-row dna-skeleton" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="dna-skel-pair">
              {i > 0 ? <span className="dna-skel-line" /> : null}
              <span className="dna-circle dna-skel-circle" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="dna-error" data-dna-state="error" role="alert">
        <p>Could not load mutation history.</p>
        <button type="button" className="ghost-btn" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }

  if (history.length === 0) {
    return (
      <div className="dna-empty" data-dna-state="empty">
        No mutations yet. Vote after your first game.
      </div>
    );
  }

  const clamped =
    history.length > DNA_MAX_DISPLAY ? history.slice(-DNA_MAX_DISPLAY) : history;
  const todayIndex = clamped.findIndex((n) => n.day === currentDay);
  const highlight = todayIndex === -1 ? clamped.length - 1 : todayIndex;

  return (
    <div className="dna-scroll" ref={scrollRef} data-dna-state="ready">
      {history.length > DNA_MAX_DISPLAY ? (
        <div className="dna-clip-note">
          Showing last {DNA_MAX_DISPLAY} days of history
        </div>
      ) : null}
      <div className="dna-row">
        {clamped.map((node, i) => (
          <div key={`${node.day}-${node.mutationId}`} className="dna-pair">
            {i > 0 ? <HelixConnector /> : null}
            <StrandNode node={node} isToday={i === highlight} />
          </div>
        ))}
      </div>
    </div>
  );
};

/**
 * Self-fetching wrapper (§11.2): one GET on mount, named fetch for the
 * retry button, no client cache (history changes at most once/day).
 */
export const DNAStrand = () => {
  const [history, setHistory] = useState<DNANode[]>([]);
  const [currentDay, setCurrentDay] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isError, setIsError] = useState(false);

  // Fetch only — loading starts true (mount) and clears inside the
  // promise callbacks; set-loading lives in the retry EVENT, never in an
  // effect body (react-hooks/set-state-in-effect — Leaderboard pattern).
  const load = useCallback((signal?: AbortSignal): void => {
    getDna(signal)
      .then((resp) => {
        if (signal?.aborted) return;
        setHistory(resp.dna);
        setCurrentDay(resp.currentDay);
        setIsError(false);
        setIsLoading(false);
      })
      .catch(() => {
        if (signal?.aborted) return;
        setIsLoading(false);
        setIsError(true);
      });
  }, []);

  useEffect(() => {
    const ac = new AbortController();
    load(ac.signal);
    return () => ac.abort();
  }, [load]);

  // Retry runs from a click handler — sync loading flip is allowed there.
  const retry = useCallback((): void => {
    setIsLoading(true);
    setIsError(false);
    load();
  }, [load]);

  return (
    <DNAStrandView
      history={history}
      currentDay={currentDay}
      isLoading={isLoading}
      isError={isError}
      onRetry={retry}
    />
  );
};
