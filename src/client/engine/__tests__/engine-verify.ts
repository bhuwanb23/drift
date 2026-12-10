/**
 * DRIFT — Engine verification suite (Phase 3 §3.11)
 * --------------------------------------------------
 * Standalone console runner. NOT part of the game build — nothing in the
 * app imports it, vite never bundles it. Run:
 *
 *   npx esbuild src/client/engine/__tests__/engine-verify.ts --bundle \
 *     --platform=node --format=cjs --tsconfig=tools/tsconfig.base.json \
 *     --outfile=/tmp/engine-verify.cjs && node /tmp/engine-verify.cjs
 *
 * Covers every item on the Phase 3 exit checklist. Exits non-zero (throw)
 * after printing the summary if any check fails.
 */
import { COMBO_MULTIPLIER, MAX_MOVES, MOVES_BONUS, POINTS_MATCH_3 } from '@shared/constants';
import type {
  Board,
  DayConfig,
  MatchResult,
  Mutation,
  Position,
  TileColor,
  TileState,
} from '@shared/types';
import { generate } from '../BoardGenerator';
import {
  calculateScore,
  clearMatches,
  findMatches,
  fillGaps,
  GameState,
  hasValidMoves,
  processCascades,
  swap,
  tileAt,
} from '../GameEngine';
import { SeededRandom } from '../SeededRandom';
import { MutationRunner } from '../MutationRunner';

// ── Tiny check harness ────────────────────────────────────────────────

let passed = 0;
let failed = 0;

function section(title: string): void {
  console.log(`\n── ${title} ${'─'.repeat(Math.max(0, 56 - title.length))}`);
}

function check(name: string, condition: boolean, detail = ''): void {
  if (condition) {
    passed += 1;
    console.log(`  ✓ ${name}`);
  } else {
    failed += 1;
    console.error(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

// ── Board construction helpers (manual fixtures) ──────────────────────

function manualTile(color: TileColor, row: number, col: number): TileState {
  return {
    color,
    row,
    col,
    id: `tile-${row}-${col}-manual`,
    fogged: false,
    frozen: false,
    isBomb: false,
    bombCountdown: 0,
    isGhost: false,
    ghostTrueColor: null,
    matched: false,
    selected: false,
    justFallen: false,
  };
}

/** Build a board from color values; null = empty cell. */
function manualBoard(rows: (TileColor | null)[][]): Board {
  return {
    tiles: rows.map((row, r) => row.map((v, c) => (v === null ? null : manualTile(v, r, c)))),
    size: rows.length,
  };
}

const R = 0 as TileColor; // RED
const B = 1 as TileColor; // BLUE
const G = 2 as TileColor; // GREEN
const Y = 3 as TileColor; // YELLOW
const P = 4 as TileColor; // PURPLE

// ── Deterministic move-finding (same scan order every run) ────────────

function firstValidPair(board: Board): { pos1: Position; pos2: Position } | null {
  const size = board.size;
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (col + 1 < size) {
        const pos1 = { row, col };
        const pos2 = { row, col: col + 1 };
        if (swap(board, pos1, pos2).valid) return { pos1, pos2 };
      }
      if (row + 1 < size) {
        const pos1 = { row, col };
        const pos2 = { row: row + 1, col };
        if (swap(board, pos1, pos2).valid) return { pos1, pos2 };
      }
    }
  }
  return null;
}

function firstNoMatchPair(board: Board): { pos1: Position; pos2: Position } | null {
  const size = board.size;
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (col + 1 < size) {
        const pos1 = { row, col };
        const pos2 = { row, col: col + 1 };
        const res = swap(board, pos1, pos2);
        if (!res.valid && res.reason === 'no_match') return { pos1, pos2 };
      }
      if (row + 1 < size) {
        const pos1 = { row, col };
        const pos2 = { row: row + 1, col };
        const res = swap(board, pos1, pos2);
        if (!res.valid && res.reason === 'no_match') return { pos1, pos2 };
      }
    }
  }
  return null;
}

function countNulls(board: Board): number {
  let n = 0;
  for (const row of board.tiles) for (const cell of row) if (cell === null) n += 1;
  return n;
}

// ═════════════════════════════════════════════════════════════════════
console.log('DRIFT engine verification — Phase 3 exit checklist');

// ── 1. SeededRandom ───────────────────────────────────────────────────

