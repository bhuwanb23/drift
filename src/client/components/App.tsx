/**
 * DRIFT — App state machine (Phase 5 §5.5 + §5.6, Phase 6 amendments)
 * --------------------------------------------------------------------
 * One file owns every phase: boot → loading → (login gate | tutorial |
 * playing) → submitting → results → voted, with overlays (leaderboard,
 * DNA) modeled separately so they never destroy the screen beneath.
 *
 * The hook returns data; THIS file decides what it means — no state
 * machine logic lives in useDevvit. The engine now lives INSIDE
 * useGame (Phase 6): App never touches makeMove directly — it hands
 * dayConfig down to GameScreen and receives a finished GameResult via
 * the onGameOver callback, which is where submission begins.
 */
import { context, showLoginPrompt } from '@devvit/web/client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MUTATION_META } from '@shared/mutation-meta';
import type {
  DayConfig,
  GameResult,
  InitResponse,
  MutationId,
  VoteResponse,
} from '@shared/types';
import { useDevvit } from '../hooks/useDevvit';
import { getDna, toApiError } from '../utils/api';
import { useGame } from '../hooks/useGame';
import type { ScorePopup as ScorePopupData } from '../hooks/useGame';
import type { MoveRecord } from '../engine/GameEngine';
import { generateShareText } from '../utils/share';
import { Grid } from './Grid';
import { GameInfo } from './GameInfo';
import { Header } from './Header';
import { MutationOverlay } from './MutationOverlay';
import { Results } from './Results';
import { Leaderboard } from './Leaderboard';
import { Tutorial } from './Tutorial';
import { MutationIntro } from './MutationIntro';
import { DNAStrand } from './DNAStrand';

type Phase =
  | 'BOOT'
  | 'LOADING'
  | 'NOT_LOGGED_IN'
  | 'ERROR_INIT'
  | 'NOT_READY'
  | 'TUTORIAL'
  | 'PLAYING'
  | 'SUBMITTING'
  | 'RESULTS'
  | 'RESULTS_READONLY'
  | 'VOTED';

type Overlay = 'none' | 'leaderboard' | 'dna';

/** Skeleton must show long enough to read as intentional, not a flash. */
const MIN_LOADING_MS = 350;
const LOGIN_TIMEOUT_MS = 20_000;

const ensureMinDisplay = (start: number): Promise<void> =>
  new Promise((resolve) => {
    const remaining = MIN_LOADING_MS - (Date.now() - start);
    setTimeout(resolve, remaining > 0 ? remaining : 0);
  });

// ── Small presentational pieces ───────────────────────────────────────

const SkeletonBoard = () => (
  <div className="board" aria-hidden="true">
    {Array.from({ length: 25 }, (_, i) => (
      <div key={i} className="skeleton-tile" style={{ animationDelay: `${(i % 5) * 60}ms` }} />
    ))}
  </div>
);

/** Floating "+120" score popup — 800ms, owned by useGame's snapshot.
 *  Negative amounts (bomb −100, §7.10) render red with a real minus. */
const ScorePopup = ({ popup, size }: { popup: ScorePopupData; size: number }) => (
  <span
    className={`score-popup${popup.amount < 0 ? ' score-popup-negative' : ''}`}
    style={{
      left: `${((popup.position.col + 0.5) / size) * 100}%`,
      top: `${((popup.position.row + 0.5) / size) * 100}%`,
    }}
    aria-hidden="true"
  >
    {popup.amount > 0 ? `+${popup.amount}` : popup.amount}
  </span>
);

/**
 * The live game screen (Phase 6). MODULE-LEVEL — defining it inside App
 * would create a new component type every render and remount the engine.
 * useGame lives here: the whole pipeline, board, and info bar flow from
 * one snapshot.
 */
