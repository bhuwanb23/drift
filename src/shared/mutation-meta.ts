/**
 * DRIFT — Mutation metadata (static display data)
 * ------------------------------------------------
 * Never changes at runtime; imported by client (vote cards, DNA strand,
 * mutation intro) and server (vote tallying, logging).
 * Imports ONLY from ./types — no framework dependencies.
 */
import type { MutationDifficulty, MutationId } from './types';

/** Static display metadata describing a mutation to players. */
export interface MutationMeta {
  id: MutationId;
  /** Single emoji for DNA strand, vote cards, mutation intro. */
  emoji: string;
  /** 1–2 words, e.g. "Fog of War". */
  name: string;
  /** One plain-language sentence, ≤ 60 chars (fits a vote card). */
  description: string;
  /** 1=easy/green, 2=medium/yellow, 3=hard/red — shown as icons. */
  difficulty: MutationDifficulty;
  /** Atmospheric one-liner for the mutation intro splash — DRIFT's voice. */
  flavourText: string;
}

/** All 8 MVP mutations keyed by id. Exhaustive: adding a MutationId forces an entry here. */
export const MUTATION_META: Record<MutationId, MutationMeta> = {
  fog: {
    id: 'fog',
    emoji: '🌫️',
    name: 'Fog of War',
    description: 'Three tiles are hidden. Tap to reveal for 1 second.',
    difficulty: 2,
    flavourText: 'You remember a grid. The grid remembers nothing.',
  },
  gravity: {
    id: 'gravity',
    emoji: '⬇️',
    name: 'Gravity',
    description: 'Tiles fall after every match. No more floating gaps.',
    difficulty: 2,
    flavourText: 'The grid remembers which way is down.',
  },
  contagion: {
    id: 'contagion',
    emoji: '🦠',
    name: 'Contagion',
    description: 'Matching converts all adjacent tiles to that color.',
    difficulty: 3,
    flavourText: 'One match is never just one match.',
  },
  timebomb: {
    id: 'timebomb',
    emoji: '💣',
    name: 'Time Bomb',
    description: "One tile detonates in 5 moves. Don't ignore it.",
    difficulty: 3,
    flavourText: 'Five moves. Then the board forgets your name.',
  },
  mirror: {
    id: 'mirror',
    emoji: '🪞',
    name: 'Mirror',
    description: 'The grid flips left–right every 4 moves.',
    difficulty: 2,
    flavourText: 'Left is right. Right has been lying to you.',
  },
  vortex: {
    id: 'vortex',
    emoji: '🌀',
    name: 'Vortex',
    description: 'The center tile pulls all neighbors inward each move.',
    difficulty: 3,
    flavourText: 'All roads lead to the center. The center leads nowhere.',
  },
  frozen: {
    id: 'frozen',
    emoji: '🔒',
    name: 'Frozen',
    description: 'Two tiles are locked in place. Plan around them.',
    difficulty: 1,
    flavourText: 'Some things refuse to move. Plan accordingly.',
  },
  ghost: {
    id: 'ghost',
    emoji: '👻',
    name: 'Ghost Tile',
    description: 'One tile lies about its color. Trust nothing.',
    difficulty: 3,
    flavourText: 'It looks like a friend. It lies like a stranger.',
  },
};

/**
 * Every mutation id — derived from MUTATION_META's keys so it can never
 * drift from the MutationId union. Used by the server for vote-option
 * pools (Day 1 = all 8 candidates) and candidate filtering.
 */
export const ALL_MUTATION_IDS: MutationId[] = Object.keys(MUTATION_META) as MutationId[];