section('1. SeededRandom (Mulberry32)');

{
  const a = new SeededRandom(12345);
  const b = new SeededRandom(12345);
  const seqA = [a.next(), a.next(), a.next(), a.next(), a.next()];
  const seqB = [b.next(), b.next(), b.next(), b.next(), b.next()];
  check('same seed → identical float sequence', JSON.stringify(seqA) === JSON.stringify(seqB));

  const c = new SeededRandom(99999);
  const seqC = [c.next(), c.next(), c.next(), c.next(), c.next()];
  check('different seeds → different sequences', JSON.stringify(seqA) !== JSON.stringify(seqC));

  const inRange = new SeededRandom(12345);
  let allInRange = true;
  for (let i = 0; i < 500; i++) {
    const v = inRange.next();
    if (!(v >= 0 && v < 1)) allInRange = false;
  }
  check('next() stays in [0, 1) over 500 draws', allInRange);

  const intRng = new SeededRandom(777);
  let intsOk = true;
  for (let i = 0; i < 500; i++) {
    const v = intRng.nextInt(0, 4);
    if (!Number.isInteger(v) || v < 0 || v > 4) intsOk = false;
  }
  check('nextInt(0, 4) returns integers in [0, 4] inclusive', intsOk);

  const degenerate = new SeededRandom(42);
  const before = degenerate.callCount;
  const same = degenerate.nextInt(7, 7);
  check('nextInt(7, 7) === 7 without consuming state', same === 7 && degenerate.callCount === before);

  const counter = new SeededRandom(1);
  counter.next();
  counter.nextInt(0, 4);
  check('callCount tracks next() calls exactly', counter.callCount === 2);

  const input = [1, 2, 3, 4, 5];
  const snapshot = JSON.stringify(input);
  const shuffled = new SeededRandom(12345).shuffle(input);
  check('shuffle does not mutate input', JSON.stringify(input) === snapshot);
  check(
    'shuffle preserves all elements',
    shuffled.length === 5 && [...shuffled].sort((x, y) => x - y).join(',') === '1,2,3,4,5'
  );
  const shufA = new SeededRandom(99).shuffle(input);
  const shufB = new SeededRandom(99).shuffle(input);
  check('shuffle is deterministic per seed', JSON.stringify(shufA) === JSON.stringify(shufB));

  const pool = ['a', 'b', 'c', 'd', 'e'];
  const pick = new SeededRandom(5).pick(pool);
  check('pick returns an element of the input', pool.includes(pick));

  const picked = new SeededRandom(5).pickN(pool, 3);
  check('pickN returns n unique elements', picked.length === 3 && new Set(picked).size === 3);
  const all = new SeededRandom(5).pickN(pool, 99);
  check('pickN(n ≥ length) returns full shuffled copy', all.length === 5 && new Set(all).size === 5);
}

// ── 2. BoardGenerator ─────────────────────────────────────────────────

section('2. BoardGenerator');

{
  const first = generate(12345, 5, 5);
  let identical = true;
  for (let i = 0; i < 9; i++) {
    if (JSON.stringify(generate(12345, 5, 5)) !== JSON.stringify(first)) identical = false;
  }
  check('generate(12345, 5, 5) identical across 10 calls', identical);

  const other = generate(99999, 5, 5);
  check('different seeds → different boards', JSON.stringify(first) !== JSON.stringify(other));

  const t0 = tileAt(first, 0, 0);
  check(
    'tiles carry all flags at rest',
    t0 !== null &&
      !t0.fogged &&
      !t0.frozen &&
      !t0.isBomb &&
      t0.bombCountdown === 0 &&
      !t0.isGhost &&
      t0.ghostTrueColor === null &&
      !t0.matched &&
      !t0.selected &&
      !t0.justFallen
  );

  let matchFree = 0;
  let hasMove = 0;
  for (let seed = 1; seed <= 1000; seed++) {
    const board = generate(seed, 5, 5);
    if (findMatches(board).length === 0) matchFree += 1;
    if (hasValidMoves(board)) hasMove += 1;
  }
  check('seeds 1–1000: zero pre-existing matches (1000/1000)', matchFree === 1000, `${matchFree}/1000`);
  check('seeds 1–1000: always ≥ 1 valid move (1000/1000)', hasMove === 1000, `${hasMove}/1000`);
}