const GameScreen = ({
  dayConfig,
  submitting,
  submitFailed,
  pendingResult,
  onRetry,
  onGameOver,
}: {
  dayConfig: DayConfig;
  submitting: boolean;
  submitFailed: boolean;
  pendingResult: GameResult | null;
  onRetry: () => void;
  onGameOver: (result: GameResult, history: MoveRecord[]) => void;
}) => {
  const { snapshot, makeMove, peekTile } = useGame(dayConfig, onGameOver);

  const boardBombCountdown = useMemo(() => {
    let min: number | null = null;
    for (const row of snapshot.board.tiles) {
      for (const t of row) {
        if (t?.isBomb && t.bombCountdown > 0)
          min = min === null ? t.bombCountdown : Math.min(min, t.bombCountdown);
      }
    }
    return min;
  }, [snapshot.board]);

  const locked = snapshot.gridDisabled || submitting || submitFailed;

  return (
    <>
      <main className={`game-zone${snapshot.shaking ? ' is-shaking' : ''}`}>
        <div className="board-frame">
          <Grid
            board={snapshot.board}
            animMap={snapshot.animMap}
            onSwapAttempt={makeMove}
            disabled={locked}
            activeMutationCount={dayConfig.activeMutations.length}
            scanning={snapshot.scanning}
            denied={snapshot.denied}
            onPeek={peekTile}
            peekingKeys={snapshot.peekingKeys}
            fallMap={snapshot.fallMap}
          />
          <MutationOverlay
            overlays={snapshot.overlayDefinitions}
            detonating={snapshot.detonating}
            gridSize={snapshot.board.size}
          />
          {snapshot.scorePopups.map((p) => (
            <ScorePopup key={p.id} popup={p} size={snapshot.board.size} />
          ))}
        </div>

        {submitting && !submitFailed ? (
          <div className="board-overlay" role="status">
            <div className="spinner" />
            <span style={{ fontWeight: 700 }}>Submitting…</span>
          </div>
        ) : null}
        {submitting && submitFailed ? (
          <div className="board-overlay" role="alert">
            <span style={{ color: 'var(--drift-danger)', fontSize: 13.5, textAlign: 'center' }}>
              Score not sent — check your connection. Your{' '}
              <strong className="num">{pendingResult?.score}</strong> is safe.
            </span>
            <button
              type="button"
              className="primary-btn"
              style={{ minHeight: 46 }}
              onClick={onRetry}
            >
              Retry submission
            </button>
          </div>
        ) : null}
      </main>

      <footer className="app-footer">
        <GameInfo
          movesRemaining={snapshot.movesRemaining}
          score={snapshot.score}
          combo={snapshot.combo}
          activeMutations={dayConfig.activeMutations}
          boardBombCountdown={boardBombCountdown}
          tally={snapshot.tally}
        />
      </footer>
    </>
  );
};

// ── App ───────────────────────────────────────────────────────────────

