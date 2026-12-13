/**
 * DRIFT — System screens
 * ------------------------
 * The non-game phases (loading / logged-out / load error), split out of
 * App so each screen stays small and single-purpose. All are pure
 * presentational components: App owns the state machine.
 */
import type { ReactNode } from 'react';
import { SkeletonBoard } from './PlayScreen';

export const LoadingScreen = ({ header }: { header: ReactNode }) => (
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

export interface LoginScreenProps {
  loginWaiting: boolean;
  loginFailed: boolean;
  onLoginTap: () => void;
}

export const LoginScreen = ({ loginWaiting, loginFailed, onLoginTap }: LoginScreenProps) => (
  <div className="app-shell">
    <header className="app-header">
      <span className="wordmark" style={{ fontSize: 20 }}>
        DRIFT
      </span>
    </header>
    <main className="game-zone">
      <div className="center-card">
        <div className="wordmark wordmark-md">DRIFT</div>
        <p style={{ margin: 0, fontWeight: 700 }}>
          A daily puzzle that the community rewrites.
        </p>
        <p className="dim" style={{ margin: 0, fontSize: 14 }}>
          Log in to play today&apos;s board, keep your streak, and vote on tomorrow&apos;s
          mutation.
        </p>
        {loginWaiting ? (
          <p className="dim" style={{ margin: 0, fontSize: 14 }}>
            Waiting for login…
          </p>
        ) : null}
        {loginFailed ? (
          <p style={{ margin: 0, fontSize: 14, color: 'var(--drift-danger)' }}>
            Login didn&apos;t complete — try again, or reload the post.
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

export interface LoadErrorScreenProps {
  header: ReactNode;
  isNotReady: boolean;
  message: string;
  onRetry: () => void;
}

export const LoadErrorScreen = ({
  header,
  isNotReady,
  message,
  onRetry,
}: LoadErrorScreenProps) => (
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
        <button type="button" className="primary-btn" onClick={onRetry}>
          Try again
        </button>
      </div>
    </main>
  </div>
);
