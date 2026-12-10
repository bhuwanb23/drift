/**
 * DRIFT — mutation tooltips (Phase 11 §11.5)
 * ============================================
 * Tap-to-reveal copy for the Header's mutation pills. Client-only display
 * data (the server never needs blurbs) — the shared MutationMeta keeps
 * game mechanics; this keeps coaching copy. Difficulty here is the
 * four-tier tooltip label (Brutal included), independent of the numeric
 * 1–3 game-difficulty on MutationMeta.
 */
import type { MutationId } from '@shared/types';

export interface MutationTooltip {
  id: MutationId;
  emoji: string;
  name: string;
  /** 1 sentence explanation. */
  blurb: string;
  /** 1 sentence strategy tip. */
  tip: string;
  difficulty: 'Easy' | 'Medium' | 'Hard' | 'Brutal';
}

/** Difficulty badge colors (§11.5). */
export const TOOLTIP_DIFFICULTY_COLORS: Record<MutationTooltip['difficulty'], string> = {
  Easy: '#52B788',
  Medium: '#F0C040',
  Hard: '#E8513A',
  Brutal: '#9B72CF',
};

export const MUTATION_TOOLTIPS: Record<MutationId, MutationTooltip> = {
  fog: {
    id: 'fog',
    emoji: '🌫️',
    name: 'Fog of War',
    blurb: '3 tiles are hidden. Tap to peek for 1 second.',
    tip: 'Peek before swapping — the hidden tile might complete a match.',
    difficulty: 'Medium',
  },
  gravity: {
    id: 'gravity',
    emoji: '⬇️',
    name: 'Gravity',
    blurb: 'Tiles fall downward after every match, filling gaps from below.',
    tip: 'Chain vertical matches — gravity creates natural cascades.',
    difficulty: 'Easy',
  },
  contagion: {
    id: 'contagion',
    emoji: '🦠',
    name: 'Contagion',
    blurb: 'Matching converts all adjacent tiles to the matched color.',
    tip: 'Avoid matches near tiles you need — contagion spreads far.',
    difficulty: 'Hard',
  },
  timebomb: {
    id: 'timebomb',
    emoji: '💣',
    name: 'Time Bomb',
    blurb: 'One tile has a countdown. At zero, it explodes and costs 100 points.',
    tip: "Track the countdown. Sometimes it's worth sacrificing a match to defuse.",
    difficulty: 'Brutal',
  },
  mirror: {
    id: 'mirror',
    emoji: '🪞',
    name: 'Mirror',
    blurb: 'The grid flips horizontally every 4 moves.',
    tip: "Plan 4 moves ahead. What's on the right becomes left.",
    difficulty: 'Hard',
  },
  vortex: {
    id: 'vortex',
    emoji: '🌀',
    name: 'Vortex',
    blurb: 'The center tile pulls its neighbors inward each move.',
    tip: 'Build matches near the center — vortex feeds them tiles.',
    difficulty: 'Medium',
  },
  frozen: {
    id: 'frozen',
    emoji: '🔒',
    name: 'Frozen',
    blurb: "Two tiles can't be swapped. Plan around them.",
    tip: "Identify frozen tiles first. They're walls, not moves.",
    difficulty: 'Medium',
  },
  ghost: {
    id: 'ghost',
    emoji: '👻',
    name: 'Ghost',
    blurb: "One tile lies about its color. What you see isn't what you get.",
    tip: "If a match doesn't happen when it should, suspect the ghost.",
    difficulty: 'Brutal',
  },
};
