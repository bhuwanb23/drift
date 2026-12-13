import { useEffect } from 'react';
import { TIMING, type ScorePopupData } from '../hooks/useGame';

interface Props {
  popup: ScorePopupData;
  onDone: (id: number) => void;
}

/** "+N" that floats up from the cleared tiles, lives 900ms, then removes itself. */
export default function ScorePopup({ popup, onDone }: Props) {
  useEffect(() => {
    const t = setTimeout(() => onDone(popup.id), TIMING.popup);
    return () => clearTimeout(t);
  }, [popup.id, onDone]);

  const isCombo = popup.combo > 0;

  return (
    <div className="score-popup" style={{ left: `${popup.x}%`, top: `${popup.y}%` }} aria-hidden="true">
      {isCombo && (
        <div
          className="mb-0.5 text-[11px] font-extrabold uppercase tracking-[0.2em]"
          style={{ color: '#ffd166', textShadow: '0 2px 8px rgba(0,0,0,0.7)' }}
        >
          Combo ×{popup.combo + 1}
        </div>
      )}
      <div
        style={{
          fontSize: isCombo ? 34 : 28,
          color: isCombo ? '#ffe08a' : '#ffffff',
          textShadow: `0 2px 0 rgba(0,0,0,0.45), 0 0 18px ${isCombo ? 'rgba(255,190,70,0.95)' : 'rgba(140,180,255,0.9)'}`,
          WebkitTextStroke: '1px rgba(0,0,0,0.25)',
        }}
      >
        +{popup.amount.toLocaleString('en-US')}
      </div>
    </div>
  );
}
