/**
 * DRIFT — MutationOverlay (Phase 7 §7.11)
 * ==========================================
 * A single absolutely-positioned layer over the grid — same coordinate
 * system as the grid (percentage math via --grid-gap, so no ResizeObserver
 * needed), pointer-events: NONE so tiles stay tappable (the classic
 * Phase 7 pitfall).
 *
 * Renders what tiles cannot:
 *  - <FogOverlay />  — cloud covers at fogged positions (Tile keeps the
 *    👁 marker + aria; the cloud lives HERE so peek opacity transitions
 *    run on one element per tile and never intercept taps — §7.6/§7.11
 *    reconciliation, runbook 21 D-deviation).
 *  - <BombOverlay /> — the 350ms blast sequence at detonation positions
 *    (driven by the engine's detonate step, not the stateless overlay def).
 *
 * Position math for cell (row, col) inside the square grid:
 *   left  = col × (100% / size) + gap/2
 *   width = 100% / size − gap
 */
import type { CSSProperties } from 'react';
import type { OverlayDefinition, Position } from '@shared/types';

export interface MutationOverlayProps {
  overlays: OverlayDefinition[];
  /** Positions mid-blast (null when no detonation is playing). */
  detonating: Position[] | null;
  gridSize: number;
}

const cellBox = (pos: Position, size: number): CSSProperties => ({
  left: `calc(${pos.col} * (100% / ${size}) + var(--grid-gap) / 2)`,
  top: `calc(${pos.row} * (100% / ${size}) + var(--grid-gap) / 2)`,
  width: `calc(100% / ${size} - var(--grid-gap))`,
  height: `calc(100% / ${size} - var(--grid-gap))`,
});

/** Cloud cover per fogged tile; fades during the peek window (§7.6). */
const FogOverlay = ({
  tiles,
  peeking,
  size,
}: {
  tiles: Position[];
  peeking: Set<string>;
  size: number;
}) => (
  <>
    {tiles.map((pos) => {
      const key = `${pos.row},${pos.col}`;
      return (
        <div
          key={`fog-${key}`}
          className={`fog-cloud${peeking.has(key) ? ' is-peeking' : ''}`}
          style={cellBox(pos, size)}
        >
          <span className="fog-cloud-icon">☁️</span>
        </div>
      );
    })}
  </>
);

/** 350ms blast: white→red→orange flash, expand to 1.3, collapse to 0. */
const BombOverlay = ({ positions, size }: { positions: Position[]; size: number }) => (
  <>
    {positions.map((pos, i) => (
      <div
        key={`blast-${pos.row}-${pos.col}-${i}`}
        className="bomb-explosion"
        style={cellBox(pos, size)}
      />
    ))}
  </>
);

export const MutationOverlay = ({ overlays, detonating, gridSize }: MutationOverlayProps) => {
  const fogDef = overlays.find((o) => o.mutationId === 'fog');
  const fogTiles = fogDef?.tiles ?? [];
  const peeking = new Set((fogDef?.data.peekingPositions as string[] | undefined) ?? []);

  if (fogTiles.length === 0 && !detonating) return null;

  return (
    <div className="mutation-overlay" aria-hidden="true">
      {fogTiles.length > 0 ? (
        <FogOverlay tiles={fogTiles} peeking={peeking} size={gridSize} />
      ) : null}
      {detonating ? <BombOverlay positions={detonating} size={gridSize} /> : null}
    </div>
  );
};
