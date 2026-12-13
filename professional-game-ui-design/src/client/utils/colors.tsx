import type { ComponentType } from 'react';
import type { TileColor } from '../../shared/types';

export interface ShapeProps {
  className?: string;
}

export interface TileColorSpec {
  /** saturated face colour */
  base: string;
  /** top-edge highlight + selected ring */
  light: string;
  /** bottom-edge bevel */
  shadow: string;
  /** brand name of the colour */
  name: string;
  /** plain colour word for screen readers */
  colorLabel: string;
  shapeName: string;
  /** square emoji used in share text */
  emoji: string;
  shapeComponent: ComponentType<ShapeProps>;
}

function starPoints(cx: number, cy: number, outer: number, inner: number, spikes = 5): string {
  const pts: string[] = [];
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / spikes;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(' ');
}

const STAR = starPoints(50, 53, 43, 18);

/** White, 75% opacity, drawn from the simplest possible primitives so they stay crisp at 16px. */
function Svg({ className, children }: ShapeProps & { children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true" focusable="false">
      <g fill="#fff" opacity={0.75}>
        {children}
      </g>
    </svg>
  );
}

export const TriangleShape = ({ className }: ShapeProps) => (
  <Svg className={className}>
    <polygon points="50,14 91,86 9,86" />
  </Svg>
);
export const CircleShape = ({ className }: ShapeProps) => (
  <Svg className={className}>
    <circle cx="50" cy="50" r="36" />
  </Svg>
);
export const SquareShape = ({ className }: ShapeProps) => (
  <Svg className={className}>
    <rect x="16" y="16" width="68" height="68" rx="5" />
  </Svg>
);
export const StarShape = ({ className }: ShapeProps) => (
  <Svg className={className}>
    <polygon points={STAR} />
  </Svg>
);
export const DiamondShape = ({ className }: ShapeProps) => (
  <Svg className={className}>
    <polygon points="50,6 61,39 94,50 61,61 50,94 39,61 6,50 39,39" />
  </Svg>
);

export const TILE_COLORS: Record<TileColor, TileColorSpec> = {
  RED: {
    base: '#E8513A',
    light: '#F47F6B',
    shadow: '#A33528',
    name: 'Ember',
    colorLabel: 'Red',
    shapeName: 'triangle',
    emoji: '🟥',
    shapeComponent: TriangleShape,
  },
  BLUE: {
    base: '#4A90D9',
    light: '#79B3EC',
    shadow: '#2E63A0',
    name: 'Tide',
    colorLabel: 'Blue',
    shapeName: 'circle',
    emoji: '🟦',
    shapeComponent: CircleShape,
  },
  GREEN: {
    base: '#52B788',
    light: '#80D1A8',
    shadow: '#307A5A',
    name: 'Moss',
    colorLabel: 'Green',
    shapeName: 'square',
    emoji: '🟩',
    shapeComponent: SquareShape,
  },
  YELLOW: {
    base: '#F0C040',
    light: '#F8D880',
    shadow: '#B08020',
    name: 'Sol',
    colorLabel: 'Yellow',
    shapeName: 'star',
    emoji: '🟨',
    shapeComponent: StarShape,
  },
  PURPLE: {
    base: '#9B72CF',
    light: '#BC9EE5',
    shadow: '#6A4A98',
    name: 'Dusk',
    colorLabel: 'Purple',
    shapeName: 'diamond',
    emoji: '🟪',
    shapeComponent: DiamondShape,
  },
};