// ── 3. findMatches ────────────────────────────────────────────────────

section('3. findMatches (match detection)');

{
  // Single horizontal 3 in row 0.
  const rowBoard = manualBoard([
    [R, R, R, B, G],
    [B, G, Y, P, B],
    [G, Y, P, B, G],
    [Y, P, B, G, Y],
    [P, B, G, Y, P],
  ]);
  const rowMatches = findMatches(rowBoard);
  check('row of 3 → exactly 1 match', rowMatches.length === 1);
  const m = rowMatches[0];
  check(
    'match fields correct (positions/color/length/flags)',
    m !== undefined &&
      m.length === 3 &&
      m.color === R &&
      !m.isVertical &&
      !m.isCombo &&
      m.positions.length === 3 &&
      m.positions[0]?.row === 0 &&
      m.positions[0]?.col === 0 &&
      m.positions[2]?.col === 2
  );

  // L-shape: horizontal row 0 cols 0–2 + vertical col 0 rows 0–2.
  // (row 2 col 3 must avoid a B,B,B vertical in col 3.)
  const lBoard = manualBoard([
    [R, R, R, B, G],
    [R, B, G, B, G],
    [R, B, G, P, Y],
    [B, G, R, Y, P],
    [G, Y, P, R, B],
  ]);
  const lMatches = findMatches(lBoard);
  check('L-shape → exactly 2 matches', lMatches.length === 2, `got ${lMatches.length}`);
  const horiz = lMatches.find((x) => !x.isVertical);
  const vert = lMatches.find((x) => x.isVertical);
  check(
    'L-shape → 1 horizontal + 1 vertical, both length 3',
    horiz !== undefined && vert !== undefined && horiz.length === 3 && vert.length === 3
  );

  // Cross: horizontal row 0 cols 1–3 + vertical col 1 rows 0–2 (share (0,1)).
  const crossBoard = manualBoard([
    [B, P, P, P, G],
    [Y, P, B, Y, R],
    [R, P, G, R, B],
    [G, B, Y, B, P],
    [Y, R, B, G, R],
  ]);
  const crossMatches = findMatches(crossBoard);
  check('cross shape → exactly 2 matches', crossMatches.length === 2, `got ${crossMatches.length}`);

  // Null breaks a run: R R _ R R is NOT a match.
  const brokenBoard = manualBoard([
    [R, R, null, R, R],
    [B, G, Y, P, B],
    [G, Y, P, B, G],
    [Y, P, B, G, Y],
    [P, B, G, Y, P],
  ]);
  check('null tile breaks the run (R R _ R R → 0 matches)', findMatches(brokenBoard).length === 0);

  check('generated board → 0 matches', findMatches(generate(12345, 5, 5)).length === 0);
}

// ── 4. swap ───────────────────────────────────────────────────────────

section('4. swap (validation + execution)');

{
  const board = generate(12345, 5, 5);

  const oob = swap(board, { row: 0, col: 0 }, { row: 0, col: 5 });
  check('out-of-bounds swap rejected', !oob.valid && oob.reason === 'out_of_bounds');

  const diag = swap(board, { row: 0, col: 0 }, { row: 1, col: 1 });
  check('diagonal (non-adjacent) swap rejected', !diag.valid && diag.reason === 'not_adjacent');

  const emptyBoard = manualBoard([
    [R, null, B, G, Y],
    [B, G, Y, P, B],
    [G, Y, P, B, G],
    [Y, P, B, G, Y],
    [P, B, G, Y, P],
  ]);
  const empty = swap(emptyBoard, { row: 0, col: 0 }, { row: 0, col: 1 });
  check('empty-cell swap rejected', !empty.valid && empty.reason === 'empty_tile');

  const frozenBoard = manualBoard([
    [R, R, B, G, Y],
    [B, G, Y, P, B],
    [G, Y, P, B, G],
    [Y, P, B, G, Y],
    [P, B, G, Y, P],
  ]);
  const frozenTiles = frozenBoard.tiles.map((row) => row.map((t) => (t ? { ...t } : null)));
  const frozenCell = frozenTiles[0]?.[0];
  if (frozenCell) frozenCell.frozen = true;
  const frozenRes = swap({ tiles: frozenTiles, size: 5 }, { row: 0, col: 0 }, { row: 0, col: 1 });
  check('frozen tile blocks swap', !frozenRes.valid && frozenRes.reason === 'frozen');

  // Find a no_match pair (deterministic search over seeds).
  let noMatchPair: { pos1: Position; pos2: Position } | null = null;
  let noMatchBoard: Board | null = null;
  for (let seed = 1; seed <= 200 && !noMatchPair; seed++) {
    const candidate = generate(seed, 5, 5);
    noMatchPair = firstNoMatchPair(candidate);
    if (noMatchPair) noMatchBoard = candidate;
  }
  check('a no-match adjacent pair exists (search ≤ 200 seeds)', noMatchPair !== null);
  if (noMatchPair && noMatchBoard) {
    const res = swap(noMatchBoard, noMatchPair.pos1, noMatchPair.pos2);
    check('no-match swap rejected with reason', !res.valid && res.reason === 'no_match');
    check('no-match swap returns original board reference', res.board === noMatchBoard);
  }

  const validPair = firstValidPair(board);
  check('a match-producing adjacent pair exists', validPair !== null);
  if (validPair) {
    const snapshot = JSON.stringify(board);
    const res = swap(board, validPair.pos1, validPair.pos2);
    check('valid swap accepted with matches', res.valid && res.matches.length > 0);
    check('swap never mutates its input (immutability)', JSON.stringify(board) === snapshot);
  }
}

