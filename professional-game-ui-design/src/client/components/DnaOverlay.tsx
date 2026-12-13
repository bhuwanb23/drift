import { useEffect } from 'react';
import { MAX_DAY, MUTATIONS, getDayConfig } from '../../shared/mutations';

interface DnaOverlayProps {
  dayNumber: number;
  onClose: () => void;
}

/** The "DNA strand": one rung per day, each node coloured by the mutations that were active. */
export default function DnaOverlay({ dayNumber, onClose }: DnaOverlayProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Played days + two "mystery" rungs ahead, so the strand always reads as something that is still growing
  const days = Array.from({ length: Math.min(dayNumber + 2, MAX_DAY) }, (_, i) => i + 1);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label="Drift DNA">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="screen-enter glass-solid relative z-10 flex max-h-[88dvh] w-full max-w-[460px] flex-col overflow-hidden rounded-t-[28px] sm:rounded-[28px]">
        <div className="flex items-center justify-between px-5 pb-2 pt-5">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-white/45">Evolution so far</div>
            <h2 className="font-display text-[22px] font-extrabold">Drift DNA</h2>
          </div>
          <button type="button" onClick={onClose} className="btn-ghost grid h-9 w-9 place-items-center text-lg" aria-label="Close">
            ✕
          </button>
        </div>

        <div className="overflow-y-auto px-5 pb-8 pt-2">
          <div className="relative">
            {days.map((d, i) => {
              const cfg = getDayConfig(d);
              const future = d > dayNumber;
              const muts = future ? [] : cfg.mutations.map((id) => MUTATIONS[id]);
              const phase = i * 0.9;
              const amp = 34;
              const dx = Math.cos(phase) * amp;
              const depth = (Math.sin(phase) + 1) / 2; // 0‥1
              const c1 = muts[0]?.accent ?? '#5b6488';
              const c2 = muts[1]?.accent ?? muts[0]?.accent ?? '#5b6488';
              const current = d === dayNumber;
              return (
                <div
                  key={d}
                  className={`rise-in relative grid h-[68px] grid-cols-[56px_1fr_1fr] items-center ${future ? 'opacity-45' : ''}`}
                  style={{ '--d': `${i * 70}ms` } as React.CSSProperties}
                >
                  <div className="text-left">
                    <div className="text-[9px] font-bold uppercase tracking-widest text-white/40">Day</div>
                    <div className={`font-display text-[20px] font-extrabold leading-none ${current ? 'text-white' : 'text-white/70'}`}>
                      {cfg.isExtinction && !future ? '💀' : d}
                    </div>
                  </div>

                  {/* helix rung */}
                  <div className="relative mx-auto h-full w-[110px]">
                    <div
                      className="absolute top-1/2 h-[3px] -translate-y-1/2 rounded-full"
                      style={{
                        left: `calc(50% - ${Math.abs(dx)}px)`,
                        width: Math.abs(dx) * 2,
                        background: `linear-gradient(90deg, ${dx >= 0 ? c1 : c2}, ${dx >= 0 ? c2 : c1})`,
                        opacity: 0.55,
                      }}
                    />
                    <span
                      className="dna-node absolute top-1/2 rounded-full"
                      style={{
                        left: `calc(50% + ${dx}px)`,
                        width: 14 + depth * 6,
                        height: 14 + depth * 6,
                        transform: 'translate(-50%, -50%)',
                        background: c1,
                        color: c1,
                        opacity: 0.55 + depth * 0.45,
                      }}
                    />
                    <span
                      className="dna-node absolute top-1/2 rounded-full"
                      style={{
                        left: `calc(50% - ${dx}px)`,
                        width: 14 + (1 - depth) * 6,
                        height: 14 + (1 - depth) * 6,
                        transform: 'translate(-50%, -50%)',
                        background: c2,
                        color: c2,
                        opacity: 0.55 + (1 - depth) * 0.45,
                      }}
                    />
                    {current && (
                      <span className="pulse-soft absolute left-1/2 top-1/2 h-[46px] w-[110px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/30" />
                    )}
                  </div>

                  <div className="min-w-0 pl-1">
                    {future ? (
                      <span className="text-[12px] font-medium text-white/60">
                        {d === dayNumber + 1 ? '🗳️ Decided by the vote' : '🔒 Not yet written'}
                      </span>
                    ) : muts.length === 0 ? (
                      <span className="text-[12px] text-white/40">Clean board</span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {muts.map((m) => (
                          <span
                            key={m.id}
                            title={m.name}
                            className="rounded-full px-1.5 py-[3px] text-[11px] leading-none"
                            style={{ background: `color-mix(in srgb, ${m.accent} 20%, transparent)` }}
                          >
                            {m.emoji}
                          </span>
                        ))}
                      </div>
                    )}
                    {cfg.isExtinction && !future && <div className="mt-1 text-[10px] font-semibold text-red-300">Extinction event</div>}
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-4 text-center text-[12px] text-white/40">Every vote reshapes the strand. Tomorrow’s node is yours to choose.</p>
        </div>
      </div>
    </div>
  );
}
