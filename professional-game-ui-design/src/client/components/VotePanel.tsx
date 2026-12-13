import { useEffect, useState } from 'react';
import { cn } from '../../utils/cn';
import { useDevvit, type VoteState } from '../hooks/useDevvit';

interface VotePanelProps {
  dayNumber: number;
  /** true when the player has already voted today — panel shows frozen tallies */
  locked: boolean;
  onVoted?: () => void;
}

export default function VotePanel({ dayNumber, locked, onVoted }: VotePanelProps) {
  const api = useDevvit();
  const [state, setState] = useState<VoteState>(() => api.getVoteState(dayNumber));
  const [showBars, setShowBars] = useState(false);

  const hasVoted = locked || state.votedFor !== null;

  useEffect(() => {
    if (!hasVoted) return;
    const t = setTimeout(() => setShowBars(true), 80);
    return () => clearTimeout(t);
  }, [hasVoted]);

  const cast = (id: string) => {
    if (hasVoted) return;
    setState(api.castVote(dayNumber, id));
    onVoted?.();
  };

  const leader = Object.entries(state.tallies).sort((a, b) => b[1] - a[1])[0]?.[0];

  return (
    <section className="glass rounded-3xl p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-white/45">Community vote</div>
          <h3 className="font-display mt-1 text-[18px] font-bold leading-tight">{state.title}</h3>
          <p className="mt-1 text-[12px] leading-snug text-white/55">{state.subtitle}</p>
        </div>
        <span
          className={cn(
            'flex-none rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider',
            hasVoted ? 'bg-white/10 text-white/60' : 'bg-emerald-400/20 text-emerald-300',
          )}
        >
          {hasVoted ? '🔒 Locked' : '● Open'}
        </span>
      </div>

      <div className="mt-4 space-y-2.5">
        {state.options.map((o) => {
          const count = state.tallies[o.id] ?? 0;
          const pct = state.total ? Math.round((count / state.total) * 100) : 0;
          const mine = state.votedFor === o.id;
          return (
            <button
              key={o.id}
              type="button"
              disabled={hasVoted}
              onClick={() => cast(o.id)}
              className={cn(
                'group relative block w-full overflow-hidden rounded-2xl border p-3 text-left transition',
                hasVoted ? 'cursor-default' : 'active:scale-[0.98] hover:bg-white/[0.07]',
                mine ? 'border-white/50' : 'border-white/10',
              )}
              style={{
                background: 'rgba(255,255,255,0.035)',
                borderColor: mine ? o.accent : undefined,
                boxShadow: mine ? `0 0 22px -6px ${o.accent}` : undefined,
              }}
              aria-pressed={mine}
            >
              {/* result bar */}
              <div
                className="vote-fill absolute inset-y-0 left-0"
                style={{
                  width: hasVoted && showBars ? `${pct}%` : '0%',
                  background: `linear-gradient(90deg, color-mix(in srgb, ${o.accent} ${mine ? 38 : 22}%, transparent), color-mix(in srgb, ${o.accent} 6%, transparent))`,
                }}
              />
              <div className="relative flex items-center gap-3">
                <span
                  className="grid h-10 w-10 flex-none place-items-center rounded-xl text-xl"
                  style={{ background: `color-mix(in srgb, ${o.accent} 22%, transparent)` }}
                >
                  {o.emoji}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[14px] font-bold">
                    {o.label}
                    {mine && <span className="rounded-full bg-white/90 px-1.5 py-[1px] text-[9px] font-extrabold uppercase tracking-wide text-[#14142a]">Your vote</span>}
                    {hasVoted && leader === o.id && !mine && <span className="text-[10px] text-amber-300">👑 leading</span>}
                  </div>
                  <p className="line-clamp-1 text-[11.5px] text-white/50">{o.description}</p>
                </div>
                <div className="flex-none text-right">
                  {hasVoted ? (
                    <>
                      <div className="font-display text-[18px] font-extrabold leading-none tabular">{pct}%</div>
                      <div className="mt-0.5 text-[10px] text-white/40 tabular">{count.toLocaleString('en-US')}</div>
                    </>
                  ) : (
                    <span className="rounded-full border border-white/20 px-3 py-1.5 text-[12px] font-bold text-white/80 transition group-hover:bg-white/10">Vote</span>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <p className="mt-3 text-center text-[11px] text-white/40">
        {hasVoted
          ? `${state.total.toLocaleString('en-US')} votes · results are final for Day ${dayNumber}`
          : 'One vote per day. You can’t change it after.'}
      </p>
    </section>
  );
}