// ── 5. clearMatches ───────────────────────────────────────────────────

section('5. clearMatches');

{
  const crossBoard = manualBoard([
    [B, P, P, P, G],
    [Y, P, B, Y, R],
    [R, P, G, R, B],
    [G, B, Y, B, P],
    [Y, R, B, G, R],
  ]);
  const matches = findMatches(crossBoard);
  const snapshot = JSON.stringify(crossBoard);
  const cleared = clearMatches(crossBoard, matches);

  // 3 horizontal + 3 vertical − 1 shared tile (0,1) = 5 unique positions.
  check('clears exactly the deduped union (5 nulls on cross)', countNulls(cleared) === 5, `${countNulls(cleared)}`);
  check('shared intersection cleared once', tileAt(cleared, 0, 1) === null);
  check('unmatched tiles survive', tileAt(cleared, 4, 4) !== null && tileAt(cleared, 0, 0) !== null);
  check('input board untouched', JSON.stringify(crossBoard) === snapshot);
  check('empty match list → same board reference', clearMatches(crossBoard, []) === crossBoard);
}

// ── 6. fillGaps ───────────────────────────────────────────────────────

section('6. fillGaps');

{
  const start = manualBoard([
    [B, P, P, P, G],
    [Y, P, B, Y, R],
    [R, P, G, R, B],
    [G, B, Y, B, P],
    [Y, R, B, G, R],
  ]);
  const cleared = clearMatches(start, findMatches(start));
  check('fixture has 5 empty cells', countNulls(cleared) === 5);

  const filled = fillGaps(cleared, new SeededRandom(777));
  check('all gaps filled (0 nulls)', countNulls(filled) === 0);

  let fieldsOk = true;
  let colorsOk = true;
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      const t = tileAt(filled, r, c);
      if (!t || t.row !== r || t.col !== c) fieldsOk = false;
      if (t && (t.color < 0 || t.color > 4)) colorsOk = false;
    }
  }
  check('row/col fields updated after fall', fieldsOk);
  check('new colors within [0, 4]', colorsOk);

  // Column 1 lost rows 0–2; survivors at (3,1),(4,1) must keep ids, bottom-packed.
  const survivorA = tileAt(cleared, 3, 1);
  const survivorB = tileAt(cleared, 4, 1);
  const afterA = tileAt(filled, 3, 1);
  const afterB = tileAt(filled, 4, 1);
  check(
    'survivors keep identity and pack to the bottom in order',
    survivorA !== null &&
      survivorB !== null &&
      afterA?.id === survivorA.id &&
      afterB?.id === survivorB.id
  );

  const refilled = fillGaps(cleared, new SeededRandom(777));
  check('fill is deterministic per rng state', JSON.stringify(filled) === JSON.stringify(refilled));
}

// ── 7. processCascades ────────────────────────────────────────────────

section('7. processCascades');

