/**
 * DRIFT — Streak (Phase 8 §8.5)
 * ===============================
 * Two surfaces:
 *  - <StreakChip /> — compact `🔥 N` pill for Header + Splash (0 → null,
 *    1 → neutral grey, 3+ → orange, 7+ → orange→gold gradient).
 *  - <Streak /> — the full results-screen strip with three modes:
 *    standard (1–4), active gradient (5–14), milestone celebration
 *    (badge + flavor + particle burst), plus the broken-streak state
 *    (effective 0 + a lifetime best to acknowledge).
 *
 * Milestone celebration only fires on a FRESH play (isReadOnly false):
 * the numbers must be truthful — a returning visitor re-reading
 * yesterday's results must not re-celebrate a streak they already saw.
 */
import type { CSSProperties } from 'react';
import { STREAK_MILESTONES } from '@shared/constants';

export interface StreakChipProps {
  streak: number;
  /** Spec title: "{N} day streak — keep it going!" */
  className?: string;
}

/** Compact pill — shared by Header and Splash (§8.5). */
export const StreakChip = ({ streak, className = '' }: StreakChipProps) => {
  if (streak <= 0) return null;
  const tier = streak >= 7 ? 'streak-chip-hot' : streak >= 3 ? 'streak-chip-warm' : 'streak-chip-one';
  return (
    <span
      className={`streak-chip ${tier} ${className}`.trim()}
      title={`${streak} day streak — keep it going!`}
    >
      🔥 {streak}
    </span>
  );
};

export interface StreakProps {
  /** Effective streak shown to the player (0 = broken/never). */
  streak: number;
  /** Lifetime best — drives the broken-streak line when streak === 0. */
  highestStreak: number;
  /** True when this is a fresh play's results (not a read-only revisit). */
  isReadOnly: boolean;
}

interface MilestoneSpec {
  badge: string;
  flavor: string;
}

const MILESTONE_FLAVOR: Record<number, MilestoneSpec> = {
  3: { badge: '🌱', flavor: 'Three days. The habit is forming.' },
  5: { badge: '⭐', flavor: 'Five days. DRIFT knows your name.' },
  7: { badge: '🔥', flavor: 'One week. You’ve survived a full Extinction cycle.' },
  10: { badge: '💎', flavor: 'Ten days. The grid has changed. You changed with it.' },
  14: { badge: '🌊', flavor: 'Two weeks. How many mutations have you voted for?' },
  25: { badge: '⚡', flavor: 'Twenty-five days. The board bends around you.' },
  30: { badge: '🧬', flavor: 'Thirty days. You are part of the DRIFT DNA.' },
  50: { badge: '🌌', flavor: 'Fifty days. Witness to half a hundred evolutions.' },
  100: { badge: '👑', flavor: 'One hundred days. You are DRIFT.' },
};

const isMilestone = (n: number): boolean => (STREAK_MILESTONES as readonly number[]).includes(n);

/** Broken state (§8.5): honest, short, motivating — never patronizing. */
const BrokenStreak = ({ highestStreak }: { highestStreak: number }) => (
  <div className="streak-full streak-broken" role="status">
    <div className="streak-broken-line">
      💔 Streak reset — was <strong className="num">{highestStreak}</strong> days
    </div>
    <div className="streak-broken-sub">Play tomorrow to start a new streak.</div>
  </div>
);

export const Streak = ({ streak, highestStreak, isReadOnly }: StreakProps) => {
  if (streak <= 0) {
    if (highestStreak > 0) return <BrokenStreak highestStreak={highestStreak} />;
    return null; // brand-new player — nothing to say yet
  }

  const milestone = !isReadOnly && isMilestone(streak) ? MILESTONE_FLAVOR[streak] : undefined;

  if (milestone) {
    return (
      <div className="streak-full streak-milestone" role="status">
        {/* 8 flame particles — CSS-only burst, 600ms, pointer-events none */}
        <span className="streak-particles" aria-hidden="true">
          {Array.from({ length: 8 }, (_, i) => (
            <span key={i} className="streak-particle" style={{ '--p-i': i } as CSSProperties}>
              🔥
            </span>
          ))}
        </span>
        <span className="streak-milestone-flame" aria-hidden="true">
          🔥
        </span>
        <span className="streak-milestone-title">🔥 {streak} DAY STREAK</span>
        <span className="streak-milestone-badge">
          {milestone.badge} <span className="num">{streak}</span>
        </span>
        <span className="streak-milestone-flavor">{milestone.flavor}</span>
      </div>
    );
  }

  const active = streak >= 5; // Mode 2 — warm gradient + glow
  return (
    <div className={`streak-full${active ? ' streak-active' : ''}`} role="status">
      <span className="streak-full-flame" aria-hidden="true">
        🔥
      </span>
      <span>
        <strong className="num">{streak}</strong> day streak
      </span>
    </div>
  );
};
