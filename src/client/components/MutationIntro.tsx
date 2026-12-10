/* eslint-disable react-refresh/only-export-components */
/**
 * DRIFT — MutationIntro (Phase 11 §11.6)
 * =========================================
 * 2s pre-game announcement of today's rules. The board renders beneath
 * (dimmed, non-interactive via `.app-shell:has(.mutation-intro) .grid`).
 * Sequence: backdrop fade (0–300ms) → title (100–500ms) → cards fly in
 * staggered 150ms (400–1600ms) → countdown (1500–2000ms) → auto-dismiss.
 * Any tap skips immediately. Zero active mutations ⇒ parent never mounts
 * this component (§11.6).
 *
 * The component hides ITSELF when done (internal `visible` state) and
 * notifies the parent via `onComplete` — the parent's `hasIntroPlayed`
 * ref then keeps it from remounting on later renders (§11.6: ref, not
 * state, in App).
 */
import { useEffect, useRef, useState } from 'react';
import type { MutationId } from '@shared/types';

export interface IntroMutation {
  id: MutationId;
  emoji: string;
  name: string;
  /** Numeric MutationMeta difficulty (1–3). */
  difficulty: number;
}

export interface MutationIntroProps {
  activeMutations: IntroMutation[];
  /** Today's DNA node action === 'added' mutation, else null. */
  newMutationId: MutationId | null;
  onComplete: () => void;
}

const DIFFICULTY_LABELS = ['', 'Easy', 'Medium', 'Hard'] as const;

/**
 * Card order (§11.6): the NEW mutation first (extra scale emphasis),
 * then the rest in activeMutations order (oldest first, as stored).
 * Exported for tests.
 */
export function orderIntroCards(
  active: IntroMutation[],
  newMutationId: MutationId | null
): IntroMutation[] {
  if (newMutationId === null) return active;
  const fresh = active.find((m) => m.id === newMutationId);
  if (!fresh) return active;
  return [fresh, ...active.filter((m) => m.id !== newMutationId)];
}

const INTRO_DURATION_MS = 2000;

export const MutationIntro = ({
  activeMutations,
  newMutationId,
  onComplete,
}: MutationIntroProps) => {
  const [visible, setVisible] = useState(true);
  const [secsLeft, setSecsLeft] = useState<number | null>(null);
  const doneRef = useRef(false);

  const finish = (): void => {
    if (doneRef.current) return;
    doneRef.current = true;
    setVisible(false);
    onComplete();
  };

  // Auto-dismiss + countdown ticks (all setState inside timers — async).
  useEffect(() => {
    const countdown = window.setTimeout(() => setSecsLeft(1), 1500);
    const tick = window.setTimeout(() => setSecsLeft(0), 1600);
    const dismiss = window.setTimeout(finish, INTRO_DURATION_MS);
    return () => {
      window.clearTimeout(countdown);
      window.clearTimeout(tick);
      window.clearTimeout(dismiss);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- finish is stable via doneRef
  }, []);

  if (!visible) return null;

  const ordered = orderIntroCards(activeMutations, newMutationId);

  return (
    <div
      className="mutation-intro"
      role="status"
      aria-label="Today's mutations"
      onClick={finish}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') finish();
      }}
    >
      <div className="intro-backdrop" aria-hidden="true" />
      <div className="intro-panel">
        <div className="intro-title">Today&apos;s Mutations</div>
        <div className="intro-cards">
          {ordered.map((m, i) => {
            const isNew = m.id === newMutationId;
            return (
              <div
                key={m.id}
                className={`intro-card${isNew ? ' intro-card-new' : ''}`}
                style={{ animationDelay: `${400 + i * 150}ms` }}
              >
                <span className="intro-emoji" aria-hidden="true">
                  {m.emoji}
                </span>
                <span className="intro-meta">
                  <span className="intro-name">
                    {m.name}
                    {isNew ? <span className="intro-new-badge">✨ NEW</span> : null}
                  </span>
                  <span className="intro-diff">
                    {DIFFICULTY_LABELS[m.difficulty] ?? ''}
                  </span>
                </span>
              </div>
            );
          })}
        </div>
        <div className="intro-foot">
          {secsLeft !== null ? (
            <div className="intro-count">Starting in {secsLeft}s…</div>
          ) : null}
          <div className="intro-skip">Tap to skip</div>
        </div>
      </div>
    </div>
  );
};
