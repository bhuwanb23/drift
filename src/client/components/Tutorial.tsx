/* eslint-disable react-refresh/only-export-components */
/**
 * DRIFT — Tutorial (Phase 11 §11.3 + §11.4)
 * ===========================================
 * Three-screen first-time modal: Welcome → Gameplay → Vote. Shown when
 * `playerState.totalGames === 0` (server-authoritative — localStorage is
 * only a soft flag written on completion). Skip on any screen and
 * "Start Playing" on screen 3 both call `onComplete` — the state machine
 * treats them identically (§11.4 Key Decisions).
 *
 * Transitions: exiting screen slides left/fades (200ms), the incoming
 * screen is delayed 200ms then slides in from the right (CSS-only —
 * `key` remounts the screen, animations carry the timing).
 */
import { useRef, useState } from 'react';
import { TILE_COLORS } from '../utils/colors';
import { TileColor } from '@shared/types';

export interface TutorialProps {
  /** Start Playing or Skip — both mean "begin the game". */
  onComplete: () => void;
}

interface TutorialScreenData {
  headline: string;
  body: string;
  cta: string;
}

/** Exported for tests + single source of screen copy (§11.3 exact text). */
export const TUTORIAL_SCREENS: TutorialScreenData[] = [
  {
    headline: 'Welcome to DRIFT',
    body: 'A puzzle that evolves. Same board for everyone. Different laws of physics every day.',
    cta: 'Next →',
  },
  {
    headline: 'Match 3 or more tiles',
    body: 'Swap adjacent tiles to create matches. You have 15 moves. Use them wisely — the board doesn\'t forgive waste.',
    cta: 'Next →',
  },
  {
    headline: "Vote on tomorrow's mutation",
    body: 'After every game, vote to change the rules. Every 7th day, vote to remove one. The community decides what DRIFT becomes.',
    cta: 'Start Playing',
  },
];

/** Screen 1 illustration — decorative 3×3 grid, real tile colors. */
export const TutorialGridIllustration = () => {
  const rows: TileColor[][] = [
    [TileColor.RED, TileColor.BLUE, TileColor.GREEN],
    [TileColor.YELLOW, TileColor.PURPLE, TileColor.RED],
    [TileColor.BLUE, TileColor.GREEN, TileColor.YELLOW],
  ];
  return (
    <div className="tut-grid" aria-hidden="true">
      {rows.flatMap((row, r) =>
        row.map((color, c) => (
          <span
            key={`${r}-${c}`}
            className="tut-tile"
            style={{ background: TILE_COLORS[color].base }}
          />
        ))
      )}
    </div>
  );
};

/** Screen 2 illustration — a match + score pop preview. */
export const TutorialMatchIllustration = () => (
  <div className="tut-match" aria-hidden="true">
    <div className="tut-match-row">
      {[0, 1, 2].map((i) => (
        <span key={i} className="tut-tile tut-tile-glow" />
      ))}
    </div>
    <div className="tut-score-pop">+100</div>
  </div>
);

interface MiniVote {
  emoji: string;
  name: string;
  pct: number;
  winning: boolean;
}

/** Screen 3 illustration — three mini vote cards (middle winning). */
export const TUTORIAL_VOTES: MiniVote[] = [
  { emoji: '🌫️', name: 'Fog of War', pct: 40, winning: false },
  { emoji: '💣', name: 'Time Bomb', pct: 35, winning: true },
  { emoji: '⬇️', name: 'Gravity', pct: 25, winning: false },
];

export const TutorialVoteIllustration = () => (
  <div className="tut-votes" aria-hidden="true">
    {TUTORIAL_VOTES.map((v) => (
      <div
        key={v.name}
        className={`tut-vote-card${v.winning ? ' tut-vote-winning' : ''}`}
      >
        <div className="tut-vote-head">
          <span>{v.emoji}</span>
          <span className="tut-vote-name">{v.name}</span>
        </div>
        <div className="tut-vote-track">
          <div
            className="tut-vote-fill"
            style={{ width: `${v.pct}%` }}
          />
        </div>
      </div>
    ))}
  </div>
);

export const Tutorial = ({ onComplete }: TutorialProps) => {
  const { screen, leaving, go } = useTutorialScreen();
  const touchStartX = useRef<number | null>(null);

  const data = TUTORIAL_SCREENS[screen]!; // screen is always in range (guarded by useTutorialScreen)
  const isLast = screen === TUTORIAL_SCREENS.length - 1;

  return (
    <div
      className="tutorial-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="How to play DRIFT"
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        const start = touchStartX.current;
        touchStartX.current = null;
        if (start === null) return;
        const delta = (e.changedTouches[0]?.clientX ?? start) - start;
        // Swipe right → back (§11.3); swipe left → advance (exit checklist).
        if (delta > 50) go(screen - 1);
        else if (delta < -50) go(screen + 1);
      }}
    >
      <button
        type="button"
        className="tut-skip"
        onClick={onComplete}
        aria-label="Skip tutorial"
      >
        Skip
      </button>

      <div className="tut-dots" aria-hidden="true">
        {TUTORIAL_SCREENS.map((_, i) => (
          <span
            key={i}
            className={`tut-dot${i === screen ? ' tut-dot-active' : ''}`}
          />
        ))}
      </div>

      <div
        key={screen}
        className={`tutorial-screen${leaving ? ' tutorial-exit' : ''}`}
      >
        <div className="tut-illustration">
          {screen === 0 ? <TutorialGridIllustration /> : null}
          {screen === 1 ? <TutorialMatchIllustration /> : null}
          {screen === 2 ? <TutorialVoteIllustration /> : null}
        </div>
        <h2 className="tut-headline">{data.headline}</h2>
        <p className="tut-body">{data.body}</p>
        <button
          type="button"
          className={`tut-next${isLast ? ' tut-start' : ''}`}
          onClick={() => (isLast ? onComplete() : go(screen + 1))}
        >
          {data.cta}
        </button>
      </div>
    </div>
  );
};

/**
 * Screen index + exit-animation bookkeeping. The exit class plays for
 * 200ms, then the swap remounts the incoming screen with its delayed
 * enter animation (CSS timing does the rest).
 */
function useTutorialScreen(): {
  screen: number;
  leaving: boolean;
  go: (next: number) => void;
} {
  const [state, setState] = useState<{ screen: number; leaving: boolean }>({
    screen: 0,
    leaving: false,
  });
  const timerRef = useRef<number | null>(null);

  const go = (next: number): void => {
    if (next < 0 || next >= TUTORIAL_SCREENS.length) return;
    if (state.leaving) return;
    if (typeof window === 'undefined') {
      setState({ screen: next, leaving: false });
      return;
    }
    setState((s) => ({ ...s, leaving: true }));
    timerRef.current = window.setTimeout(() => {
      setState({ screen: next, leaving: false });
      timerRef.current = null;
    }, 200);
  };

  return { screen: state.screen, leaving: state.leaving, go };
}
