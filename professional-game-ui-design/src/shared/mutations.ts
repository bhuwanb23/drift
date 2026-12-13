import type { DayConfig, MutationId, MutationMeta } from './types';

export const MUTATIONS: Record<MutationId, MutationMeta> = {
  FROZEN: {
    id: 'FROZEN',
    name: 'Frozen',
    emoji: '❄️',
    description: 'Some tiles are locked in ice. Trying to swap one costs you a move — match them in place to shatter the ice.',
    accent: '#7cc4ff',
  },
  FOG_OF_WAR: {
    id: 'FOG_OF_WAR',
    name: 'Fog of War',
    emoji: '🌫️',
    description: 'Fogged tiles hide their colour. Tap one to peek for one second — then it vanishes again.',
    accent: '#aab6cf',
  },
  GHOST: {
    id: 'GHOST',
    name: 'Ghost',
    emoji: '👻',
    description: 'Shimmering tiles are lying. The colour you see is not the colour they match as.',
    accent: '#c58cff',
  },
  TIME_BOMB: {
    id: 'TIME_BOMB',
    name: 'Time Bomb',
    emoji: '💣',
    description: 'A bomb ticks down with every move. Match it before it hits zero — or the game ends.',
    accent: '#ff6b57',
  },
  GRAVITY_SHIFT: {
    id: 'GRAVITY_SHIFT',
    name: 'Gravity Shift',
    emoji: '🌀',
    description: 'Gravity changes direction every few moves. Plan your cascades.',
    accent: '#4ade80',
  },
  WILDCARD: {
    id: 'WILDCARD',
    name: 'Wildcard',
    emoji: '🃏',
    description: 'A rainbow tile joins any match — if you can catch it.',
    accent: '#fbbf24',
  },
  RUSH: {
    id: 'RUSH',
    name: 'Rush Hour',
    emoji: '⏱️',
    description: 'Fewer moves, bigger multipliers. Every swap counts.',
    accent: '#fb7185',
  },
};

/** Mutations a player can vote to ADD tomorrow (Phase 7 will implement them in the engine). */
export const VOTE_CANDIDATES: MutationId[] = ['GRAVITY_SHIFT', 'WILDCARD', 'RUSH'];

const SCHEDULE: MutationId[][] = [
  [], // Day 1 — clean board, learn the game
  ['FROZEN'], // 2
  ['FOG_OF_WAR'], // 3
  ['GHOST'], // 4
  ['TIME_BOMB'], // 5
  ['FROZEN', 'FOG_OF_WAR'], // 6
  ['FROZEN', 'FOG_OF_WAR', 'GHOST', 'TIME_BOMB'], // 7 — Extinction Day
  ['GHOST', 'TIME_BOMB', 'FOG_OF_WAR', 'FROZEN'], // 8 — 4 mutations
  ['FROZEN', 'TIME_BOMB'], // 9
];

export const MAX_DAY = SCHEDULE.length;
export const MAX_MOVES = 15;

export function isExtinctionDay(day: number): boolean {
  return day > 0 && day % 7 === 0;
}

export function getDayConfig(day: number): DayConfig {
  const mutations = SCHEDULE[(Math.max(1, day) - 1) % SCHEDULE.length];
  return {
    dayNumber: day,
    // Day 1 === seed 12345 (the reference seed used in the exit checklist)
    seed: 12345 + (day - 1) * 7919,
    maxMoves: MAX_MOVES,
    mutations: [...mutations],
    isExtinction: isExtinctionDay(day),
  };
}

export function resolveMutations(ids: MutationId[]): MutationMeta[] {
  return ids.map((id) => MUTATIONS[id]);
}
