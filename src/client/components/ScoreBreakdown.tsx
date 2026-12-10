/**
 * DRIFT — ScoreBreakdown (Phase 8 §8.1, supporting component)
 * =============================================================
 * The "receipt": collapsed-by-default accordion showing the five
 * ScoreBreakdown lines + total. Penalty lines red, bonus lines green,
 * total bold white; each line fades in with a 30ms stagger on expand.
 *
 * Expansion uses a max-height transition (0 → generous ceiling, 200ms
 * ease-out) — the spec's "0 → none" cannot literally transition, this is
 * the standard equivalent (runbook 22 D-note).
 */
import { useState } from 'react';
import type { ScoreBreakdown as Breakdown } from '@shared/types';

export interface ScoreBreakdownProps {
  breakdown: Breakdown;
  /** Reveal-stagger base delay from the Results timeline (0 = standalone). */
  delayMs?: number;
}

interface RowSpec {
  label: string;
  value: number;
  kind: 'bonus' | 'penalty' | 'plain';
}

export const ScoreBreakdown = ({ breakdown, delayMs = 0 }: ScoreBreakdownProps) => {
  const [open, setOpen] = useState(false);

  const rows: RowSpec[] = [
    { label: 'Match Points', value: breakdown.matchPoints, kind: 'plain' },
    { label: 'Combo Bonus', value: breakdown.comboBonus, kind: 'bonus' },
    { label: 'Mutation Bonus', value: breakdown.mutationBonus, kind: 'bonus' },
    { label: 'Mutation Penalty', value: -breakdown.mutationPenalty, kind: 'penalty' },
    { label: 'Moves Bonus', value: breakdown.movesBonus, kind: 'bonus' },
  ];

  return (
    <div
      className="breakdown"
      style={delayMs > 0 ? { animationDelay: `${delayMs}ms` } : undefined}
    >
      <button
        type="button"
        className="breakdown-toggle"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span>Score breakdown</span>
        <span className={`breakdown-chevron${open ? ' is-open' : ''}`} aria-hidden="true">
          ▾
        </span>
      </button>
      <div className={`breakdown-body${open ? ' is-open' : ''}`}>
        <div className="breakdown-inner">
          {rows.map((row, i) => (
            <div
              key={row.label}
              className={`breakdown-row breakdown-row-${row.kind}${open ? ' is-shown' : ''}`}
              style={{ transitionDelay: open ? `${i * 30}ms` : '0ms' }}
            >
              <span>{row.label}</span>
              <span className="num">
                {row.value > 0 ? `+${row.value}` : row.value}
              </span>
            </div>
          ))}
          <div
            className={`breakdown-row breakdown-total${open ? ' is-shown' : ''}`}
            style={{ transitionDelay: open ? '150ms' : '0ms' }}
          >
            <span>Total</span>
            <span className="num">{breakdown.total}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
