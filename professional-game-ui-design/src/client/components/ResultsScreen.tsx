import { useEffect, useMemo, useRef, useState } from 'react';
import type { GameOverReason, GameResult, MutationMeta, SubmitResponse } from '../../shared/types';
import { mulberry32 } from '../../shared/rng';
import { cn } from '../../utils/cn';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { TILE_COLORS } from '../utils/colors';
import DnaOverlay from './DnaOverlay';
import { Wordmark } from './Header';
import MiniTile from './MiniTile';
import VotePanel from './VotePanel';

export interface ResultsScreenProps {
  /** One component, two modes. READONLY = submit is disabled, the "already played" banner is shown. */
  mode: 'RESULTS' | 'RESULTS_READONLY';
  dayNumber: number;
  isExtinction: boolean;
  mutations: MutationMeta[];
  streak: number;
  result: GameResult | null;
  standing: SubmitResponse | null;
  hasVoted: boolean;
  onBack: () => void;
  onReload: () => void;
}

const REASONS: Record<GameOverReason, { icon: string; text: string }> = {
  no_moves_left: { icon: '⚡', text: 'Out of moves' },
  no_valid_moves: { icon: '🔍', text: 'No valid moves left' },
  bomb_exploded: { icon: '💥', text: 'The bomb detonated' },
};

function tier(percentile: number): { label: string; color: string } {
  if (percentile <= 5) return { label: 'Legendary', color: '#ffd166' };
  if (percentile <= 15) return { label: 'Brilliant', color: '#a78bfa' };
  if (percentile <= 40) return { label: 'Sharp', color: '#5eead4' };
  if (percentile <= 70) return { label: 'Solid', color: '#93c5fd' };
  return { label: 'Warming up', color: '#cbd5e1' };
}