export const App = () => {
  const devvit = useDevvit();

  const [phase, setPhase] = useState<Phase>('BOOT');
  const [overlay, setOverlay] = useState<Overlay>('none');
  const [init, setInit] = useState<InitResponse | null>(null);

  // The engine now lives inside useGame (GameScreen). App keeps only
  // phase + submission concerns; the ref-guarded submit survives.
  const submittedRef = useRef(false);

  // Score submission
  const [pendingResult, setPendingResult] = useState<GameResult | null>(null);
  const [lastResult, setLastResult] = useState<GameResult | null>(null);
  const [submitFailed, setSubmitFailed] = useState(false);
  // Phase 8: engine history for the share grid + whether THIS session
  // played (drives the board-beneath-results overlay + ceremony gating).
  const [moveHistory, setMoveHistory] = useState<MoveRecord[] | null>(null);
  const [playedThisSession, setPlayedThisSession] = useState(false);

  // Voting

  // Login gate
  const [loginWaiting, setLoginWaiting] = useState(false);
  const [loginFailed, setLoginFailed] = useState(false);
  const loginCleanupRef = useRef<(() => void) | null>(null);

  // Phase 11: today's newly-added mutation (last DNA node) — drives the
  // ✨ NEW pill badge and the MutationIntro card emphasis. Fetched once
  // per day (dep = day number, not the init object).
  const [newMutationId, setNewMutationId] = useState<MutationId | null>(null);
  // Phase 11 §11.6: intro plays once per session. State (not a render-
  // read ref — react-hooks/refs) — MutationIntro also self-hides, this
  // only gates remounts across App re-renders.
  const [introDone, setIntroDone] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  // Phase 7: active mutations flow from dayConfig (ids) — useGame builds
  // the MutationRunner; this memo only feeds the Header pills.
  const mutationMetas = useMemo(
    () => (init?.dayConfig.activeMutations ?? []).map((id) => MUTATION_META[id]),
    [init?.dayConfig.activeMutations]
  );

  const initDay = init?.dayConfig.dayNumber;
  useEffect(() => {
    if (initDay === undefined) return;
    const ac = new AbortController();
    getDna(ac.signal)
      .then((resp) => {
        if (ac.signal.aborted) return;
        const last = resp.dna[resp.dna.length - 1];
        setNewMutationId(
          last && last.day === initDay && last.action === 'added'
            ? last.mutationId
            : null
        );
      })
      .catch(() => {
        if (!ac.signal.aborted) setNewMutationId(null);
      });
    return () => ac.abort();
  }, [initDay]);

  // ── Transitions ─────────────────────────────────────────────────────

  const startGame = useCallback((): void => {
    submittedRef.current = false;
    setPendingResult(null);
    setLastResult(null);
    setMoveHistory(null);
    setPlayedThisSession(true);
    setSubmitFailed(false);
    setPhase('PLAYING');
  }, []);

  const applyInit = useCallback(
    (data: InitResponse): void => {
      setInit(data);
      setSubmitFailed(false);
      setPendingResult(null);
      // Returning-visitor path: no session board, no engine history.
      setPlayedThisSession(false);
      setMoveHistory(null);
      if (data.playerState.hasPlayedToday) {
        // Returning visitor: stored result, never a fresh board.
        setLastResult(data.todayResult ?? null);
        setPhase('RESULTS_READONLY');
      } else if (data.playerState.totalGames === 0) {
        setPhase('TUTORIAL');
      } else {
        startGame();
      }
    },
    [startGame]
  );

  const routeError = useCallback((raw: unknown): void => {
    const err = toApiError(raw);
    if (err.kind === 'aborted') return;
    if (err.kind === 'http' && err.code === 401) setPhase('NOT_LOGGED_IN');
    else if (err.kind === 'http' && err.code === 503) setPhase('NOT_READY');
    else {
      if (err.kind === 'parse') {
        // Contract drift — loud, because Phase 2 exists to prevent it.
        console.error('[DRIFT] API contract parse failure:', err);
      }
      setPhase('ERROR_INIT');
    }
  }, []);

  const boot = useCallback(async (): Promise<void> => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const start = Date.now();

    setPhase('LOADING');
    if (!context.username) {
      // Authoritative logged-out signal — no pointless 401 round trip.
      await ensureMinDisplay(start);
      if (!controller.signal.aborted) setPhase('NOT_LOGGED_IN');
      return;
    }
    try {
      const data = await devvit.fetchInit(controller.signal);
      await ensureMinDisplay(start);
      if (controller.signal.aborted) return;
      applyInit(data);
    } catch (raw) {
      const err = toApiError(raw);
      if (err.kind === 'aborted') return;
      await ensureMinDisplay(start);
      if (controller.signal.aborted) return;
      routeError(err);
    }
  }, [applyInit, devvit, routeError]);

  // Boot once. Deferred one tick so the effect itself never sets state
  // synchronously; StrictMode's cleanup cancels the pending timer, so the
  // double-invoked effect still boots exactly once (abort-safe either way).
  useEffect(() => {
    const timerId = window.setTimeout(() => {
      void boot();
    }, 0);
    return () => {
      window.clearTimeout(timerId);
      abortRef.current?.abort();
    };
  }, [boot]);

  // ── Score submission (kicked off by useGame's onGameOver callback) ──

  const submitResult = async (gr: GameResult): Promise<void> => {
    const dayNumber = init?.dayConfig.dayNumber;
    if (dayNumber === undefined) return;
    setPhase('SUBMITTING');
    setSubmitFailed(false);
    try {
      const resp = await devvit.submitScore({
        username: context.username ?? '',
        score: gr.score,
        movesUsed: gr.movesUsed,
        matchesMade: gr.matchesMade,
        longestCombo: gr.longestCombo,
        scoreBreakdown: gr.scoreBreakdown,
        dayNumber,
      });
      setLastResult(resp.result);
      // updatedPlayerState (NOT the pre-game init state) — spec pitfall:
      // the Results streak must reflect the post-submit value.
      setInit((prev) => (prev ? { ...prev, playerState: resp.updatedPlayerState } : prev));
      setSubmitFailed(false);
      setPendingResult(null);
      setPhase('RESULTS');
    } catch (raw) {
      const err = toApiError(raw);
      if (err.kind === 'aborted') return;
      if (err.kind === 'http' && err.code === 409) {
        // Someone already played this account today — refetch the stored
        // result instead of guessing.
        try {
          const data = await devvit.fetchInit();
          applyInit(data);
        } catch {
          setPhase('ERROR_INIT');
        }
        return;
      }
      // Network/5xx: KEEP the score. Stay in SUBMITTING with the frozen
      // board + explicit retry — never auto-retry (the double-play guard
      // would punish a blip). Phase 6 refinement of the Phase 5 fallback.
      setPendingResult(gr);
      setSubmitFailed(true);
    }
  };

  // Plain function (NOT useCallback): it must see the latest `init`
  // closure — useGame stores it in a ref, so identity churn is free.
  const handleGameOver = (gr: GameResult, history: MoveRecord[]): void => {
    // Ref-guard: strict-mode double-render must submit exactly once.
    if (submittedRef.current) return;
    submittedRef.current = true;
    setMoveHistory(history);
    setPendingResult(gr);
    void submitResult(gr);
  };

  // ── Voting (Phase 9 — lives inside the Results panel) ──────────────

  /** MutationVote reports its successful POST: adopt the new tallies +
   *  voted flags so the panel (and any re-mount) shows bars instantly. */
  const handleVoteSuccess = (resp: VoteResponse): void => {
    const chosen =
      resp.updatedOptions.find((o) => o.userVotedFor)?.mutationId ?? null;
    const tallies: Record<string, number> = {};
    for (const option of resp.updatedOptions) tallies[option.mutationId] = option.voteCount;
    setInit((prev) =>
      prev
        ? {
            ...prev,
            playerState: { ...prev.playerState, hasVotedToday: true },
            userVotedFor: chosen,
            voteTallies: tallies,
          }
        : prev
    );
    setPhase('VOTED');
  };

  // ── Login gate (§5.6) ───────────────────────────────────────────────

  const refreshAfterLogin = async (): Promise<void> => {
    setPhase('LOADING');
    const start = Date.now();
    try {
      const data = await devvit.fetchInit();
      await ensureMinDisplay(start);
      applyInit(data);
    } catch (raw) {
      await ensureMinDisplay(start);
      routeError(raw);
    }
  };

  const onLoginTap = (): void => {
    // User gesture — required; never call this on mount.
    showLoginPrompt();
    setLoginWaiting(true);
    setLoginFailed(false);

    const recheck = (): void => {
      if (context.username) {
        cleanup();
        setLoginWaiting(false);
        void refreshAfterLogin();
      }
    };
    const timeoutId = window.setTimeout(() => {
      cleanup();
      setLoginWaiting(false);
      setLoginFailed(true);
    }, LOGIN_TIMEOUT_MS);
    const cleanup = (): void => {
      window.removeEventListener('focus', recheck);
      document.removeEventListener('visibilitychange', recheck);
      window.clearTimeout(timeoutId);
      loginCleanupRef.current = null;
    };
    loginCleanupRef.current = cleanup;
    window.addEventListener('focus', recheck);
    document.addEventListener('visibilitychange', recheck);
  };

  useEffect(() => () => loginCleanupRef.current?.(), []);

  // ── Share (Phase 8: generated in Results via utils/share.ts) ────────

  // ── Overlays ────────────────────────────────────────────────────────

  const openOverlay = (which: Overlay): void => {
    // Leaderboard/vote sheets fetch for themselves (Phase 8 §8.3) and
    // DNAStrand is self-fetching (Phase 11 §11.2) — nothing to load here.
    setOverlay(which);
  };

  // ── Derived display data ────────────────────────────────────────────

  const dayNumber = init?.dayConfig.dayNumber;
  const streak = init?.playerState.streak ?? 0;
  const isExtinction = init?.dayConfig.isExtinction ?? false;
  const showingResults =
    phase === 'RESULTS' || phase === 'RESULTS_READONLY' || phase === 'VOTED';

  // Phase 8: share text (§8.6) — client-side because moveHistory never
  // leaves the engine; postUrl from the Devvit context when embedded.
  const postUrl = devvit.postId ? `https://www.reddit.com/comments/${devvit.postId}` : '';
  const shareText = useMemo(() => {
    if (!lastResult || !init) return '';
    return generateShareText({
      result: lastResult,
      playerState: init.playerState,
      dayNumber: init.dayConfig.dayNumber,
      activeMutations: mutationMetas,
      moveHistory,
      maxMoves: init.dayConfig.maxMoves,
      postUrl,
      fallbackLink: devvit.subredditName ? `r/${devvit.subredditName}` : '',
    });
  }, [lastResult, init, mutationMetas, moveHistory, postUrl, devvit.subredditName]);

  // Shared 56px header — same component for every phase (§6.6).
  const header = (
    <Header
      dayNumber={dayNumber ?? 0}
      activeMutations={mutationMetas}
      isExtinction={isExtinction}
      streakCount={streak}
      newMutationId={newMutationId}
      onToggleResults={() => openOverlay('leaderboard')}
      onToggleDna={() => openOverlay('dna')}
    />
  );

  const overlaySheet =
    overlay === 'none' ? null : (
      <>
        <div className="sheet-backdrop" onClick={() => setOverlay('none')} />
        <div className="sheet" role="dialog" aria-modal="true">
          {overlay === 'leaderboard' ? (
            <>
              <button
                type="button"
                className="sheet-handle"
                aria-label="Close leaderboard"
                onClick={() => setOverlay('none')}
              >
                ▾
              </button>
              <Leaderboard
                dayNumber={dayNumber ?? 1}
                username={context.username ?? ''}
                hasPlayed={init?.playerState.hasPlayedToday ?? false}
                variant="full"
              />
              <button
                type="button"
                className="ghost-btn"
                style={{ marginTop: 10 }}
                onClick={() => setOverlay('none')}
              >
                Close
              </button>
            </>
          ) : (
            <>
              <h2 style={{ margin: '0 0 6px', fontSize: 18 }}>🧬 DNA Strand</h2>
              <p className="dim" style={{ margin: '0 0 8px', fontSize: 13 }}>
                Day 1 → today — how the rules evolved.
              </p>
              <DNAStrand />
              <button type="button" className="ghost-btn" onClick={() => setOverlay('none')}>
                Close
              </button>
            </>
          )}
        </div>
      </>
    );

  // ── Phase renders ───────────────────────────────────────────────────

  if (phase === 'BOOT') return <div style={{ height: '100dvh', background: 'var(--drift-bg)' }} />;

  if (phase === 'NOT_LOGGED_IN') {
    return (
      <div className="app-shell">
        <header className="app-header">
          <span className="wordmark" style={{ fontSize: 20 }}>
            DRIFT
          </span>
        </header>
        <main className="game-zone">
          <div className="center-card">
            <div className="wordmark wordmark-md">DRIFT</div>
            <p style={{ margin: 0, fontWeight: 700 }}>A daily puzzle that the community rewrites.</p>
            <p className="dim" style={{ margin: 0, fontSize: 14 }}>
              Log in to play today's board, keep your streak, and vote on tomorrow's mutation.
            </p>
            {loginWaiting ? (
              <p className="dim" style={{ margin: 0, fontSize: 14 }}>
                Waiting for login…
              </p>
            ) : null}
            {loginFailed ? (
              <p style={{ margin: 0, fontSize: 14, color: 'var(--drift-danger)' }}>
                Login didn't complete — try again, or reload the post.
              </p>
            ) : null}
            <button type="button" className="primary-btn" onClick={onLoginTap}>
              {loginWaiting ? 'Waiting…' : 'Log in with Reddit'}
            </button>
            {loginFailed ? (
              <button type="button" className="ghost-btn" onClick={onLoginTap}>
                Retry
              </button>
            ) : null}
          </div>
        </main>
      </div>
    );
  }

  if (phase === 'LOADING') {
    return (
      <div className="app-shell">
        {header}
        <main className="game-zone" aria-busy="true">
          <SkeletonBoard />
        </main>
        <footer className="app-footer">
          <div className="moves-dots" aria-hidden="true">
            {Array.from({ length: 15 }, (_, i) => (
              <span key={i} className="move-dot" />
            ))}
          </div>
        </footer>
      </div>
    );
  }

  if (phase === 'ERROR_INIT' || phase === 'NOT_READY') {
    const isNotReady = phase === 'NOT_READY';
    const err = devvit.error;
    const message = isNotReady
      ? "Today's puzzle isn't ready yet — check back soon."
      : err?.kind === 'network'
        ? 'Check your connection and try again.'
        : err?.kind === 'parse'
          ? 'Something went wrong — reloading may fix it.'
          : (err?.message ?? 'Something went wrong.');
    return (
      <div className="app-shell">
        {header}
        <main className="game-zone">
          <div className="center-card">
            <div style={{ fontSize: 32 }} aria-hidden="true">
              {isNotReady ? '⏳' : '📡'}
            </div>
            <p style={{ margin: 0, fontWeight: 800 }}>
              {isNotReady ? 'Puzzle not ready' : "Couldn't load today's puzzle"}
            </p>
            <p className="dim" style={{ margin: 0, fontSize: 14 }}>
              {message}
            </p>
            <button type="button" className="primary-btn" onClick={() => void boot()}>
              Try again
            </button>
          </div>
        </main>
      </div>
    );
  }

  if (phase === 'TUTORIAL') {
    // §11.4: totalGames === 0 (set in applyInit) is the only gate —
    // localStorage is a soft flag written here, never read for gating.
    return (
      <div className="app-shell">
        {header}
        <main className="game-zone">
          <Tutorial
            onComplete={() => {
              try {
                window.localStorage.setItem('drift:tutorialSeen', '1');
              } catch {
                /* storage unavailable — totalGames still gates next time */
              }
              if (init) startGame();
            }}
          />
        </main>
      </div>
    );
  }

  // Shared GameScreen element — mounted during play/submit AND kept
  // alive beneath the Results overlay for fresh sessions (§8.1: board
  // dimmed + blurred under the ceremony).
  const gameScreen = init ? (
    <GameScreen
      dayConfig={init.dayConfig}
      submitting={phase === 'SUBMITTING'}
      submitFailed={submitFailed}
      pendingResult={pendingResult}
      onRetry={() => pendingResult && void submitResult(pendingResult)}
      onGameOver={handleGameOver}
    />
  ) : (
    <main className="game-zone">
      <SkeletonBoard />
    </main>
  );

  if (showingResults) {
    const result = lastResult;
    const readOnly = !playedThisSession;
    return (
      <div className="app-shell">
        {header}
        {playedThisSession ? gameScreen : null}
        {result && init ? (
          <Results
            result={result}
            playerState={init.playerState}
            dayConfig={init.dayConfig}
            shareText={shareText}
            isReadOnly={readOnly}
            activeMutations={mutationMetas}
            userVotedFor={init.userVotedFor ?? null}
            initialTallies={init.voteTallies ?? null}
            onVoteSuccess={handleVoteSuccess}
            onLeaderboardPress={() => openOverlay('leaderboard')}
          />
        ) : (
          <main className="game-zone">
            <div className="center-card">
              <div style={{ fontSize: 30 }} aria-hidden="true">
                ✓
              </div>
              <p style={{ margin: 0, fontWeight: 800 }}>You played today&apos;s puzzle</p>
              <p className="dim" style={{ margin: 0, fontSize: 14 }}>
                Your result will be here tomorrow — vote to shape it.
              </p>
            </div>
          </main>
        )}
        {overlaySheet}
      </div>
    );
  }

  // ── PLAYING / SUBMITTING ────────────────────────────────────────────
  // One component tree across both phases: GameScreen stays mounted
  // through submission so the final board never blinks away.
  return (
    <div className="app-shell">
      {header}
      {gameScreen}
      {/* Phase 11 §11.6 — 2s pre-game rules announcement (plays for
          tutorial completers AND returning players; skipped entirely on
          Day 1's zero-mutation state via the length gate). */}
      {!introDone && phase === 'PLAYING' && mutationMetas.length > 0 ? (
        <MutationIntro
          activeMutations={mutationMetas.map((m) => ({
            id: m.id,
            emoji: m.emoji,
            name: m.name,
            difficulty: m.difficulty,
          }))}
          newMutationId={newMutationId}
          onComplete={() => setIntroDone(true)}
        />
      ) : null}
      {overlaySheet}
    </div>
  );
};
