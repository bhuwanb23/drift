import { useEffect, useRef } from 'react';
import type { MutationMeta, TileColor } from '../../shared/types';
import { cn } from '../../utils/cn';
import type { DaySummary, FailMode } from '../hooks/useDevvit';
import MiniTile from './MiniTile';

interface StartScreenProps {
  dayNumber: number;
  mutations: MutationMeta[];
  maxMoves: number;
  isExtinction: boolean;
  hasPlayed: boolean;
  streak: number;
  summaries: DaySummary[];
  onSelectDay: (day: number) => void;
  onPlay: () => void;
  failMode: FailMode;
  onFailMode: (mode: FailMode) => void;
  onReset: () => void;
}

const COLORS: TileColor[] = ['RED', 'BLUE', 'GREEN', 'YELLOW', 'PURPLE'];

const FLOATERS = [
  { x: '8%', y: '12%', s: 38, c: 0, dur: 15, dx: 22, dy: -36 },
  { x: '86%', y: '9%', s: 30, c: 3, dur: 18, dx: -18, dy: 30 },
  { x: '92%', y: '44%', s: 44, c: 1, dur: 17, dx: -24, dy: -28 },
  { x: '4%', y: '52%', s: 34, c: 4, dur: 19, dx: 26, dy: 22 },
  { x: '14%', y: '86%', s: 42, c: 2, dur: 16, dx: 20, dy: -30 },
  { x: '80%', y: '90%', s: 32, c: 0, dur: 21, dx: -22, dy: -24 },
];

