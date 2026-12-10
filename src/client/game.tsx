/**
 * DRIFT — expanded entry point (Phase 5 §5.2)
 * ---------------------------------------------
 * Deliberately boring: global.css in, React root up, <App /> under
 * StrictMode inside an error boundary, plus a last-resort window handler
 * that swaps in a reload fallback. All logic lives in <App /> — when
 * something breaks, you know it's not the entry point.
 *
 * StrictMode note: dev double-invokes effects, so fetchInit fires twice
 * in development (two identical /api/init requests — expected). The init
 * effect is abort-safe: run 1 is cancelled by run 2, AbortError is
 * ignored, no stale overwrite.
 */
import './styles/global.css';

import { Component, StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './components/App';

const Fallback = () => (
  <div
    style={{
      height: '100dvh',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 14,
      background: 'var(--drift-bg, #030303)',
      color: 'var(--drift-text, #d7dadc)',
      fontFamily: 'system-ui, sans-serif',
      textAlign: 'center',
      padding: 24,
    }}
  >
    <strong style={{ fontSize: 30, letterSpacing: '-0.05em' }}>DRIFT</strong>
    <p style={{ margin: 0 }}>Something went wrong — reload.</p>
    <button
      type="button"
      onClick={() => window.location.reload()}
      style={{
        minHeight: 48,
        padding: '0 22px',
        borderRadius: 12,
        border: 'none',
        background: '#ff4500',
        color: '#fff',
        fontSize: 16,
        fontWeight: 800,
        cursor: 'pointer',
      }}
    >
      Reload
    </button>
  </div>
);

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override render(): ReactNode {
    if (this.state.failed) return <Fallback />;
    return this.props.children;
  }
}

export { ErrorBoundary };

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('DRIFT: #root missing from game.html');

const root = createRoot(rootElement);
root.render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);

// Last-resort net for anything that escapes React entirely.
window.addEventListener('error', () => {
  const el = document.getElementById('root');
  if (el && !el.querySelector('.app-shell, [role="dialog"]')) {
    el.innerHTML =
      '<div style="height:100dvh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:#030303;color:#d7dadc;font-family:system-ui,sans-serif;text-align:center"><strong style="font-size:28px">DRIFT</strong><p>Something went wrong — reload.</p></div>';
  }
});
window.addEventListener('unhandledrejection', (event) => {
  console.error('[DRIFT] unhandled rejection:', event.reason);
});
