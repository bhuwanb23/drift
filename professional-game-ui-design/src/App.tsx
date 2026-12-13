import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getDayConfig, resolveMutations } from './shared/mutations';
import type { GameResult, InitResponse, SubmitResponse } from './shared/types';
import MiniTile from './client/components/MiniTile';
import PlayScreen from './client/components/PlayScreen';
import ResultsScreen from './client/components/ResultsScreen';
import StartScreen from './client/components/StartScreen';
import SubmitOverlay from './client/components/SubmitOverlay';
import { SubmitError, useDevvit, type DaySummary, type FailMode } from './client/hooks/useDevvit';

type Phase = 'LOADING' | 'START' | 'PLAYING' | 'SUBMITTING' | 'RESULTS' | 'RESULTS_READONLY';

function Splash() {
  return (
    <div className="relative z-10 grid min-h-dvh place-items-center">
      <div className="flex flex-col items-center">
        <div className="logo-float grid grid-cols-2 gap-1.5" aria-hidden="true">
          <MiniTile color="RED" size={38} />
          <MiniTile color="BLUE" size={38} />
          <MiniTile color="YELLOW" size={38} />
          <MiniTile color="GREEN" size={38} />
        </div>
        <div className="font-display pulse-soft mt-5 text-[12px] font-bold uppercase tracking-[0.35em] text-white/50">Loading today’s drift</div>
      </div>
    </div>
  );
}

export default function App() {
  const api = useDevvit();

  const [phase, setPhase] = useState<Phase>('LOADING');
  const [dayNumber, setDayNumber] = useState(() => api.getSelectedDay());
  const [init, setInit] = useState<InitResponse | null>(null);
  const [summaries, setSummaries] = useState<DaySummary[]>(() => api.getDaySummaries());
  const [sessionId, setSessionId] = useState(0);
  const [failMode, setFailModeState] = useState<FailMode>(() => api.getFailMode());

  const [finalResult, setFinalResult] = useState<GameResult | null>(null);
  const [standing, setStanding] = useState<SubmitResponse | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Score must never be lost to a network error → hold it here until the server confirms.
  const pendingResultRef = useRef<GameResult | null>(null);
  // StrictMode-safe: the game-over effect may fire twice, the POST must not.
  const hasSubmittedRef = useRef(false);

  const dayConfig = useMemo(() => getDayConfig(dayNumber), [dayNumber]);
  const mutations = useMemo(() => resolveMutations(dayConfig.mutations), [dayConfig]);

  const refreshMeta = useCallback(
    (day: number) => {
      setInit(api.getInitSync(day));
      setSummaries(api.getDaySummaries());
    },
    [api],
  );

  // Initial load: hasPlayedToday → straight to RESULTS_READONLY, never show the board.
  useEffect(() => {
    let cancelled = false;
    api.init(api.getSelectedDay()).then((res) => {
      if (cancelled) return;
      setInit(res);
      setSummaries(api.getDaySummaries());
      setPhase(res.hasPlayedToday ? 'RESULTS_READONLY' : 'START');
    });
    return () => {
      cancelled = true;
    };
  }, [api]);

  const handleSelectDay = (day: number) => {
    api.setSelectedDay(day);
    setDayNumber(day);
    refreshMeta(day);
  };

  const handlePlay = () => {
    if (init?.hasPlayedToday) {
      setPhase('RESULTS_READONLY');
      return;
    }
    hasSubmittedRef.current = false;
    pendingResultRef.current = null;
    setFinalResult(null);
    setStanding(null);
    setSubmitError(null);
    setSessionId((s) => s + 1);
    setPhase('PLAYING');
  };

  const submit = useCallback(async () => {
    const result = pendingResultRef.current;
    if (!result) return;
    setSubmitError(null);
    try {
      const res = await api.submitScore(result);
      setFinalResult(result);
      setStanding(res);
      refreshMeta(result.dayNumber);
      setPhase('RESULTS');
    } catch (err) {
      if (err instanceof SubmitError && err.status === 409) {
        // Server already has our score (the first response got lost) → show the stored result, read-only
        refreshMeta(result.dayNumber);
        setPhase('RESULTS_READONLY');
        return;
      }
      setSubmitError(err instanceof SubmitError && err.status === 0 ? 'Network error.' : 'Something went wrong.');
    }
  }, [api, refreshMeta]);

  const handleFinished = useCallback(
    (result: GameResult) => {
      if (hasSubmittedRef.current) return;
      hasSubmittedRef.current = true;
      pendingResultRef.current = result;
      setPhase('SUBMITTING');
      void submit();
    },
    [submit],
  );

  const handleBack = () => {
    refreshMeta(dayNumber);
    setPhase('START');
  };

  const handleFailMode = (mode: FailMode) => {
    api.setFailMode(mode);
    setFailModeState(mode);
  };

  const handleReset = () => {
    api.resetAll();
    setFailModeState('none');
    setDayNumber(1);
    refreshMeta(1);
  };

  const showBoard = phase === 'PLAYING' || phase === 'SUBMITTING';

  // Results data: fresh from the server response (RESULTS) or from InitResponse.todayResult (READONLY)
  const resultsData =
    phase === 'RESULTS'
      ? { result: finalResult, standing }
      : { result: init?.todayResult ?? null, standing: init?.todayStanding ?? null };

  return (
    <>
      <div className="app-bg" aria-hidden="true">
        <div className="blob blob-a" />
        <div className="blob blob-b" />
        <div className="blob blob-c" />
      </div>

      {phase === 'LOADING' && <Splash />}

      {phase === 'START' && (
        <StartScreen
          dayNumber={dayNumber}
          mutations={mutations}
          maxMoves={dayConfig.maxMoves}
          isExtinction={dayConfig.isExtinction}
          hasPlayed={!!init?.hasPlayedToday}
          streak={init?.streak ?? 0}
          summaries={summaries}
          onSelectDay={handleSelectDay}
          onPlay={handlePlay}
          failMode={failMode}
          onFailMode={handleFailMode}
          onReset={handleReset}
        />
      )}

      {showBoard && (
        <PlayScreen
          key={sessionId}
          dayConfig={dayConfig}
          mutations={mutations}
          streak={init?.streak ?? 0}
          dimmed={phase === 'SUBMITTING'}
          onFinished={handleFinished}
        />
      )}

      {phase === 'SUBMITTING' && <SubmitOverlay error={submitError} onRetry={() => void submit()} />}

      {(phase === 'RESULTS' || phase === 'RESULTS_READONLY') && (
        <ResultsScreen
          key={`${phase}-${dayNumber}`}
          mode={phase}
          dayNumber={dayNumber}
          isExtinction={dayConfig.isExtinction}
          mutations={mutations}
          streak={init?.streak ?? 0}
          result={resultsData.result}
          standing={resultsData.standing}
          hasVoted={!!init?.hasVotedToday}
          onBack={handleBack}
          onReload={() => refreshMeta(dayNumber)}
        />
      )}
    </>
  );
}