{
  const noMatch = generate(12345, 5, 5);
  const res0 = processCascades(noMatch, new SeededRandom(5));
  check(
    'no matches → depth 0, empty rounds, board unchanged',
    res0.cascadeDepth === 0 &&
      res0.allMatches.length === 0 &&
      JSON.stringify(res0.finalBoard) === JSON.stringify(noMatch)
  );

  // Crafted cascade, mirroring makeMove exactly: the fixture's only match
  // (vertical col 0 rows 0–2, RED) is processed as the INITIAL round
  // (find → clear → fill), then processCascades sees the refilled board.
  // When the first refill tile is PURPLE it completes horizontal P P P at
  // row 0 → exactly one genuine cascade round.
  const craft = (): Board =>
    manualBoard([
      [R, P, P, B, G],
      [R, Y, G, Y, B],
      [R, G, B, R, Y],
      [B, R, Y, G, P],
      [G, B, R, P, R],
    ]);
  check('crafted fixture has exactly 1 match', findMatches(craft()).length === 1);

  let foundSeed = -1;
  let result = processCascades(generate(1, 5, 5), new SeededRandom(1));
  let hookCalls = 0;
  for (let seed = 1; seed < 10000; seed++) {
    const probe = new SeededRandom(seed);
    if (probe.nextInt(0, 4) !== 4) continue; // first refill tile must be PURPLE
    // §3.9 Steps 5–7: one rng instance flows through initial fill → cascades.
    const rng = new SeededRandom(seed);
    const afterClear = clearMatches(craft(), findMatches(craft()));
    const afterFill = fillGaps(afterClear, rng);
    hookCalls = 0;
    result = processCascades(afterFill, rng, (b, ms) => {
      hookCalls += ms.length;
      return b;
    });
    if (result.cascadeDepth === 1 && result.allMatches[0]?.length === 1) {
      foundSeed = seed;
      break;
    }
  }
  check('forced-cascade seed found (≤ 9999)', foundSeed > 0);
  check('cascade executes exactly 1 round', result.cascadeDepth === 1, `depth ${result.cascadeDepth}`);
  check('one cascade round recorded', result.allMatches.length === 1);
  const cascadeRound = result.allMatches[0];
  const cascadeMatch = cascadeRound?.[0];
  check(
    'cascade round = horizontal PPP at row 0, flagged isCombo (→ 1.5×)',
    cascadeRound?.length === 1 &&
      cascadeMatch !== undefined &&
      cascadeMatch.isCombo &&
      !cascadeMatch.isVertical &&
      cascadeMatch.length === 3 &&
      cascadeMatch.positions[0]?.col === 0 &&
      cascadeMatch.positions[2]?.col === 2
  );
  check('onAfterMatch runner invoked for the round', hookCalls > 0, `${hookCalls} calls`);
  check('final board is match-free', findMatches(result.finalBoard).length === 0);
}

// ── 8. calculateScore ─────────────────────────────────────────────────

section('8. calculateScore (formula)');

{
  const single: MatchResult = {
    positions: [
      { row: 0, col: 0 },
      { row: 0, col: 1 },
      { row: 0, col: 2 },
    ],
    color: R,
    length: 3,
    isCombo: false,
    isVertical: false,
  };

  const one = calculateScore([[single]], 0);
  check('one 3-match, 0 moves left → 100', one.score === 100, `${one.score}`);
  check(
    'breakdown fields exact',
    one.breakdown.matchPoints === POINTS_MATCH_3 &&
      one.breakdown.comboBonus === 0 &&
      one.breakdown.movesBonus === 0 &&
      one.breakdown.total === 100
  );

  const combo: MatchResult = { ...single, isCombo: true };
  const cascade = calculateScore([[single], [combo]], 4);
  check('initial 100 + cascade 150 + 4 moves × 20 = 330', cascade.score === 330, `${cascade.score}`);
  check(
    'combo adds exactly 1.5× (50 extra on a 3-match)',
    cascade.breakdown.comboBonus === 50 && cascade.breakdown.matchPoints === 200
  );
  check('moves bonus = remaining × 20', cascade.breakdown.movesBonus === 4 * MOVES_BONUS);
  check(
    'invariant: total = matchPoints + combo + mutBonus − mutPenalty + moves',
    cascade.breakdown.total ===
      cascade.breakdown.matchPoints +
        cascade.breakdown.comboBonus +
        cascade.breakdown.mutationBonus -
        cascade.breakdown.mutationPenalty +
        cascade.breakdown.movesBonus
  );

  const four: MatchResult = { ...single, length: 4 };
  const five: MatchResult = { ...single, length: 5 };
  check('4-match → 250', calculateScore([[four]], 0).score === 250);
  check('5-match → 500', calculateScore([[five]], 0).score === 500);
  check('combo 4-match → floor(250 × 1.5) = 375', calculateScore([[{ ...four, isCombo: true }]], 0).score === 375);
  check('combo multiplier constant is 1.5', COMBO_MULTIPLIER === 1.5);
}

