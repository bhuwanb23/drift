/**
 * DRIFT — Mutation Registry (Phase 7 §7.2)
 * ==========================================
 * Single lookup: every MutationId → its singleton Mutation object.
 *
 * Rule 1 — exhaustiveness: `Record<MutationId, Mutation>` makes TS fail
 *          this file if a 9th mutation is added without an entry.
 * Rule 2 — singletons, not factories: getMutation is a dictionary read.
 * Rule 3 — import order is irrelevant (explicit id → implementation map).
 *
 * Phase 7 ships Fog, Gravity and TimeBomb. The remaining five are
 * NO-OP stubs: their vote options can already be elected (voteOptions
 * picks from all 8 ids), and a stub simply plays as base DRIFT until its
 * implementation lands — a missing entry would crash the game instead.
 */
import type { Mutation, MutationId } from '@shared/types';
import { fogMutation } from './fog';
import { gravityMutation } from './gravity';
import { timebombMutation } from './timebomb';

/** Identity-only placeholders for mutations implemented after Phase 7. */
const stub = (id: MutationId): Mutation => ({ id });

export const MUTATION_REGISTRY: Record<MutationId, Mutation> = {
  fog: fogMutation,
  gravity: gravityMutation,
  contagion: stub('contagion'),
  timebomb: timebombMutation,
  mirror: stub('mirror'),
  vortex: stub('vortex'),
  frozen: stub('frozen'),
  ghost: stub('ghost'),
};

/** Dictionary read — throws on runtime-only mismatches (unknown Redis values). */
export function getMutation(id: MutationId): Mutation {
  const mutation = MUTATION_REGISTRY[id];
  if (!mutation) throw new Error(`Unknown mutation id: ${id}`);
  return mutation;
}

/** Full id set — vote-option generation picks from this (§7.2). */
export function getAllMutationIds(): MutationId[] {
  return Object.keys(MUTATION_REGISTRY) as MutationId[];
}
