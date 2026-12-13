/**
 * DRIFT — Tile (Phase 6 §6.1)
 * -----------------------------
 * Zero knowledge of the board, rules, or other tiles: every prop is a
 * TileState field, a callback, or an animation instruction. The parent
 * (Grid) owns orchestration; Tile is a stack of visual layers.
 *
 * Touch: onPointerDown (no ~300ms mobile delay) with preventDefault to
 * kill the ghost onClick. `disabled` is a manual guard + class — never
 * the HTML disabled attribute (form-only).
 */
import type { CSSProperties, PointerEvent } from 'react';
import { memo } from 'react';
import type { TileColor } from '@shared/types';
import { ShapeSvg, TILE_COLORS, TILE_COLOR_NAMES } from '../utils/colors';
import type { AnimState, FallVars } from '../hooks/useGame';

export interface TileProps {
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
  onTap: (row: number, col: number) => void;
  disabled: boolean;
  animState: AnimState;
  /** Cell-delta toward the swap partner (swap-out translate target). */
  swapDelta?: { dc: number; dr: number };
  /** Scan-wave delay for the no-valid-moves animation. */
  scanDelayMs?: number;
  /** Frozen-denied red flash (brief border pulse, not an animState). */
  denied?: boolean;
  /** Gravity fall variables (Phase 7 §7.8) — present only mid gravity-fill. */
  fall?: FallVars;
}

const TileImpl = ({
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
  swapDelta,
  scanDelayMs,
  denied = false,
  fall,
}: TileProps) => {
  const spec = TILE_COLORS[color];
  const colorName = TILE_COLOR_NAMES[color];

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>): void => {
    if (disabled) return;
    // Block the synthetic click that would double-fire the tap.
    event.preventDefault();
    onTap(row, col);
  };

  const ariaParts = [`${colorName} tile at row ${row + 1} column ${col + 1}`];
  if (selected) ariaParts.push('selected');
  if (frozen) ariaParts.push('frozen');
  if (fogged) ariaParts.push('fogged');
  if (isBomb) ariaParts.push(`bomb with ${bombCountdown} moves remaining`);

  const style: Record<string, string | number> = {
    '--tile-base': spec.base,
    '--tile-light': spec.light,
    '--tile-shadow': spec.shadow,
    '--scan-delay': `${scanDelayMs ?? 0}ms`,
  };
  if (swapDelta && (animState === 'swap-out' || animState === 'swap-in')) {
    style['--dx'] = `calc((100% + var(--grid-gap)) * ${swapDelta.dc})`;
    style['--dy'] = `calc((100% + var(--grid-gap)) * ${swapDelta.dr})`;
  }
  if (fall) {
    style['--fall-from-y'] = fall.fromY;
    style['--fall-duration'] = `${fall.duration}ms`;
    style['--fall-delay'] = `${fall.delay}ms`;
  }

  const classes = ['tile'];
  if (selected || animState === 'selected') classes.push('is-selected');
  if (disabled) classes.push('is-disabled');
  if (animState !== 'idle') classes.push(`anim-${animState}`);
  if (justFallen && animState === 'idle') classes.push('anim-fall-in');
  if (fogged) classes.push('is-fogged');
  if (frozen) classes.push('is-frozen');
  if (isGhost) classes.push('is-ghost');
  if (isBomb) classes.push('is-bomb');
  if (matched) classes.push('is-matched');
  if (denied) classes.push('is-denied');
  if (fall) classes.push('has-fall');
  // Bomb arming states (§7.10): tile pulses at ≤2, faster + glow at 1.
  if (isBomb && bombCountdown > 0 && bombCountdown <= 2) classes.push('is-arming');
  if (isBomb && bombCountdown === 1) classes.push('is-arming-deadly');

  return (
    <button
      type="button"
      role="gridcell"
      className={classes.join(' ')}
      style={style as CSSProperties}
      aria-label={ariaParts.join(', ')}
      onPointerDown={handlePointerDown}
    >
      {/* Layers 1–3: face, bevel shadow, top highlight (all CSS) */}
      <span className="tile-face" aria-hidden="true" />

      {/* Layer 4: colorblind shape (bomb face replaces it) */}
      {isBomb ? (
        <span className="tile-bomb" aria-hidden="true">
          <span className="tile-bomb-emoji">💣</span>
          <span
            className={[
              'tile-bomb-chip',
              bombCountdown === 3 ? 'tile-bomb-chip-warn' : '',
              bombCountdown <= 2 ? 'tile-bomb-chip-critical' : '',
              bombCountdown === 1 ? 'tile-bomb-chip-deadly' : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            {bombCountdown}
          </span>
        </span>
      ) : (
        <span className="tile-shape" aria-hidden="true">
          <ShapeSvg shapeName={spec.shapeName} />
        </span>
      )}

      {/* Layer 5: mutation overlays */}
      {fogged ? (
        <span className="tile-fog" aria-hidden="true">
          <span className="tile-fog-eye">👁</span>
        </span>
      ) : null}
      {frozen ? (
        <span className="tile-frost" aria-hidden="true">
          <span className="tile-frost-badge">❄️</span>
        </span>
      ) : null}
      {isGhost ? <span className="tile-ghost-sheen" aria-hidden="true" /> : null}

      {/* Match burst particles (ported from the reference UI) */}
      {animState === 'match-explode' ? (
        <span className="tile-particles" aria-hidden="true">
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
        </span>
      ) : null}
    </button>
  );
};

export const Tile = memo(TileImpl);