// ── 9. GameState construction ─────────────────────────────────────────

section('9. GameState construction');

{
  const state = new GameState(12345, new MutationRunner([]));
  check('starting board match-free', findMatches(state.board).length === 0);
  check('starting board has valid moves', hasValidMoves(state.board));
  check(`movesRemaining = MAX_MOVES (${MAX_MOVES})`, state.movesRemaining === MAX_MOVES);
  check(
    'score 0 / moveNumber 0 / not over',
    state.score === 0 && state.moveNumber === 0 && !state.isGameOver && state.gameOverReason === null
  );
  check(
    'dayConfig defaults wired (seed, 5×5, no mutations)',
    state.dayConfig.seed === 12345 &&
      state.dayConfig.gridSize === 5 &&
      state.dayConfig.activeMutations.length === 0
  );

  const cfg: DayConfig = {
    dayNumber: 3,
    seed: 12345,
    gridSize: 5,
    maxMoves: 4,
    activeMutations: [],
    isExtinction: false,
    voteOptions: [],
    createdAt: 0,
  };
  const short = new GameState(12345, new MutationRunner([]), cfg);
  check('dayConfig.maxMoves honored (4)', short.movesRemaining === 4);
}

// ── 10. makeMove orchestration ────────────────────────────────────────

section('10. makeMove (orchestration)');

{
  // Valid move.
  const state = new GameState(12345, new MutationRunner([]));
  const pair = firstValidPair(state.board);
  check('found a valid opening move', pair !== null);
  if (pair) {
    const result = state.makeMove(pair.pos1, pair.pos2);
    check('valid move accepted', result.valid);
    check('score gained > 0', result.scoreGained > 0, `${result.scoreGained}`);
    check('movesRemaining decremented (14)', state.movesRemaining === 14, `${state.movesRemaining}`);
    check('moveNumber incremented (1)', state.moveNumber === 1);
    check(
      'history recorded with board snapshots',
      state.moveHistory.length === 1 &&
        state.moveHistory[0]?.boardBefore !== undefined &&
        state.moveHistory[0]?.boardAfter === state.board
    );
    check(
      'result carries new board + running score',
      result.newBoard === state.board && result.newScore === state.score
    );
    check('no game over after 1 of 15 moves', !result.isGameOver);
    check('scoreGained === running score (started at 0)', state.score === result.scoreGained);
    check('move breakdown total === scoreGained',
      result.scoreBreakdown.total === result.newScore);
  }

  // Invalid (no_match) swap is FREE.
  let noMatchPair: { pos1: Position; pos2: Position } | null = null;
  for (let seed = 1; seed <= 200 && !noMatchPair; seed++) {
    const b = generate(seed, 5, 5);
    noMatchPair = firstNoMatchPair(b);
    if (noMatchPair) {
      const s2 = new GameState(seed, new MutationRunner([]));
      const before = s2.movesRemaining;
      const res = s2.makeMove(noMatchPair.pos1, noMatchPair.pos2);
      check('invalid no_match swap → valid: false, reason set', !res.valid && res.reason === 'no_match');
      check('invalid swap costs NO move', s2.movesRemaining === before && s2.moveNumber === 0);
      check('invalid swap records nothing in history', s2.moveHistory.length === 0);
      check('invalid swap leaves score untouched', s2.score === 0);
    }
  }
  check('no_match scenario exercised', noMatchPair !== null);

  // Frozen-blocked swap COSTS a move.
  const blocker: Mutation = {
    id: 'frozen',
    onBeforeSwap: (board, posA) => ({
      allowed: !(posA.row === 0 && posA.col === 0),
      board,
    }),
  };
  const blocked = new GameState(12345, new MutationRunner([blocker]));
  const blockedRes = blocked.makeMove({ row: 0, col: 0 }, { row: 0, col: 1 });
  check(
    'onBeforeSwap block → valid: false, reason "frozen"',
    !blockedRes.valid && blockedRes.reason === 'frozen'
  );
  check('blocked swap COSTS a move (14 left)', blocked.movesRemaining === 14, `${blocked.movesRemaining}`);
  check(
    'blocked move recorded in history',
    blocked.moveHistory.length === 1 &&
      blocked.moveHistory[0]?.valid === false &&
      blocked.moveHistory[0]?.reason === 'frozen'
  );

  // Game-over guard.
  const over = new GameState(12345, new MutationRunner([]));
  over.isGameOver = true;
  over.gameOverReason = 'no_moves_remaining';
  const guardRes = over.makeMove({ row: 0, col: 0 }, { row: 0, col: 1 });
  check('makeMove after game over → rejected with game_over', !guardRes.valid && guardRes.reason === 'game_over');
}

