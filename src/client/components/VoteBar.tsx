/**
 * DRIFT — VoteBar (Phase 9 §9.2)
 * ================================
 * Percentage bar for one ballot option. Hidden until the player has
 * voted (anchoring bias — counts must not influence the choice), then
 * revealed with a 600ms ease-out fill and a per-card stagger
 * (0 / 100 / 200ms).
 *
 * Display rules (§9.3): minimum 4px fill even at 0% (track always
 * acknowledged); percentage label sits to the RIGHT of the bar (never
 * inside — narrow bars stay readable); the "(N votes)" label hides when
 * the fill would be under ~15% to avoid collision; leading option gets
 * 🏆 (🗑️ on extinction days) left of the percentage.
 */

export interface VoteBarProps {
  voteCount: number;
  /** 0–100, one decimal (server-provided or client-recalculated). */
  percentage: number;
  isWinning: boolean;
  /** Fill color — mutation color, or danger red on extinction days. */
  color: string;
  /** Stagger offset: 0 / 100 / 200ms per card index. */
  delayMs: number;
  /** Reveal animation on (fresh vote / refresh) vs instant (return visit). */
  animate: boolean;
  isExtinction: boolean;
  /** All options tied — suppress the leading badge (§9.3). */
  tied?: boolean;
}

export const VoteBar = ({
  voteCount,
  percentage,
  isWinning,
  color,
  delayMs,
  animate,
  isExtinction,
  tied = false,
}: VoteBarProps) => {
  const showLead = isWinning && !tied;
  return (
    <div className="vote-bar">
      <div className="vote-bar-track">
        <div
          className={`vote-bar-fill${animate ? ' is-revealing' : ''}`}
          style={{
            width: `${Math.max(percentage, 0)}%`,
            background: color,
            animationDelay: animate ? `${delayMs}ms` : '0ms',
          }}
        />
      </div>
      {showLead ? (
        <span className="vote-bar-lead" aria-hidden="true">
          {isExtinction ? '🗑️' : '🏆'}
        </span>
      ) : null}
      <span className="vote-bar-pct num" style={{ color }}>
        {percentage.toFixed(1)}%
      </span>
      {percentage >= 15 || voteCount === 0 ? (
        <span className="vote-bar-count">
          ({voteCount} vote{voteCount === 1 ? '' : 's'})
        </span>
      ) : null}
    </div>
  );
};
