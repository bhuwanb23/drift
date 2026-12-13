interface SubmitOverlayProps {
  /** null while in flight */
  error: string | null;
  onRetry: () => void;
}

/** Shown over the dimmed final board while the score is in flight — or the Retry panel when it failed. */
export default function SubmitOverlay({ error, onRetry }: SubmitOverlayProps) {
  return (
    <div className="fixed inset-0 z-40 grid place-items-center p-6" role="alertdialog" aria-live="assertive" aria-label="Submitting score">
      <div className="screen-enter glass-solid flex w-full max-w-[320px] flex-col items-center rounded-3xl px-6 py-8 text-center">
        {error ? (
          <>
            <div className="grid h-14 w-14 place-items-center rounded-2xl bg-red-500/15 text-3xl">📡</div>
            <h2 className="font-display mt-4 text-[20px] font-extrabold">Couldn’t reach the server</h2>
            <p className="mt-2 text-[13px] leading-snug text-white/60">{error} Your score is safe — nothing is lost. Tap retry to send it again.</p>
            <button type="button" onClick={onRetry} className="btn-primary mt-6 h-12 w-full text-[15px]">
              Retry
            </button>
          </>
        ) : (
          <>
            <div className="spinner" />
            <h2 className="font-display mt-5 text-[18px] font-bold">Submitting your score…</h2>
            <p className="mt-1.5 text-[13px] text-white/55">Ranking you against everyone who played today.</p>
          </>
        )}
      </div>
    </div>
  );
}