function useCountUp(target: number, duration: number, enabled: boolean) {
  const [v, setV] = useState(enabled ? 0 : target);
  useEffect(() => {
    if (!enabled) {
      setV(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      setV(Math.round(target * (1 - Math.pow(1 - p, 4))));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, duration, enabled]);
  return v;
}

function useCountdown() {
  const compute = () => {
    const now = new Date();
    const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
    const s = Math.max(0, Math.floor((next - now.getTime()) / 1000));
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
  };
  const [t, setT] = useState(compute);
  useEffect(() => {
    const id = setInterval(() => setT(compute()), 1000);
    return () => clearInterval(id);
  }, []);
  return t;
}

function Confetti() {
  const pieces = useMemo(() => {
    const rng = mulberry32(2024);
    const palette = Object.values(TILE_COLORS).map((c) => c.base);
    return Array.from({ length: 44 }, (_, i) => ({
      id: i,
      x: `${Math.round(rng() * 100)}%`,
      c: palette[i % palette.length],
      w: 6 + Math.round(rng() * 5),
      h: 10 + Math.round(rng() * 8),
      delay: `${(rng() * 0.7).toFixed(2)}s`,
      dur: `${(2.4 + rng() * 1.6).toFixed(2)}s`,
      drift: `${Math.round((rng() - 0.5) * 160)}px`,
      rot: `${Math.round(360 + rng() * 720)}deg`,
    }));
  }, []);
  const [alive, setAlive] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setAlive(false), 5000);
    return () => clearTimeout(t);
  }, []);
  if (!alive) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-40 overflow-hidden" aria-hidden="true">
      {pieces.map((p) => (
        <span
          key={p.id}
          className="confetti-piece"
          style={
            {
              '--x': p.x,
              '--c': p.c,
              '--w': `${p.w}px`,
              '--h': `${p.h}px`,
              '--delay': p.delay,
              '--dur': p.dur,
              '--drift': p.drift,
              '--rot': p.rot,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

function RankRing({ percentile, color }: { percentile: number; color: string }) {
  const R = 40;
  const C = 2 * Math.PI * R;
  const fill = Math.max(6, 100 - percentile + 1);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setOn(true), 250);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="relative h-[104px] w-[104px] flex-none">
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r={R} fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth="9" />
        <circle
          cx="50"
          cy="50"
          r={R}
          fill="none"
          stroke={color}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={C}
          strokeDashoffset={on ? C * (1 - fill / 100) : C}
          style={{ transition: 'stroke-dashoffset 1400ms cubic-bezier(0.2,0.8,0.2,1)', filter: `drop-shadow(0 0 6px ${color})` }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <div className="text-[9px] font-bold uppercase tracking-widest text-white/45">Top</div>
          <div className="font-display text-[26px] font-extrabold leading-none tabular">{percentile}%</div>
        </div>
      </div>
    </div>
  );
}

export default function ResultsScreen({
  mode,
  dayNumber,
  isExtinction,
  mutations,
  streak,
  result,
  standing,
  hasVoted,
  onBack,
  onReload,
}: ResultsScreenProps) {
  const reduced = useReducedMotion();
  const readonly = mode === 'RESULTS_READONLY';
  const [dnaOpen, setDnaOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countdown = useCountdown();
  const shownScore = useCountUp(result?.score ?? 0, 1300, !readonly && !reduced);

  useEffect(
    () => () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    },
    [],
  );

  const share = async () => {
    if (!standing) return;
    try {
      await navigator.clipboard.writeText(standing.shareText);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = standing.shareText;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {
        /* ignore */
      }
      document.body.removeChild(ta);
    }
    setCopied(true);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(false), 2200);
  };

  const topBar = (
    <div className="flex items-center justify-between">
      <button type="button" onClick={onBack} className="btn-ghost flex items-center gap-1.5 px-3 py-2 text-[13px] font-semibold">
        <span aria-hidden="true">←</span> All days
      </button>
      <div className="flex items-center gap-2">
        <Wordmark size={13} />
        {streak > 0 && (
          <span className="flex items-center gap-1 rounded-full bg-gradient-to-b from-[#ffb53d] to-[#ff7a1a] px-2 py-1 text-[11px] font-extrabold leading-none text-[#3a1500]">
            🔥 {streak}
          </span>
        )}
      </div>
    </div>
  );

  // todayResult missing although hasPlayedToday (server 409 + lost response)
  if (!result || !standing) {
    return (
      <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-[460px] flex-col px-4 pb-8 pt-6 screen-enter">
        {topBar}
        <div className="glass m-auto w-full rounded-3xl p-8 text-center">
          <div className="text-5xl">📬</div>
          <h2 className="font-display mt-4 text-[22px] font-extrabold">You played today — Day {dayNumber}</h2>
          <p className="mt-2 text-[14px] leading-snug text-white/60">
            Your score is safely stored, but we couldn’t load the details. Try reloading to fetch your results.
          </p>
          <button type="button" onClick={onReload} className="btn-primary mt-6 h-12 w-full text-[15px]">
            Reload
          </button>
        </div>
      </div>
    );
  }

  const t = tier(standing.percentile);
  const reason = REASONS[result.gameOverReason];

  return (
    <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-[460px] flex-col gap-4 px-4 pb-10 pt-6 screen-enter">
      {!readonly && !reduced && <Confetti />}
      {topBar}

      {readonly && (
        <div className="rise-in flex items-center gap-2.5 rounded-2xl border border-emerald-400/25 bg-emerald-400/10 px-4 py-2.5 text-[13px] text-emerald-200">
          <span className="text-base" aria-hidden="true">
            ✅
          </span>
          <span>
            <b className="font-bold">You’ve already played Day {dayNumber}.</b>{' '}
            <span className="text-emerald-200/70">Your result is locked in.</span>
          </span>
        </div>
      )}

      {/* Hero */}
      <section className="glass rise-in relative overflow-hidden rounded-[28px] p-6 text-center" style={{ '--d': '60ms' } as React.CSSProperties}>
        <div
          className="pointer-events-none absolute -top-24 left-1/2 h-56 w-72 -translate-x-1/2 rounded-full blur-3xl"
          style={{ background: `${t.color}40` }}
          aria-hidden="true"
        />
        <div className="relative flex items-center justify-center gap-2 text-[11px] font-bold uppercase tracking-[0.22em] text-white/50">
          {isExtinction && <span aria-hidden="true">💀🔥</span>}
          Day {dayNumber} · {reason.icon} {reason.text}
        </div>
        <div className="relative mt-3 font-display text-[64px] font-extrabold leading-none tabular drop-shadow-[0_6px_30px_rgba(139,108,255,0.45)]">
          {shownScore.toLocaleString('en-US')}
        </div>
        <div className="relative mt-1 text-[12px] font-semibold uppercase tracking-[0.25em] text-white/40">points</div>

        <div className="relative mt-5 flex items-center justify-center gap-5 rounded-2xl bg-black/25 p-4">
          <RankRing percentile={standing.percentile} color={t.color} />
          <div className="text-left">
            <span
              className="inline-block rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider"
              style={{ background: `${t.color}26`, color: t.color }}
            >
              {t.label}
            </span>
            <div className="font-display mt-1.5 text-[30px] font-extrabold leading-none tabular">
              #{standing.rank.toLocaleString('en-US')}
            </div>
            <div className="mt-1 text-[12px] text-white/50 tabular">of {standing.totalPlayers.toLocaleString('en-US')} players</div>
          </div>
        </div>
      </section>

      {/* Stats */}
      <section className="grid grid-cols-3 gap-2.5">
        {[
          ['⚡', `${result.movesUsed}/${result.maxMoves}`, 'Moves used'],
          ['🔥', `×${Math.max(1, result.bestCombo)}`, 'Best combo'],
          ['✨', `${result.totalMatches}`, 'Matches'],
        ].map(([icon, value, label], i) => (
          <div
            key={label}
            className="glass pop-in rounded-2xl px-2 py-3.5 text-center"
            style={{ '--d': `${160 + i * 80}ms` } as React.CSSProperties}
          >
            <div className="text-lg">{icon}</div>
            <div className="font-display mt-0.5 text-[20px] font-extrabold leading-none tabular">{value}</div>
            <div className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-white/40">{label}</div>
          </div>
        ))}
      </section>

      {/* Final board + share */}
      <section className="glass rise-in rounded-3xl p-5" style={{ '--d': '300ms' } as React.CSSProperties}>
        <div className="flex items-center gap-5">
          <div className="grid grid-cols-5 gap-[3px] rounded-xl bg-black/30 p-[5px]" aria-label="Your final board">
            {result.finalBoard.flat().map((c, i) => (
              <MiniTile key={i} color={c} size={28} />
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-white/45">Final board</div>
            <p className="mt-1 text-[12.5px] leading-snug text-white/60">
              Share your score — everyone saw this exact board today.
            </p>
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={share} className="btn-primary h-10 flex-1 text-[13px]">
                {copied ? '✓ Copied!' : 'Share'}
              </button>
              <button type="button" onClick={() => setDnaOpen(true)} className="btn-ghost h-10 flex-1 text-[13px] font-semibold">
                🧬 View DNA
              </button>
            </div>
          </div>
        </div>
        <pre
          className={cn(
            'mt-4 overflow-hidden whitespace-pre-wrap rounded-xl bg-black/30 p-3 font-sans text-[11.5px] leading-[1.35] text-white/55 transition-opacity',
            copied && 'text-white/80',
          )}
        >
          {standing.shareText}
        </pre>
      </section>

      {/* Vote */}
      <div className="rise-in" style={{ '--d': '380ms' } as React.CSSProperties}>
        <VotePanel dayNumber={dayNumber} locked={hasVoted} />
      </div>

      {/* Next day */}
      <section className="rise-in rounded-2xl border border-white/8 bg-black/20 px-5 py-4 text-center" style={{ '--d': '460ms' } as React.CSSProperties}>
        <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-white/40">Tomorrow’s Drift unlocks in</div>
        <div className="font-display mt-1.5 text-[30px] font-extrabold tabular tracking-wider">{countdown}</div>
        <div className="mt-1 flex justify-center gap-1 text-lg" aria-hidden="true">
          {mutations.map((m) => (
            <span key={m.id}>{m.emoji}</span>
          ))}
        </div>
        <button type="button" onClick={onBack} className="btn-ghost mt-3 px-4 py-2 text-[13px] font-semibold">
          Browse the timeline
        </button>
      </section>

      {dnaOpen && <DnaOverlay dayNumber={dayNumber} onClose={() => setDnaOpen(false)} />}
    </div>
  );
}
