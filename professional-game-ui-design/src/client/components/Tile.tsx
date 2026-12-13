import { memo, useEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, MouseEvent, PointerEvent } from 'react';
import type { AnimState, TileColor } from '../../shared/types';
import { TILE_COLORS } from '../utils/colors';
import { cn } from '../../utils/cn';

export interface TileProps {
  // Visual state — direct TileState fields
  color: TileColor;
  selected: boolean;
  matched: boolean;
  fogged: boolean;
  frozen: boolean;
  isBomb: boolean;
  bombCountdown: number;
  isGhost: boolean;
  justFallen: boolean;
  row: number;
  col: number;
  // Interaction
  onTap: (row: number, col: number) => void;
  disabled: boolean;
  // Parent-controlled animation lifecycle
  animState: AnimState;
}

const PEEK_MS = 1000;
const LIFTED: AnimState[] = ['selected', 'swap-out', 'swap-in', 'match-explode', 'denied'];

function EyeIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function TileComponent({
  color,
  selected,
  matched,
  fogged,
  frozen,
  isBomb,
  bombCountdown,
  isGhost,
  justFallen,
  row,
  col,
  onTap,
  disabled,
  animState,
}: TileProps) {
  const spec = TILE_COLORS[color];
  const Shape = spec.shapeComponent;

  const [peeking, setPeeking] = useState(false);
  const peekTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevRow = useRef(row);
  const fallDistance = Math.abs(row - prevRow.current);

  useEffect(() => {
    prevRow.current = row;
  }, [row]);
  useEffect(
    () => () => {
      if (peekTimer.current) clearTimeout(peekTimer.current);
    },
    [],
  );

  // `selected` / `matched` flags are honoured even when the parent leaves animState idle
  const anim: AnimState = animState !== 'idle' ? animState : matched ? 'match-explode' : selected ? 'selected' : 'idle';
  const isSelected = anim === 'selected';
  const critical = isBomb && bombCountdown <= 2;
  // Fogged tiles must not leak their colour — not even through anti-aliased edges — until peeked
  const hidden = fogged && !peeking;

  const peek = () => {
    setPeeking(true);
    if (peekTimer.current) clearTimeout(peekTimer.current);
    peekTimer.current = setTimeout(() => setPeeking(false), PEEK_MS);
  };

  // onPointerDown, not onClick: fires instantly on touch (no ~300ms delay)
  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault(); // kills the synthetic click that follows on mobile → no double trigger
    if (disabled) return;
    if (fogged) peek();
    onTap(row, col);
  };
  // Swallow the click entirely — everything is handled on pointerdown
  const handleClick = (e: MouseEvent<HTMLDivElement>) => e.preventDefault();
  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (disabled) return;
    if (fogged) peek();
    onTap(row, col);
  };

  // Movement timing for the positional wrapper
  let moveDur = 160;
  let moveEase = 'cubic-bezier(0.4, 0, 0.2, 1)';
  if (anim === 'swap-out') moveDur = 170;
  else if (anim === 'swap-in') moveDur = 150;
  else if (anim === 'fall-in' || justFallen) {
    moveDur = Math.min(300, 120 + 45 * Math.max(1, fallDistance));
    moveEase = 'cubic-bezier(0.3, 1.15, 0.6, 1)';
  }

  const slotStyle = {
    '--row': row,
    '--col': col,
    '--move-dur': `${moveDur}ms`,
    '--move-ease': moveEase,
    '--spawn-dur': `${190 + row * 30}ms`,
    '--land-dur': `${moveDur + 40}ms`,
  } as CSSProperties;

  const tileStyle = {
    '--c-base': hidden ? '#6d778c' : spec.base,
    '--c-light': hidden ? '#98a2b8' : spec.light,
    '--c-shadow': hidden ? '#3a4153' : spec.shadow,
    '--scan-i': row * 5 + col,
  } as CSSProperties;

  // Screen-reader label. Fogged tiles don't leak their colour.
  let label = hidden ? 'Fogged tile' : `${spec.colorLabel} ${spec.shapeName} tile`;
  label += ` at row ${row + 1} column ${col + 1}`;
  if (isSelected) label += ', selected';
  if (frozen) label += ', frozen';
  if (isBomb) label += `, bomb with ${bombCountdown} moves remaining`;
  if (isGhost) label += ', shimmering';

  return (
    <div className={cn('tile-slot', LIFTED.includes(anim) && 'is-lifted')} style={slotStyle}>
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-pressed={isSelected}
        aria-disabled={disabled}
        className={cn('tile', `anim-${anim}`, disabled && 'is-disabled', critical && 'is-critical', hidden && 'is-hidden')}
        style={tileStyle}
        onPointerDown={handlePointerDown}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
      >
        <div className="tile-face">
          {/* Layer 4 — shape (or a corner shape when a bomb takes the centre) */}
          {isBomb ? <Shape className="tile-corner-shape" /> : <Shape className="tile-shape" />}

          {/* Layer 5 — mutation overlays */}
          {isGhost && (
            <>
              <div className="tile-ghost" />
              <div className="tile-ghost-glint" />
            </>
          )}

          {fogged && (
            <div className={cn('tile-fog', peeking && 'is-peek')}>
              <span className="tile-fog-q" aria-hidden="true">
                ?
              </span>
              <EyeIcon className="tile-eye" />
            </div>
          )}
          {fogged && peeking && <div className="tile-peekbar" />}

          {frozen && (
            <>
              <div className="tile-frost" />
              <span className="tile-snow" aria-hidden="true">
                ❄️
              </span>
            </>
          )}

          {isBomb && (
            <div className="tile-bomb">
              <span className="tile-bomb-emoji" aria-hidden="true">
                {bombCountdown <= 0 ? '💥' : '💣'}
              </span>
              <span className="tile-bomb-chip">{bombCountdown}</span>
            </div>
          )}
        </div>

        {anim === 'match-explode' && (
          <div className="tile-particles" aria-hidden="true">
            {Array.from({ length: 8 }, (_, i) => (
              <span
                key={i}
                className="tile-particle"
                style={
                  {
                    '--a': `${i * 45 + ((row * 17 + col * 29) % 22)}deg`,
                    '--dist': `${30 + ((i * 7 + row * 3 + col * 5) % 14)}px`,
                  } as CSSProperties
                }
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default memo(TileComponent);
