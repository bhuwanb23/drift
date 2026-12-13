// Tiny synthesized sound-effects (WebAudio). No assets, no network, quiet by design.

const STORAGE_KEY = 'drift.sfx';

let ctx: AudioContext | null = null;
let enabled = true;

try {
  enabled = localStorage.getItem(STORAGE_KEY) !== 'off';
} catch {
  /* storage unavailable */
}

function getCtx(): AudioContext | null {
  if (!enabled || typeof window === 'undefined') return null;
  if (!ctx) {
    const AC =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

interface ToneOpts {
  type?: OscillatorType;
  gain?: number;
  delay?: number;
  slideTo?: number;
}

function tone(freq: number, duration: number, { type = 'sine', gain = 0.05, delay = 0, slideTo }: ToneOpts = {}) {
  const c = getCtx();
  if (!c) return;
  const t0 = c.currentTime + delay;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + duration);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(g).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
}

const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5];

function vibrate(ms: number | number[]) {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* ignore */
  }
}

export const sfx = {
  isEnabled: () => enabled,
  setEnabled(v: boolean) {
    enabled = v;
    try {
      localStorage.setItem(STORAGE_KEY, v ? 'on' : 'off');
    } catch {
      /* ignore */
    }
    if (v) tone(660, 0.12, { gain: 0.04 });
  },
  select() {
    tone(620, 0.07, { type: 'triangle', gain: 0.04 });
  },
  swap() {
    tone(300, 0.12, { type: 'sine', gain: 0.045, slideTo: 460 });
  },
  invalid() {
    tone(220, 0.16, { type: 'sawtooth', gain: 0.025, slideTo: 140 });
    vibrate(12);
  },
  denied() {
    tone(180, 0.2, { type: 'square', gain: 0.025, slideTo: 110 });
    vibrate([20, 30, 20]);
  },
  match(depth: number) {
    const i = Math.min(depth * 2, PENTATONIC.length - 3);
    tone(PENTATONIC[i], 0.2, { type: 'triangle', gain: 0.055 });
    tone(PENTATONIC[i + 1], 0.22, { type: 'triangle', gain: 0.05, delay: 0.07 });
    tone(PENTATONIC[i + 2], 0.28, { type: 'sine', gain: 0.045, delay: 0.14 });
    vibrate(depth > 0 ? [14, 20, 14] : 14);
  },
  gameOver() {
    [523.25, 440, 349.23, 261.63].forEach((f, i) => tone(f, 0.28, { type: 'triangle', gain: 0.05, delay: i * 0.13 }));
  },
  tally() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.18, { type: 'sine', gain: 0.04, delay: i * 0.1 }));
  },
};
