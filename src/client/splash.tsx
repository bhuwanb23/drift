/**
 * DRIFT — inline splash (Phase 5 §5.1)
 * --------------------------------------
 * Lives in the Reddit feed as a fixed-size, non-scrolling card. One job:
 * convert a scroller into a player in under two seconds.
 *
 * Data: GET /api/splash with an 800ms budget — while it's in flight (or
 * if it fails) the generic fallback renders and the play button works
 * regardless. The splash NEVER imports the game bundle or Tailwind.
 */
import './splash.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import { useEffect, useState } from 'react';
import type { SplashResponse } from '@shared/types';
import { createRoot } from 'react-dom/client';
import { getSplash } from './utils/api';
import { StreakChip } from './components/Streak';

const SPLASH_BUDGET_MS = 800;

export const Splash = () => {
  const [data, setData] = useState<SplashResponse | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const budget = setTimeout(() => controller.abort(), SPLASH_BUDGET_MS);
    let alive = true;
    getSplash(context.username, controller.signal)
      .then((response) => {
        if (alive) setData(response);
      })
      .catch(() => {
        // Any failure (including the 800ms budget) → keep the generic
        // fallback. The play button never waits on this.
      })
      .finally(() => clearTimeout(budget));
    return () => {
      alive = false;
      clearTimeout(budget);
      controller.abort();
    };
  }, []);

  const mutationCount = data?.activeMutations.length ?? 0;

  return (
    <div className="splash">
      <div className="splash-wordmark" aria-label="DRIFT">
        DRIFT
      </div>

      {data ? (
        <span className="splash-day">Day {data.dayNumber}</span>
      ) : (
        <span className="splash-subtitle">Today's Puzzle</span>
      )}

      {data && data.isExtinction ? (
        <span className="splash-extinction">☄️ Extinction Day — one mutation dies tonight</span>
      ) : null}

      {data && mutationCount > 0 ? (
        <div className="splash-mutations" aria-label={`${mutationCount} active mutations`}>
          {data.activeMutations.map((mutation) => (
            <span key={mutation.id} className="splash-mutation-emoji" title={mutation.name}>
              {mutation.emoji}
            </span>
          ))}
          <span className="splash-mutations-label">
            {mutationCount} mutation{mutationCount === 1 ? '' : 's'} active
          </span>
        </div>
      ) : null}

      {data && data.streak !== undefined && data.streak > 0 ? (
        <StreakChip streak={data.streak} className="splash-streak" />
      ) : null}

      <button
        type="button"
        className="splash-play"
        onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
      >
        Tap to Play
      </button>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(<Splash />);