// ── 11. Full game → game over → getResult ─────────────────────────────

section('11. Full game session → game over → getResult');

function playOut(seed: number): GameState {
  const state = new GameState(seed, new MutationRunner([]));
  let guard = 0;
  while (!state.isGameOver && guard < 40) {
    guard += 1;
    const pair = firstValidPair(state.board);
    if (!pair) break; // engine should have flagged no_valid_moves already
    state.makeMove(pair.pos1, pair.pos2);
  }
  return state;
}

{
  // Dead board (cyclic Latin square): every row/column holds 5 distinct
  // colors, so ANY adjacent swap can create at most a pair — never a 3-run.
  const deadBoard = manualBoard([
    [R, B, G, Y, P],
    [B, G, Y, P, R],
    [G, Y, P, R, B],
    [Y, P, R, B, G],
    [P, R, B, G, Y],
  ]);
  check('dead fixture has no pre-existing matches', findMatches(deadBoard).length === 0);
  check('hasValidMoves → false on a board with no valid swaps', !hasValidMoves(deadBoard));

  const game = playOut(12345);
  check('game reaches isGameOver', game.isGameOver);
  check(
    'gameOverReason is no_moves_remaining or no_valid_moves',
    game.gameOverReason === 'no_moves_remaining' || game.gameOverReason === 'no_valid_moves',
    `${game.gameOverReason}`
  );
  if (game.gameOverReason === 'no_moves_remaining') {
    check(
      'exactly 15 moves consumed, 0 remaining',
      game.moveNumber === MAX_MOVES && game.movesRemaining === 0
    );
  }
  check('history length === moveNumber', game.moveHistory.length === game.moveNumber);

  const result = game.getResult();
  check('getResult: score === breakdown.total', result.score === result.scoreBreakdown.total);
  check('getResult: movesUsed === moveNumber', result.movesUsed === game.moveNumber);
  check(
    'getResult: server placeholders are 0',
    result.rank === 0 && result.totalPlayers === 0 && result.percentile === 0
  );
  check('getResult: matchesMade counted', result.matchesMade > 0, `${result.matchesMade}`);
  check('getResult: longestCombo ≥ 0', result.longestCombo >= 0);
}

// ── 12. Determinism stress (THE most important test) ──────────────────

section('12. Determinism stress (same seed + same moves → identical game)');

function snapshot(state: GameState): string {
  return JSON.stringify({
    score: state.score,
    movesRemaining: state.movesRemaining,
    moveNumber: state.moveNumber,
    isGameOver: state.isGameOver,
    gameOverReason: state.gameOverReason,
    breakdown: state.scoreBreakdown,
    board: state.board,
    history: state.moveHistory,
  });
}

{
  const a1 = snapshot(playOut(12345));
  const a2 = snapshot(playOut(12345));
  check('seed 12345 replayed twice → byte-for-byte identical', a1 === a2);

  const b1 = snapshot(playOut(777));
  const b2 = snapshot(playOut(777));
  check('seed 777 replayed twice → byte-for-byte identical', b1 === b2);

  const c1 = snapshot(playOut(424242));
  const c2 = snapshot(playOut(424242));
  check('seed 424242 replayed twice → byte-for-byte identical', c1 === c2);
}

// ── Summary ───────────────────────────────────────────────────────────

console.log(`\n${'═'.repeat(58)}`);
console.log(`RESULT: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  throw new Error(`Engine verification failed: ${failed} check(s)`);
}
console.log('ALL CHECKS PASSED — Phase 3 exit checklist green ✓');