export default function StartScreen({
  dayNumber,
  mutations,
  maxMoves,
  isExtinction,
  hasPlayed,
  streak,
  summaries,
  onSelectDay,
  onPlay,
  failMode,
  onFailMode,
  onReset,
}: StartScreenProps) {
  const selectedRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    selectedRef.current?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [dayNumber]);

  return (
    <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-[460px] flex-col px-4 pb-8 pt-10 screen-enter">
      {/* Floating decoration */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
        {FLOATERS.map((f, i) => (
          <div
            key={i}
            className="float-tile absolute opacity-[0.22]"
            style={
              {
                left: f.x,
                top: f.y,
                '--dur': `${f.dur}s`,
                '--dx': `${f.dx}px`,
                '--dy': `${f.dy}px`,
                '--delay': `${-i * 2.3}s`,
              } as React.CSSProperties
            }
          >
            <MiniTile color={COLORS[f.c]} size={f.s} />
          </div>
        ))}
      </div>

      {/* Hero */}
      <div className="flex flex-col items-center text-center">
        <div className="logo-float grid grid-cols-2 gap-1.5 drop-shadow-[0_18px_30px_rgba(110,90,255,0.45)]" aria-hidden="true">
          <MiniTile color="RED" size={44} />
          <MiniTile color="BLUE" size={44} />
          <MiniTile color="YELLOW" size={44} />
          <MiniTile color="GREEN" size={44} />
        </div>
        <h1
          className="font-display mt-5 bg-gradient-to-b from-white via-white to-[#a9b4ff] bg-clip-text text-[46px] font-extrabold leading-none tracking-[0.16em] text-transparent"
          style={{ paddingLeft: '0.16em' }}
        >
          DRIFT
        </h1>
        <p className="mt-3 max-w-[300px] text-[14px] leading-snug text-white/60">
          The daily match-3 that <span className="font-semibold text-white/90">mutates</span>. Same board for everyone.
          One shot. Let the community evolve it.
        </p>
      </div>

      {/* Today's card */}
      <section className="glass rise-in relative mt-7 overflow-hidden rounded-3xl p-5" style={{ '--d': '120ms' } as React.CSSProperties}>
        <div
          className="pointer-events-none absolute -right-16 -top-16 h-44 w-44 rounded-full blur-3xl"
          style={{ background: isExtinction ? 'rgba(255,60,60,0.35)' : 'rgba(110,100,255,0.35)' }}
          aria-hidden="true"
        />
        <div className="relative flex items-start justify-between">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-white/45">
              {hasPlayed ? 'Completed' : isExtinction ? 'Extinction Day' : 'Today’s Drift'}
            </div>
            <div className="font-display mt-1 flex items-center gap-2 text-[28px] font-extrabold leading-none">
              {isExtinction && <span aria-hidden="true">💀🔥</span>}
              Day {dayNumber}
              {dayNumber === 1 && (
                <span className="rounded-full bg-emerald-400 px-1.5 py-0.5 text-[9px] font-extrabold tracking-wider text-emerald-950">NEW</span>
              )}
              {dayNumber >= 8 && mutations.length > 3 && <span className="text-[16px] text-amber-300">◆</span>}
            </div>
          </div>
          {streak > 0 && (
            <span className="flex items-center gap-1 rounded-full bg-gradient-to-b from-[#ffb53d] to-[#ff7a1a] px-2.5 py-1 text-xs font-extrabold text-[#3a1500] shadow-[0_4px_14px_-4px_rgba(255,140,30,0.8)]">
              🔥 {streak}
            </span>
          )}
        </div>

        <div className="relative mt-4 space-y-2">
          {mutations.length === 0 ? (
            <div className="flex items-center gap-3 rounded-2xl border border-white/8 bg-white/[0.04] p-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/8 text-xl">✨</span>
              <div>
                <div className="text-[13px] font-bold">Clean board</div>
                <p className="text-[12px] leading-snug text-white/55">No mutations yet. The perfect place to learn the ropes.</p>
              </div>
            </div>
          ) : (
            mutations.map((m) => (
              <div
                key={m.id}
                className="flex items-center gap-3 rounded-2xl border p-3"
                style={{
                  borderColor: `color-mix(in srgb, ${m.accent} 28%, transparent)`,
                  background: `color-mix(in srgb, ${m.accent} 8%, transparent)`,
                }}
              >
                <span
                  className="grid h-10 w-10 flex-none place-items-center rounded-xl text-xl"
                  style={{ background: `color-mix(in srgb, ${m.accent} 20%, transparent)` }}
                >
                  {m.emoji}
                </span>
                <div className="min-w-0">
                  <div className="text-[13px] font-bold" style={{ color: m.accent }}>
                    {m.name}
                    {isExtinction && <span className="ml-1.5 text-[10px] text-red-300">🗑️</span>}
                  </div>
                  <p className="line-clamp-2 text-[12px] leading-snug text-white/60">{m.description}</p>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="relative mt-4 grid grid-cols-3 gap-2 text-center">
          {[
            ['⚡', `${maxMoves}`, 'moves'],
            ['▦', '5×5', 'grid'],
            ['🎯', '1', 'attempt'],
          ].map(([icon, value, label]) => (
            <div key={label} className="rounded-xl bg-black/20 py-2">
              <div className="font-display text-[16px] font-bold leading-none">
                <span className="mr-1 text-[13px] opacity-80">{icon}</span>
                {value}
              </div>
              <div className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-white/40">{label}</div>
            </div>
          ))}
        </div>

        <button type="button" onClick={onPlay} className="btn-primary relative mt-5 h-14 w-full text-[17px]">
          {hasPlayed ? 'View your results' : 'Play Day ' + dayNumber}
          <span className="ml-2" aria-hidden="true">
            {hasPlayed ? '→' : '▶'}
          </span>
        </button>
      </section>

      {/* Timeline */}
      <section className="rise-in mt-6" style={{ '--d': '220ms' } as React.CSSProperties}>
        <div className="mb-2 flex items-baseline justify-between px-1">
          <h2 className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/45">The Drift Timeline</h2>
          <span className="text-[11px] text-white/35">tap a day to preview</span>
        </div>
        <div className="no-scrollbar -mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-2">
          {summaries.map((s) => {
            const active = s.day === dayNumber;
            return (
              <button
                key={s.day}
                ref={active ? selectedRef : undefined}
                type="button"
                onClick={() => onSelectDay(s.day)}
                aria-pressed={active}
                aria-label={`Day ${s.day}${s.played ? `, played, score ${s.score}` : ''}`}
                className={cn(
                  'relative flex w-[74px] flex-none snap-center flex-col items-center rounded-2xl border px-1 pb-2.5 pt-2 transition active:scale-95',
                  active
                    ? 'border-[#8b6cff] bg-gradient-to-b from-[#8b6cff]/30 to-[#3ad0ff]/10 shadow-[0_0_24px_-6px_rgba(139,108,255,0.9)]'
                    : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.08]',
                )}
              >
                <span className="text-[9px] font-bold uppercase tracking-widest text-white/45">Day</span>
                <span className="font-display text-[22px] font-extrabold leading-none">{s.isExtinction ? '💀' : s.day}</span>
                <span className="mt-1.5 flex h-4 items-center gap-0.5 text-[11px]">
                  {s.mutationEmojis.length === 0 ? (
                    <span className="text-white/35">✨</span>
                  ) : (
                    s.mutationEmojis.slice(0, 3).map((e, i) => <span key={i}>{e}</span>)
                  )}
                  {s.mutationEmojis.length > 3 && <span className="text-[9px] font-bold text-white/50">+{s.mutationEmojis.length - 3}</span>}
                </span>
                <span
                  className={cn(
                    'mt-1.5 rounded-full px-1.5 py-[2px] text-[9px] font-bold tabular',
                    s.played ? 'bg-emerald-400/20 text-emerald-300' : 'bg-white/8 text-white/45',
                  )}
                >
                  {s.played ? `✓ ${s.score?.toLocaleString('en-US')}` : 'Open'}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* How to play */}
      <section className="rise-in mt-5 grid grid-cols-3 gap-2" style={{ '--d': '300ms' } as React.CSSProperties}>
        {[
          ['👆', 'Tap two neighbours to swap'],
          ['✨', 'Match 3+ and chase cascades'],
          ['🔺', 'Shapes help every player see colour'],
        ].map(([icon, text]) => (
          <div key={text} className="glass rounded-2xl px-2.5 py-3 text-center">
            <div className="text-xl">{icon}</div>
            <p className="mt-1 text-[11px] leading-tight text-white/60">{text}</p>
          </div>
        ))}
      </section>

      {/* Developer tools */}
      <details className="group mt-6 rounded-2xl border border-white/8 bg-black/20 px-4 py-3 text-[12px] text-white/55">
        <summary className="cursor-pointer select-none list-none font-semibold text-white/50 marker:hidden">
          <span className="mr-1.5 inline-block transition group-open:rotate-90">▸</span>
          Developer tools
        </summary>
        <div className="mt-3 space-y-3">
          <label className="block">
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-white/40">Next score submission</span>
            <select
              value={failMode}
              onChange={(e) => onFailMode(e.target.value as FailMode)}
              className="w-full rounded-xl border border-white/10 bg-[#0d1226] px-3 py-2 text-[13px] text-white outline-none focus:border-[#8b6cff]"
            >
              <option value="none">Succeeds normally</option>
              <option value="network">Fails (network error → Retry)</option>
              <option value="lost">Server saves, response lost (→ 409 on retry)</option>
            </select>
          </label>
          <button type="button" onClick={onReset} className="btn-ghost w-full px-3 py-2 text-[13px] font-semibold text-red-300">
            Reset all progress
          </button>
        </div>
      </details>
    </div>
  );
}
