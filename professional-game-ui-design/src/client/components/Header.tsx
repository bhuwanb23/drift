import { useState } from 'react';
import type { MutationMeta } from '../../shared/types';
import { cn } from '../../utils/cn';
import { TILE_COLORS } from '../utils/colors';

export interface HeaderProps {
  dayNumber: number;
  activeMutations: MutationMeta[];
  streak: number;
  isExtinction: boolean;
}

const MAX_PILLS = 3;

export function Wordmark({ size = 14 }: { size?: number }) {
  const cells = [TILE_COLORS.RED, TILE_COLORS.BLUE, TILE_COLORS.YELLOW, TILE_COLORS.GREEN];
  return (
    <div className="flex items-center gap-1.5">
      <div className="grid grid-cols-2 gap-[2px]" style={{ width: size + 2, height: size + 2 }} aria-hidden="true">
        {cells.map((c, i) => (
          <span key={i} className="rounded-[3px]" style={{ background: c.base, boxShadow: `inset 0 -1.5px 0 ${c.shadow}` }} />
        ))}
      </div>
      <span className="font-display font-extrabold leading-none tracking-[0.2em]" style={{ fontSize: size }}>
        DRIFT
      </span>
    </div>
  );
}

function DayBadge({ dayNumber, isExtinction, complex }: { dayNumber: number; isExtinction: boolean; complex: boolean }) {
  if (isExtinction) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-red-400/40 bg-gradient-to-r from-[#5c0d14] to-[#8e1b1b] px-2 py-[1px] text-[10px] font-bold leading-4 text-red-100 shadow-[0_0_14px_-2px_rgba(255,60,60,0.7)]">
        <span aria-hidden="true">💀🔥</span> Day {dayNumber}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-gradient-to-r from-[#6a4cf0] to-[#3a8ff0] px-2 py-[1px] text-[10px] font-bold leading-4 text-white shadow-[0_0_14px_-4px_rgba(110,100,255,0.9)]">
      Day {dayNumber}
      {dayNumber === 1 && (
        <span className="rounded-full bg-emerald-400 px-1 text-[8px] font-extrabold leading-3 tracking-wider text-emerald-950">NEW</span>
      )}
      {dayNumber >= 8 && complex && (
        <span className="text-amber-200" title="Complex day — 4+ mutations" aria-label="complex day">
          ◆
        </span>
      )}
    </span>
  );
}

/** Pure display component — no game state, no engine. */
export default function Header({ dayNumber, activeMutations, streak, isExtinction }: HeaderProps) {
  const [open, setOpen] = useState<string | null>(null);
  const shown = activeMutations.slice(0, MAX_PILLS);
  const extra = activeMutations.length - shown.length;
  const detail = open && open !== 'more' ? activeMutations.find((m) => m.id === open) : null;

  return (
    <header
      className="relative z-30 flex h-14 flex-none items-center justify-between gap-2"
      style={{
        paddingLeft: 'max(16px, env(safe-area-inset-left))',
        paddingRight: 'max(16px, env(safe-area-inset-right))',
      }}
    >
      {/* Left — wordmark + day chip */}
      <div className="flex min-w-[78px] flex-col items-start gap-1">
        <Wordmark size={14} />
        <DayBadge dayNumber={dayNumber} isExtinction={isExtinction} complex={activeMutations.length > 3} />
      </div>

      {/* Center — mutation pills */}
      <div className="flex min-w-0 flex-1 items-center justify-center gap-1.5">
        {activeMutations.length === 0 ? (
          <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-white/60">
            ✨ Clean board
          </span>
        ) : (
          <>
            {shown.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setOpen(open === m.id ? null : m.id)}
                className={cn(
                  'relative flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-1 text-[11px] font-semibold leading-none transition active:scale-95',
                  open === m.id ? 'brightness-125' : 'hover:brightness-125',
                )}
                style={{
                  color: m.accent,
                  background: `color-mix(in srgb, ${m.accent} 14%, transparent)`,
                  borderColor: `color-mix(in srgb, ${m.accent} 38%, transparent)`,
                }}
                aria-label={`${m.name} mutation${isExtinction ? ', candidate for extinction' : ''}`}
              >
                <span aria-hidden="true" className="text-[13px]">
                  {m.emoji}
                </span>
                <span className="hidden min-[420px]:inline">{m.name}</span>
                {isExtinction && (
                  <span className="absolute -right-1 -top-1.5 text-[9px] drop-shadow-[0_0_4px_rgba(255,60,60,0.9)]" aria-hidden="true">
                    🗑️
                  </span>
                )}
              </button>
            ))}
            {extra > 0 && (
              <button
                type="button"
                onClick={() => setOpen(open === 'more' ? null : 'more')}
                className="rounded-full border border-white/15 bg-white/8 px-2 py-1 text-[11px] font-bold leading-none text-white/80 transition active:scale-95"
              >
                +{extra}
                <span className="hidden min-[420px]:inline"> more</span>
              </button>
            )}
          </>
        )}
      </div>

      {/* Right — streak */}
      <div className="flex min-w-[78px] justify-end">
        {streak > 0 && (
          <span
            className="flex items-center gap-1 rounded-full bg-gradient-to-b from-[#ffb53d] to-[#ff7a1a] px-2.5 py-1 text-xs font-extrabold leading-none text-[#3a1500] shadow-[0_4px_14px_-4px_rgba(255,140,30,0.8),inset_0_1px_0_rgba(255,255,255,0.5)]"
            aria-label={`${streak} day streak`}
          >
            <span aria-hidden="true">🔥</span>
            <span className="tabular">{streak}</span>
          </span>
        )}
      </div>

      {/* Mutation detail popover */}
      {open && (
        <>
          <button type="button" aria-label="Close" className="fixed inset-0 z-30 cursor-default" onClick={() => setOpen(null)} />
          <div className="screen-enter glass-solid absolute left-1/2 top-[calc(100%-2px)] z-40 w-[min(340px,calc(100vw-24px))] -translate-x-1/2 rounded-2xl p-3 text-left">
            {(detail ? [detail] : activeMutations).map((m) => (
              <div key={m.id} className="flex gap-3 py-1.5">
                <span
                  className="grid h-9 w-9 flex-none place-items-center rounded-xl text-lg"
                  style={{ background: `color-mix(in srgb, ${m.accent} 20%, transparent)` }}
                >
                  {m.emoji}
                </span>
                <div className="min-w-0">
                  <div className="text-[13px] font-bold" style={{ color: m.accent }}>
                    {m.name}
                    {isExtinction && <span className="ml-1.5 text-[10px] font-semibold text-red-300">🗑️ extinction candidate</span>}
                  </div>
                  <p className="text-[12px] leading-snug text-white/65">{m.description}</p>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </header>
  );
}
