/**
 * DRIFT — OverlaySheet
 * ----------------------
 * The modal sheet used by both header overlays (leaderboard / DNA).
 * Extracted from App; self-contained: overlay components fetch their
 * own data (Leaderboard on mount, DNAStrand self-fetching).
 */
import { DNAStrand } from './DNAStrand';
import { Leaderboard } from './Leaderboard';

export type Overlay = 'none' | 'leaderboard' | 'dna';

export interface OverlaySheetProps {
  overlay: Overlay;
  dayNumber: number;
  username: string;
  hasPlayed: boolean;
  onClose: () => void;
}

export const OverlaySheet = ({
  overlay,
  dayNumber,
  username,
  hasPlayed,
  onClose,
}: OverlaySheetProps) => {
  if (overlay === 'none') return null;
  return (
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true">
        {overlay === 'leaderboard' ? (
          <>
            <button
              type="button"
              className="sheet-handle"
              aria-label="Close leaderboard"
              onClick={onClose}
            >
              ▾
            </button>
            <Leaderboard
              dayNumber={dayNumber}
              username={username}
              hasPlayed={hasPlayed}
              variant="full"
            />
            <button type="button" className="ghost-btn" style={{ marginTop: 10 }} onClick={onClose}>
              Close
            </button>
          </>
        ) : (
          <>
            <h2 style={{ margin: '0 0 6px', fontSize: 18 }}>🧬 DNA Strand</h2>
            <p className="dim" style={{ margin: '0 0 8px', fontSize: 13 }}>
              Day 1 → today — how the rules evolved.
            </p>
            <DNAStrand />
            <button type="button" className="ghost-btn" onClick={onClose}>
              Close
            </button>
          </>
        )}
      </div>
    </>
  );
};
