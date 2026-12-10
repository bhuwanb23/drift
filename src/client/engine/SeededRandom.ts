/**
 * DRIFT — SeededRandom (Mulberry32 PRNG)
 * ---------------------------------------
 * Phase 3 §3.1. Deterministic, zero side effects: no Math.random(),
 * no Date.now(), no console, no DOM. Same seed → same sequence on
 * every device, forever. This is what makes DRIFT a daily puzzle.
 *
 * State is a single uint32. `callCount` is exposed for determinism
 * debugging: two code paths fed the same seed will show exactly where
 * their call sequences diverge.
 */

/** Golden ratio constant added to the state on every step. */
const GOLDEN_RATIO = 0x6d2b79f5; // 1_597_334_579
/** Divisor producing a float in [0, 1). */
const TWO_POW_32 = 4_294_967_296;

export class SeededRandom {
  private state: number;
  private steps = 0;

  constructor(seed: number) {
    // Coerce any seed (negative, float, huge) into uint32.
    this.state = seed >>> 0;
  }

  /** How many times next() has been called — determinism debugging aid. */
  get callCount(): number {
    return this.steps;
  }

  /**
   * Exact copy of the current state (Phase 6). The animation pipeline
   * snapshots the engine's rng BEFORE makeMove so it can reconstruct the
   * move's intermediate boards with the identical draw sequence — without
   * this, replayed fillGaps() calls would diverge from the engine's own
   * fills. Pure addition; does not alter the algorithm or call sequence.
   */
  clone(): SeededRandom {
    const copy = new SeededRandom(0);
    copy.state = this.state;
    copy.steps = this.steps;
    return copy;
  }

  /** Float in [0, 1). Advances the state by exactly one step. */
  next(): number {
    this.state = (this.state + GOLDEN_RATIO) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    this.steps += 1;
    return ((t ^ (t >>> 14)) >>> 0) / TWO_POW_32;
  }

  /**
   * Integer in [min, max] — both inclusive.
   * Edge case: min === max returns min WITHOUT consuming state.
   */
  nextInt(min: number, max: number): number {
    if (min > max) {
      throw new Error(`SeededRandom.nextInt: min (${min}) > max (${max})`);
    }
    if (min === max) return min;
    return Math.floor(this.next() * (max - min + 1)) + min;
  }

  /**
   * Fisher-Yates shuffle. Returns a NEW array — the input is never
   * mutated. Consumes exactly `length - 1` random values (0 for
   * arrays of size ≤ 1, since nextInt(0,0) is free).
   */
  shuffle<T>(array: readonly T[]): T[] {
    const out = [...array];
    for (let i = out.length - 1; i >= 1; i--) {
      const j = this.nextInt(0, i);
      // In-bounds by loop construction; assertions keep
      // noUncheckedIndexedAccess satisfied without non-null `!`.
      const atI = out[i] as T;
      const atJ = out[j] as T;
      out[i] = atJ;
      out[j] = atI;
    }
    return out;
  }

  /** One random element. Caller must pass a non-empty array. */
  pick<T>(array: readonly T[]): T {
    if (array.length === 0) {
      throw new Error('SeededRandom.pick called with an empty array');
    }
    const index = this.nextInt(0, array.length - 1);
    // index ∈ [0, length) by construction.
    return array[index] as T;
  }

  /**
   * n unique elements — sampling without replacement (shuffle + slice).
   * If n >= array.length, returns a shuffled copy of the entire array.
   */
  pickN<T>(array: readonly T[], n: number): T[] {
    if (n <= 0) return [];
    return this.shuffle(array).slice(0, n);
  }
}
