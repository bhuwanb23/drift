/* eslint-disable react-refresh/only-export-components */
/**
 * DRIFT — VoteCard (Phase 9 §9.2)
 * ================================
 * One ballot option as an interactive card: accent bar, emoji badge,
 * name + difficulty, description, INLINE confirmation (never a modal —
 * the player never loses sight of what they're voting for), and the
 * vote bar once counts are revealed.
 *
 * Extinction days override EVERYTHING color-wise (§9.4): danger red
 * accent, 🗑️ framing, difficulty hidden, "Remove … forever?" copy —
 * the mutation's own color must never leak into an extinction card
 * (spec pitfall).
 */
import type { CSSProperties, MouseEvent } from 'react';
import type { MutationId } from '@shared/types';
import { VoteBar } from './VoteBar';

export type VoteCardPhase =
  | 'idle' // PENDING — interactive
  | 'confirming' // inline confirm open
  | 'submitting' // POST in flight
  | 'voted' // permanent highlight
  | 'dimmed' // receded (other cards during confirm / after vote)
  | 'locked'; // hasn't played yet

export interface VoteCardOption {
  id: MutationId;
  emoji: string;
  name: string;
  description: string;
  difficulty: number;
}

export interface VoteCardProps {
  option: VoteCardOption;
  phase: VoteCardPhase;
  isExtinction: boolean;
  /** Bars only render after the player has voted (anchoring bias). */
  showBar: boolean;
  bar?: { voteCount: number; percentage: number; isWinning: boolean } | undefined;
  /** This is the option the player chose (badge + highlight). */
  isUserChoice: boolean;
  /** Leading option badge when the player did NOT pick it. */
  isLeading: boolean;
  /** Bar reveal stagger 0 / 100 / 200ms. */
  barDelayMs: number;
  animateBar: boolean;
  tied: boolean;
  onOpen: (id: MutationId) => void;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Per-mutation accent (client-only display data — MutationMeta carries
 * no color). Extinction mode overrides all of these with danger red.
 */
export const VOTE_COLORS: Record<MutationId, string> = {
  fog: '#9AA7BD',
  gravity: '#5B8DEF',
  contagion: '#52B788',
  timebomb: '#E8513A',
  mirror: '#B388FF',
  vortex: '#29B6F6',
  frozen: '#80DEEA',
  ghost: '#B0BEC5',
};

const DIFFICULTY_LABELS = ['Easy', 'Medium', 'Hard'];
const DIFFICULTY_COLORS = ['#52B788', '#F0C040', '#E8513A'];

const DifficultyDots = ({ level }: { level: number }) => (
  <span
    className="vote-card-diff"
    title={`Difficulty: ${DIFFICULTY_LABELS[Math.min(level, 3) - 1] ?? 'Medium'}`}
    aria-label={`Difficulty: ${DIFFICULTY_LABELS[Math.min(level, 3) - 1] ?? 'Medium'}`}
  >
    {[1, 2, 3].map((i) => (
      <span
        key={i}
        aria-hidden="true"
        style={{ color: i <= level ? DIFFICULTY_COLORS[Math.min(level, 3) - 1] : 'rgba(255,255,255,0.25)' }}
      >
        ●
      </span>
    ))}
  </span>
);

export const VoteCard = ({
  option,
  phase,
  isExtinction,
  showBar,
  bar,
  isUserChoice,
  isLeading,
  barDelayMs,
  animateBar,
  tied,
  onOpen,
  onCancel,
  onConfirm,
}: VoteCardProps) => {
  const accent = isExtinction ? '#CC2200' : (VOTE_COLORS[option.id] ?? '#7C88FF');
  const barColor = isExtinction ? '#CC2200' : accent;

  const interactive = phase === 'idle' || phase === 'confirming' || phase === 'submitting';
  const openCard = (e: MouseEvent<HTMLDivElement>): void => {
    if (phase === 'idle') onOpen(option.id);
    // confirming/submitting: taps inside the card (incl. buttons) do nothing here
    e.stopPropagation();
  };

  const classes = [
    'vote-card',
    `vote-card-${phase}`,
    isUserChoice ? 'vote-card-choice' : '',
    isLeading && !isUserChoice ? 'vote-card-leading' : '',
    isExtinction ? 'vote-card-extinction' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const style = { '--v-color': accent } as CSSProperties;

  return (
    <div
      className={classes}
      style={style}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-disabled={!interactive}
      onClick={openCard}
      onKeyDown={(e) => {
        if (phase === 'idle' && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onOpen(option.id);
        }
      }}
    >
      <span className="vote-card-accent" aria-hidden="true" />
      <div className="vote-card-main">
        <div className="vote-card-head">
          <span className="vote-card-emoji" aria-hidden="true">
            {option.emoji}
          </span>
          <span className="vote-card-name">
            {isExtinction ? (
              <>
                <span aria-hidden="true">🗑️ </span>
                {option.name}
              </>
            ) : (
              option.name
            )}
          </span>
          {!isExtinction ? <DifficultyDots level={option.difficulty} /> : null}
          {isUserChoice ? (
            <span className="vote-card-badge vote-card-badge-yours">
              {isExtinction ? '🗑️ Your vote' : '✓ Your vote'}
            </span>
          ) : isLeading && !tied ? (
            <span className="vote-card-badge vote-card-badge-lead">
              {isExtinction ? '▲ Removing' : '▲ Leading'}
            </span>
          ) : null}
        </div>

        <div className="vote-card-desc" title={option.description}>
          {isExtinction ? `${option.description} — Remove this mutation?` : option.description}
        </div>

        {/* Inline confirmation — expands inside the card (§9.2). */}
        {phase === 'confirming' || phase === 'submitting' ? (
          <div className="vote-confirm">
            <span className="vote-confirm-text">
              {isExtinction
                ? `Remove ${option.name} from DRIFT forever?`
                : `Vote for ${option.name}?`}
            </span>
            <div className="vote-confirm-actions">
              <button
                type="button"
                className="ghost-btn vote-confirm-cancel"
                disabled={phase === 'submitting'}
                onClick={(e) => {
                  e.stopPropagation();
                  onCancel();
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="vote-confirm-go"
                disabled={phase === 'submitting'}
                style={{ background: accent }}
                onClick={(e) => {
                  e.stopPropagation();
                  onConfirm();
                }}
              >
                {phase === 'submitting' ? (
                  <span className="vote-spinner" aria-label="Submitting" />
                ) : (
                  'Confirm Vote ✓'
                )}
              </button>
            </div>
            {isExtinction ? (
              <small className="vote-confirm-note">(It may return in a future vote)</small>
            ) : null}
          </div>
        ) : null}

        {showBar && bar ? (
          <VoteBar
            voteCount={bar.voteCount}
            percentage={bar.percentage}
            isWinning={bar.isWinning}
            color={barColor}
            delayMs={barDelayMs}
            animate={animateBar}
            isExtinction={isExtinction}
            tied={tied}
          />
        ) : null}
      </div>
    </div>
  );
};
