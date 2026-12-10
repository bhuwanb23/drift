/**
 * DRIFT — tile palette (Phase 6 §6.2)
 * -------------------------------------
 * One source of truth for tile colors + accessibility shapes. The three-
 * layer model (base face, light highlight, dark shadow) feeds both the
 * Tile component and any animation system. Hex values chosen to pass
 * Coblis simulation for Deuteranopia, Protanopia and Tritanopia — the
 * shape indicator (layer 4) carries color-blind safety on top of hue.
 *
 * Shapes are inline SVG (never emoji/Unicode): font-independent,
 * pixel-perfect, exact opacity.
 */
/* eslint-disable react-refresh/only-export-components -- palette constants
   + shape renderer are test/import API shared by Tile and ui-verify. */
import type { ReactElement } from 'react';
import { TileColor } from '@shared/types';

export type ShapeName = 'triangle' | 'circle' | 'square' | 'star' | 'diamond';

export interface TileColorSpec {
  /** Face color — saturated, vivid. */
  base: string;
  /** Top-edge highlight + selected ring (lighter variant). */
  light: string;
  /** Bottom-edge bevel shadow (darker variant, same hue). */
  shadow: string;
  shapeName: ShapeName;
}

/** Color name used in aria-labels ("Red tile at row 1 column 2"). */
export const TILE_COLOR_NAMES: Record<TileColor, string> = {
  [TileColor.RED]: 'Red',
  [TileColor.BLUE]: 'Blue',
  [TileColor.GREEN]: 'Green',
  [TileColor.YELLOW]: 'Yellow',
  [TileColor.PURPLE]: 'Purple',
};

export const TILE_COLORS: Record<TileColor, TileColorSpec> = {
  [TileColor.RED]: {
    base: '#E8513A',
    light: '#F47F6B',
    shadow: '#A33528',
    shapeName: 'triangle',
  },
  [TileColor.BLUE]: {
    base: '#4A90D9',
    light: '#79B3EC',
    shadow: '#2E63A0',
    shapeName: 'circle',
  },
  [TileColor.GREEN]: {
    base: '#52B788',
    light: '#80D1A8',
    shadow: '#307A5A',
    shapeName: 'square',
  },
  [TileColor.YELLOW]: {
    base: '#F0C040',
    light: '#F8D880',
    shadow: '#B08020',
    shapeName: 'star',
  },
  [TileColor.PURPLE]: {
    base: '#9B72CF',
    light: '#BC9EE5',
    shadow: '#6A4A98',
    shapeName: 'diamond',
  },
};

/**
 * Accessibility shape, centered, white @ 75% opacity (≥3:1 against every
 * base). Drawn as the simplest primitive per shape — polygon/circle/
 * rect — recognizable down to ~16px. Sized by the Tile (40–50% of tile,
 * min 16px), so the SVG itself is a fixed 24×24 viewBox scaled by CSS.
 */
export const ShapeSvg = ({ shapeName }: { shapeName: ShapeName }): ReactElement => {
  const common = { fill: 'white', fillOpacity: 0.75 };
  let shape: ReactElement;
  switch (shapeName) {
    case 'triangle':
      shape = <polygon points="12,4 21,20 3,20" {...common} />;
      break;
    case 'circle':
      shape = <circle cx="12" cy="12" r="8" {...common} />;
      break;
    case 'square':
      shape = <rect x="5" y="5" width="14" height="14" rx="2" {...common} />;
      break;
    case 'star':
      shape = (
        <polygon
          points="12,3 14.6,9.2 21.2,9.7 16.2,14 17.7,20.5 12,17 6.3,20.5 7.8,14 2.8,9.7 9.4,9.2"
          {...common}
        />
      );
      break;
    case 'diamond':
      shape = <polygon points="12,3 21,12 12,21 3,12" {...common} />;
      break;
  }
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      style={{ width: '100%', height: '100%', display: 'block' }}
    >
      {shape}
    </svg>
  );
};
