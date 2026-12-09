/**
 * DRIFT — SeededRandom (server twin of client/engine/SeededRandom.ts)
 * ---------------------------------------------------------------------
 * Same Mulberry32 algorithm, same outputs for the same seed — but the
 * server CANNOT import the client file: tools/tsconfig.server.json has
 * rootDir = src/server (TS6059 would reject cross-root sources).
 *
 * Correctness note: server and client never share a call sequence — the
 * server only draws `pickN(mutations, 3)` from a day seed, the client
 * draws the board; duplication therefore has zero determinism risk.
 * If either copy's algorithm changes, change BOTH (see runbook 18).
 */

/** Golden ratio constant added to the state on every step. */
const GOLDEN_RATIO = 0x6d2b79f5; // 1_597_334_579
/** Divisor producing a float in [0, 1). */
const TWO_POW_32 = 4_294_967_296;

export class SeededRandom {
  private state: number;
  private steps = 0;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** How many times next() has been called — determinism debugging aid. */
  get callCount(): number {
    return this.steps;
  }

  /** Float in [0, 1). Advances the state by exactly one step. */
  next(): number {
    this.state = (this.state + GOLDEN_RATIO) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    this.steps += 1;
    return ((t ^ (t >>> 14)) >>> 0) / TWO_POW_32;
  }

  /** Integer in [min, max] — both inclusive. min === max consumes no state. */
  nextInt(min: number, max: number): number {
    if (min > max) {
      throw new Error(`SeededRandom.nextInt: min (${min}) > max (${max})`);
    }
    if (min === max) return min;
    return Math.floor(this.next() * (max - min + 1)) + min;
  }

  /** Fisher-Yates shuffle. Returns a NEW array — input never mutated. */
  shuffle<T>(array: readonly T[]): T[] {
    const out = [...array];
    for (let i = out.length - 1; i >= 1; i--) {
      const j = this.nextInt(0, i);
      const atI = out[i] as T;
      const atJ = out[j] as T;
      out[i] = atJ;
      out[j] = atI;
    }
    return out;
  }

  /** One random element from a non-empty array. */
  pick<T>(array: readonly T[]): T {
    if (array.length === 0) {
      throw new Error('SeededRandom.pick called with an empty array');
    }
    return array[this.nextInt(0, array.length - 1)] as T;
  }

  /** n unique elements without replacement; n ≥ length returns full shuffle. */
  pickN<T>(array: readonly T[], n: number): T[] {
    if (n <= 0) return [];
    return this.shuffle(array).slice(0, n);
  }
}
