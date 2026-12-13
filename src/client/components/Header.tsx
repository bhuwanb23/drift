/**
 * DRIFT — Header (Phase 6 §6.6 + Phase 11 §11.5)
 * -----------------------------------------------
 * 56px. Wordmark + day badge, tappable mutation pills (max 3, then
 * "+N") with tap-to-reveal tooltips (blurb + 💡 tip + difficulty badge),
 * extinction-event chip, daily streak. Day variants: #1 NEW / 7 💀🔥 /
 * 8+ ◆. Tooltip state is local (Key Decisions: only Header display
 * depends on it); one tooltip at a time; outside tap closes; near-edge
 * pills clamp the tooltip inside the viewport (measured synchronously
 * in the click handler — no effect setState).
 */
import { useEffect, useState } from 'react';
import { TileColor, type MutationId } from '@shared/types';
import type { MutationMeta } from '@shared/mutation-meta';
import {
  MUTATION_TOOLTIPS,
  TOOLTIP_DIFFICULTY_COLORS,
} from '../utils/mutationTooltips';
import { MiniTile } from './MiniTile';
import { StreakChip } from './Streak';

export interface HeaderProps {
  dayNumber: number;
  activeMutations: MutationMeta[];
  isExtinction: boolean;
  streakCount: number;
  /** Today's DNA "added" mutation — ✨ NEW pill treatment (§11.5). */
  newMutationId?: MutationId | null;
  onToggleResults?: () => void;
  onToggleDna?: () => void;
}

const dayVariant = (day: number): { label: string; emoji?: string } | null => {
  if (day === 1) return { label: 'NEW' };
  if (day === 7) return { label: '7', emoji: '💀🔥' };
  if (day >= 8) return { label: `${day}`, emoji: '◆' };
  return null;
};

/** Tooltip body — exported for direct render tests (§11.5 content). */
export const MutationTooltipCard = ({ id }: { id: MutationId }) => {
  const tip = MUTATION_TOOLTIPS[id];
  if (!tip) return null;
  return (
    <span className="mutation-tooltip" role="tooltip">
      <span className="tooltip-head">
        <span aria-hidden="true">{tip.emoji}</span>
        <span className="tooltip-name">{tip.name}</span>
        <span
          className="tooltip-diff"
          style={{ background: TOOLTIP_DIFFICULTY_COLORS[tip.difficulty] }}
        >
          {tip.difficulty}
        </span>
      </span>
      <span className="tooltip-blurb">{tip.blurb}</span>
      <span className="tooltip-tip">💡 {tip.tip}</span>
    </span>
  );
};

export const Header = ({
  dayNumber,
  activeMutations,
  isExtinction,
  streakCount,
  newMutationId = null,
  onToggleResults,
  onToggleDna,
}: HeaderProps) => {
  const variant = dayNumber >= 1 ? dayVariant(dayNumber) : null;
  const shown = activeMutations.slice(0, 3);
  const overflow = activeMutations.length - shown.length;

  const [tooltip, setTooltip] = useState<{ id: MutationId; dx: number } | null>(
    null
  );
  // Outside tap (touchstart for mobile, click for desktop) closes it.
  useEffect(() => {
    if (tooltip === null) return;
    const close = (e: Event): void => {
      const target = e.target as Element | null;
      if (target?.closest('[data-pill-anchor]')) return; // pill or its tooltip
      setTooltip(null);
    };
    document.addEventListener('touchstart', close, { passive: true });
    document.addEventListener('click', close);
    return () => {
      document.removeEventListener('touchstart', close);
      document.removeEventListener('click', close);
    };
  }, [tooltip]);

  const openTooltip = (id: MutationId, el: HTMLElement | null): void => {
    let dx = 0;
    if (el && typeof window !== 'undefined') {
      // Clamp: keep the 220px card (+8px margin) inside the viewport.
      const rect = el.getBoundingClientRect();
      const center = rect.left + rect.width / 2;
      const half = 110 + 8;
      if (center < half) dx = half - center;
      else if (center > window.innerWidth - half)
        dx = window.innerWidth - half - center;
    }
    setTooltip((prev) => (prev?.id === id ? null : { id, dx }));
  };

  return (
    <header className="header">
      <div className="header-brand">
        <span className="header-logo">
          <span className="logo-cluster" aria-hidden="true">
            <MiniTile color={TileColor.RED} size={9} />
            <MiniTile color={TileColor.BLUE} size={9} />
            <MiniTile color={TileColor.YELLOW} size={9} />
            <MiniTile color={TileColor.GREEN} size={9} />
          </span>
          <span className="wordmark">DRIFT</span>
        </span>
        {dayNumber >= 1 ? (
          <span className="day-badge">
            DAY {dayNumber}
            {variant ? (
              <span className="day-variant">
                {' '}
                {variant.emoji ?? ''}
                {variant.label}
              </span>
            ) : null}
          </span>
        ) : null}
        {isExtinction ? (
          <span className="extinction-chip">🗑️ EXTINCTION</span>
        ) : null}
      </div>

      {shown.length > 0 ? (
        <div className="mutation-pills" aria-label="Active mutations">
          {shown.map((m) => {
            const isNew = newMutationId === m.id;
            const open = tooltip?.id === m.id;
            return (
              <span
                key={m.id}
                className="pill-anchor"
                data-pill-anchor="true"
                role="button"
                tabIndex={0}
                aria-expanded={open}
                aria-label={`${m.name} — ${isNew ? 'new today, ' : ''}tap for details`}
                onClick={(e) => openTooltip(m.id, e.currentTarget)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openTooltip(m.id, e.currentTarget);
                  }
                }}
              >
                <span
                  className={`pill pill-${m.difficulty}${isNew ? ' pill-new' : ''}`}
                  title={`${m.name} — ${m.description}`}
                >
                  {isNew ? '✨ ' : ''}
                  {m.emoji} {m.name}
                </span>
                {open && tooltip ? (
                  <span
                    className="tooltip-slot"
                    style={{
                      transform: `translateX(calc(-50% + ${tooltip.dx}px))`,
                    }}
                  >
                    <MutationTooltipCard id={m.id} />
                  </span>
                ) : null}
              </span>
            );
          })}
          {overflow > 0 ? <span className="pill pill-overflow">+{overflow}</span> : null}
        </div>
      ) : null}

      <div className="header-right">
        <StreakChip streak={streakCount} />
        {onToggleResults ? (
          <button
            type="button"
            className="header-icon-btn"
            aria-label="View results"
            onClick={onToggleResults}
          >
            🏆
          </button>
        ) : null}
        {onToggleDna ? (
          <button
            type="button"
            className="header-icon-btn"
            aria-label="View DNA strand"
            onClick={onToggleDna}
          >
            🧬
          </button>
        ) : null}
      </div>
    </header>
  );
};
