/**
 * DRIFT — ExtinctionHeader (Phase 9 §9.4)
 * ==========================================
 * Crimson banner that only exists on extinction days — the emotional
 * signal that something is about to be destroyed. Flickers on mount
 * like a warning system activating (3 × 200ms opacity dip), skipped
 * under prefers-reduced-motion via the global rule.
 */

export interface ExtinctionHeaderProps {
  dayNumber: number;
}

export const ExtinctionHeader = ({ dayNumber }: ExtinctionHeaderProps) => (
  <div className="extinction-header" role="status">
    <div className="extinction-emojis" aria-hidden="true">
      💀 🧬 💀
    </div>
    <div className="extinction-title">EXTINCTION EVENT</div>
    <div className="extinction-sub">
      Day {dayNumber} · One mutation will be erased from DRIFT forever
    </div>
    <div className="extinction-body">
      The community votes. The weakest evolution dies. Tomorrow, the survivors continue.
    </div>
    <hr className="extinction-rule" />
  </div>
);
