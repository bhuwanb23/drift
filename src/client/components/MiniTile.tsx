/**
 * DRIFT — MiniTile
 * ------------------
 * Static, lightweight tile used in logos, previews and decoration
 * (ported from the reference UI). Not interactive: the real Tile owns
 * gameplay. Shares the same palette + shape source of truth.
 */
import type { CSSProperties } from 'react';
import type { TileColor } from '@shared/types';
import { ShapeSvg, TILE_COLORS } from '../utils/colors';

export interface MiniTileProps {
  color: TileColor;
  size?: number;
  className?: string;
  style?: CSSProperties;
}

export const MiniTile = ({ color, size = 24, className, style }: MiniTileProps) => {
  const spec = TILE_COLORS[color];
  const bevel = Math.max(2, Math.round(size * 0.09));
  return (
    <span
      className={className}
      style={{
        position: 'relative',
        display: 'inline-grid',
        placeItems: 'center',
        flex: 'none',
        width: size,
        height: size,
        borderRadius: '12%',
        background: `radial-gradient(130% 120% at 30% 10%, color-mix(in srgb, ${spec.light} 50%, ${spec.base}) 0%, ${spec.base} 55%)`,
        boxShadow: `inset 0 -${bevel}px 0 ${spec.shadow}, inset 0 1.5px 0 rgba(255,255,255,0.28), 0 ${Math.round(size * 0.1)}px ${Math.round(size * 0.22)}px -${Math.round(size * 0.08)}px rgba(0,0,0,0.55)`,
        ...style,
      }}
      aria-hidden="true"
    >
      <span
        style={{
          display: 'block',
          width: size * 0.52,
          height: size * 0.52,
          marginTop: -bevel / 2,
        }}
      >
        <ShapeSvg shapeName={spec.shapeName} />
      </span>
    </span>
  );
};
