/**
 * DRIFT — mutations-verify (Phase 7 exit suite)
 * ==============================================
 * Runner pass-through, registry exhaustiveness, the three shipped
 * mutations (Fog / Gravity / TimeBomb), their interactions, and the
 * engine integration points (skipBaseFill, post-move fill, scoreDelta,
 * step recording). Bundled with esbuild, run under plain Node.
 *
 * Zero-mutation parity is covered by engine-verify's 102 checks (re-run
 * green after the Phase 7 integration) + the identity tests below.
 */
import { BOMB_INITIAL_COUNTDOWN, BOMB_PENALTY_POINTS, FOG_TILE_COUNT } from '@shared/constants';
import type { Board, Mutation, MutationId, Position, TileState } from '@shared/types';
import { GameState, findMatches, swap } from '../GameEngine';
import { MutationRunner, MUTATION_SEED_OFFSETS } from '../MutationRunner';
import { MUTATION_REGISTRY, getAllMutationIds, getMutation } from '../mutations';
import { fogMutation } from '../mutations/fog';
import { timebombMutation } from '../mutations/timebomb';

let passed = 0;
let failed = 0;
const ok = (cond: boolean, label: string): void => {
  if (cond) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${label}`);
  }
};
const section = (name: string): void => console.log(`\n── ${name} ──`);

const colorGrid = (board: Board): string =>
  board.tiles.map((row) => row.map((t) => (t ? String(t.color) : '_')).join(',')).join('|');

const foggedPositions = (board: Board): string[] => {
  const out: string[] = [];
  for (let r = 0; r < board.size; r++)
    for (let c = 0; c < board.size; c++) if (board.tiles[r]?.[c]?.fogged) out.push(`${r},${c}`);
  return out;
};

const findBomb = (board: Board): { row: number; col: number; tile: TileState } | null => {
  for (let r = 0; r < board.size; r++)
    for (let c = 0; c < board.size; c++) {
      const t = board.tiles[r]?.[c];
      if (t?.isBomb) return { row: r, col: c, tile: t };
    }
  return null;
};

/** First adjacent swap that produces a match (deterministic scan). */
const findMatchSwap = (board: Board): [Position, Position] | null => {
  for (let r = 0; r < board.size; r++) {
    for (let c = 0; c < board.size; c++) {
      const a: Position = { row: r, col: c };
      const rights: Position[] = [];
      if (c + 1 < board.size) rights.push({ row: r, col: c + 1 });
      if (r + 1 < board.size) rights.push({ row: r + 1, col: c });
      for (const b of rights) {
        const s = swap(board, a, b);
        if (s.valid && findMatches(s.board).length > 0) return [a, b];
      }
    }
  }
  return null;
};

const withTileAt = (board: Board, pos: Position, patch: Partial<TileState>): Board => {
  const tiles = board.tiles.map((row) => row.map((t) => (t ? { ...t } : t)));
  const existing = tiles[pos.row]?.[pos.col];
  if (existing) tiles[pos.row]![pos.col] = { ...existing, ...patch };
  return { size: board.size, tiles };
};

// ── 7.2 Registry ───────────────────────────────────────────────────────────
section('Registry (§7.2)');
{
  const ids = getAllMutationIds();
  ok(ids.length === 8, `8 registry entries (got ${ids.length})`);
  ok(
    (Object.keys(MUTATION_REGISTRY) as MutationId[]).every((id) => MUTATION_REGISTRY[id]?.id === id),
    'every entry maps id → object with matching id'
  );
  ok(getMutation('fog') === MUTATION_REGISTRY.fog, 'getMutation returns the singleton');
  const stubs = (['contagion', 'mirror', 'vortex', 'frozen', 'ghost'] as MutationId[]).map(
    (id) => getMutation(id)
  );
  ok(
    stubs.every((m) => !m.onBoardGenerated && !m.onMoveEnd && !m.onAfterMatch),
    'unimplemented five are no-op stubs (playable as base DRIFT)'
  );
}

// ── 7.1 Seed offsets ───────────────────────────────────────────────────────
section('Seed offsets (§7.1)');
{
  ok(MUTATION_SEED_OFFSETS.fog === 100 && MUTATION_SEED_OFFSETS.timebomb === 400, 'fog 100 / timebomb 400');
  ok(MUTATION_SEED_OFFSETS.gravity === 200, 'gravity 200');
  const values = Object.values(MUTATION_SEED_OFFSETS);
  ok(new Set(values).size === values.length, 'all offsets unique (no shared PRNG origins)');
}

// ── 7.1 Empty-runner pass-through ─────────────────────────────────────────
section('MutationRunner([]) identity (exit checklist)');
{
  const runner = new MutationRunner([]);
  const game = new GameState(12345, runner);
  const board = game.board;
  ok(runner.applyBoardGenerated(board, 999) === board, 'applyBoardGenerated: input unchanged');
  const bs = runner.applyBeforeSwap(board, { row: 0, col: 0 }, { row: 0, col: 1 });
  ok(bs.allowed && bs.board === board, 'applyBeforeSwap: allowed + unchanged');
  ok(runner.applyAfterSwap(board, { row: 0, col: 0 }, { row: 0, col: 1 }, 1) === board, 'applyAfterSwap: unchanged');
  const om = runner.applyOnMatch(board, []);
  ok(om.board === board && om.bonusScore === 0, 'applyOnMatch: unchanged + 0 bonus');
  const am = runner.applyAfterMatch(board, [], game.rng);
  ok(am.board === board && !am.skipBaseFill && !am.fallData, 'applyAfterMatch: unchanged, no skip, no fallData');
  const me = runner.applyMoveEnd(board, 1);
  ok(
    me.board === board && !me.gameOver && !me.boardGapsCreated && me.scoreDelta === 0 && !me.detonated && !me.ticked,
    'moveEnd: nothing happens'
  );
  ok(runner.applyScoreCalculation(123, [], board) === 123, 'applyScoreCalculation: passthrough');
  ok(runner.getOverlays(board).length === 0, 'getOverlays: []');
}

// ── Zero-mutation parity (Phase 3 baseline via engine-verify 102) ─────────
section('Zero-mutation parity');
{
  const fresh = new GameState(12345, new MutationRunner([]));
  ok(
    fresh.board.tiles[0]?.map((t) => (t ? t.color : -1)).join('') === '41242', // P B G P G
    'seed-12345 row 0 = P B G P G (Phase 6 snapshot intact)'
  );
  const a = new GameState(12345, new MutationRunner([]));
  const b = new GameState(12345, new MutationRunner([]));
  for (let i = 0; i < 5; i++) {
    const sw = findMatchSwap(a.board);
    if (!sw) break;
    a.makeMove(sw[0], sw[1]);
    b.makeMove(sw[0], sw[1]);
  }
  ok(colorGrid(a.board) === colorGrid(b.board), 'same seed + moves → identical boards');
  ok(a.score === b.score && a.movesRemaining === b.movesRemaining, 'identical score + moves');
}

// ── 7.5 Fog ────────────────────────────────────────────────────────────────
section('Fog of War (§7.5)');
{
  const base = new GameState(12345, new MutationRunner([]));
  const fogged = new GameState(12345, new MutationRunner(['fog']));
  const foggedCells = foggedPositions(fogged.board);
  ok(foggedCells.length === FOG_TILE_COUNT, `exactly ${FOG_TILE_COUNT} fogged tiles (got ${foggedCells.length})`);
  ok(
    colorGrid(fogged.board) === colorGrid(base.board),
    'fog does not touch colors — same color grid as base board'
  );
  const again = foggedPositions(new GameState(12345, new MutationRunner(['fog'])).board);
  ok(JSON.stringify(foggedCells) === JSON.stringify(again), 'same seed → same fogged positions');
  const def = fogMutation.renderOverlay!(fogged.board);
  ok(
    def !== null &&
      def.mutationId === 'fog' &&
      def.type === 'per-tile' &&
      (def.tiles?.length ?? 0) === FOG_TILE_COUNT,
    'renderOverlay: per-tile def with 3 positions'
  );
}

// ── 7.9 TimeBomb ───────────────────────────────────────────────────────────
section('TimeBomb (§7.9)');
{
  const base = new GameState(12345, new MutationRunner([]));
  const game = new GameState(12345, new MutationRunner(['timebomb']));
  const bomb = findBomb(game.board);
  ok(bomb !== null, 'exactly the bomb exists');
  ok(bomb?.tile.bombCountdown === BOMB_INITIAL_COUNTDOWN, `countdown starts at ${BOMB_INITIAL_COUNTDOWN}`);
  ok(colorGrid(game.board) === colorGrid(base.board), 'bomb keeps the tile color (defusable)');
  const def = timebombMutation.renderOverlay!(game.board);
  ok(
    def !== null && def.mutationId === 'timebomb' && (def.tiles?.length ?? 0) === 1,
    'renderOverlay: single bomb position'
  );

  // Tick: one real move decrements the countdown by exactly 1.
  const sw = findMatchSwap(game.board);
  ok(sw !== null, 'found a matchable swap');
  if (sw) {
    game.makeMove(sw[0], sw[1]);
    const after = findBomb(game.board);
    ok(
      after === null || after.tile.bombCountdown === BOMB_INITIAL_COUNTDOWN - 1,
      'one move → countdown −1 (or bomb defused by the match)'
    );
    const tickStep = game.moveHistory.length > 0;
    ok(tickStep, 'move recorded');
  }

  // Unit: five onMoveEnd calls detonate deterministically.
  const unit = new GameState(12345, new MutationRunner(['timebomb']));
  let cur = unit.board;
  let last:
    | {
        board: Board;
        boardGapsCreated?: boolean;
        scoreDelta?: number;
        detonated?: Position[];
        ticked?: Position;
      }
    | undefined;
  for (let i = 0; i < BOMB_INITIAL_COUNTDOWN; i++) {
    last = timebombMutation.onMoveEnd!(cur, i + 1);
    cur = last.board;
  }
  ok(last !== undefined && last.detonated !== undefined, '5th tick detonates (detonated positions returned)');
  ok(last?.boardGapsCreated === true, 'boardGapsCreated: true');
  ok(last?.scoreDelta === -BOMB_PENALTY_POINTS, `scoreDelta = −${BOMB_PENALTY_POINTS}`);
  const blastZone = last?.detonated ?? [];
  ok(blastZone.length >= 1 && blastZone.length <= 5, `blast size 1–5 (got ${blastZone.length})`);
  ok(
    blastZone.every((p) => unit.board.tiles[p.row]?.[p.col] != null),
    'every target was a non-null tile (nulls guarded)'
  );
  ok(
    blastZone.every((p) => cur.tiles[p.row]?.[p.col] === null),
    'all targets destroyed'
  );

  // Defuse path: no live bomb → onMoveEnd is a no-op.
  const defused = timebombMutation.onMoveEnd!(cur, 9);
  ok(
    defused.board === cur && defused.detonated === undefined && defused.ticked === undefined,
    'no live bomb (defused/detonated) → nothing happens'
  );

  // Engine integration: countdown 1 on the live board → one move →
  // detonation penalty applied + post-move fill (NO nulls) + detonate step.
  const integ = new GameState(12345, new MutationRunner(['timebomb']));
  const b0 = findBomb(integ.board)!;
  integ.board = withTileAt(integ.board, { row: b0.row, col: b0.col }, { bombCountdown: 1 });
  const scoreBefore = integ.score;
  const sw2 = findMatchSwap(integ.board);
  ok(sw2 !== null, 'found swap for detonation integration');
  if (sw2) {
    const res = integ.makeMove(sw2[0], sw2[1]);
    const hasDetonate = res.steps.some((s) => s.kind === 'detonate');
    ok(hasDetonate, 'detonate step recorded');
    const nulls = integ.board.tiles.flat().filter((t) => t === null).length;
    ok(nulls === 0, `post-move fill ran — 0 nulls after detonation (got ${nulls})`);
    ok(
      integ.scoreBreakdown.mutationPenalty >= BOMB_PENALTY_POINTS,
      `mutationPenalty includes ${BOMB_PENALTY_POINTS}`
    );
    ok(integ.score === scoreBefore + res.scoreGained - BOMB_PENALTY_POINTS, 'score = matches − penalty');
    ok(res.isGameOver === false || res.gameOverReason !== 'bomb_detonated', 'detonation ≠ game over');
    const di = res.steps.findIndex((s) => s.kind === 'detonate');
    let fi = -1;
    res.steps.forEach((s, i) => {
      if (s.kind === 'fill') fi = i;
    });
    ok(di >= 0 && fi > di, 'post-detonation fill step follows the blast');
    ok(res.steps[res.steps.length - 1]?.kind === 'complete', 'steps end with complete');
  }

  // Blocked move still ticks (§3.9): blocker + timebomb.
  const blocker: Mutation = {
    id: 'frozen',
    onBeforeSwap: (b) => ({ allowed: false, board: b }),
  };
  const blocked = new GameState(12345, new MutationRunner([blocker, timebombMutation]));
  const bb = findBomb(blocked.board)!;
  const resBlocked = blocked.makeMove({ row: 0, col: 0 }, { row: 0, col: 1 });
  const bbAfter = findBomb(blocked.board);
  ok(resBlocked.valid === false && resBlocked.reason === 'frozen', 'blocker rejects the swap');
  ok(
    bbAfter === null || bbAfter.tile.bombCountdown === bb.tile.bombCountdown - 1,
    'blocked move still ticks the bomb'
  );
  ok(resBlocked.steps.some((s) => s.kind === 'complete'), 'blocked path records complete step');
}

// ── 7.7 Gravity ────────────────────────────────────────────────────────────
section('Gravity (§7.7)');
{
  const game = new GameState(12345, new MutationRunner(['gravity']));
  const sw = findMatchSwap(game.board);
  ok(sw !== null, 'found a matchable swap');
  if (sw) {
    const res = game.makeMove(sw[0], sw[1]);
    const fills = res.steps.filter((s) => s.kind === 'fill');
    ok(fills.length > 0, `fill steps recorded (${fills.length})`);
    ok(
      fills.some((s) => s.kind === 'fill' && s.fallData !== undefined),
      'gravity fill carries fallData (skipBaseFill path)'
    );
    const firstFill = fills.find((s) => s.kind === 'fill');
    if (firstFill && firstFill.kind === 'fill' && firstFill.fallData) {
      ok(
        Object.keys(firstFill.fallData).length === 25,
        `fallData covers all 25 tiles (got ${Object.keys(firstFill.fallData).length})`
      );
    }
    const nulls = game.board.tiles.flat().filter((t) => t === null).length;
    ok(nulls === 0, 'gravity-filled board has no nulls');
    // Rows/cols updated on moved tiles (bomb-transport safety net): every
    // tile's row/col matches its array position.
    let coordsOk = true;
    for (let r = 0; r < game.board.size; r++)
      for (let c = 0; c < game.board.size; c++) {
        const t = game.board.tiles[r]?.[c];
        if (t && (t.row !== r || t.col !== c)) coordsOk = false;
      }
    ok(coordsOk, 'every tile row/col matches its grid position after gravity');
  }

  // Determinism: same seed + move twice → identical boards.
  const g1 = new GameState(777, new MutationRunner(['gravity']));
  const g2 = new GameState(777, new MutationRunner(['gravity']));
  const sw1 = findMatchSwap(g1.board);
  if (sw1) {
    g1.makeMove(sw1[0], sw1[1]);
    g2.makeMove(sw1[0], sw1[1]);
    ok(colorGrid(g1.board) === colorGrid(g2.board), 'gravity fills are deterministic');
  }

  // Fog + Gravity: fog count never increases (new tiles spawn unfogged).
  const fg = new GameState(12345, new MutationRunner(['fog', 'gravity']));
  const initialFog = foggedPositions(fg.board).length;
  const swFg = findMatchSwap(fg.board);
  if (swFg) {
    fg.makeMove(swFg[0], swFg[1]);
    const laterFog = foggedPositions(fg.board).length;
    ok(laterFog <= initialFog, `fog count never grows (${initialFog} → ${laterFog})`);
  }
}

// ── 7.12 Interactions ──────────────────────────────────────────────────────
section('Interactions (§7.12)');
{
  const ids: MutationId[] = ['fog', 'gravity', 'timebomb'];
  const runner = new MutationRunner(ids);
  ok(
    runner.activeMutations.map((m) => m.id).join(',') === ids.join(','),
    'runner preserves ordered id list (hook order = list order)'
  );

  // All three live: 10 auto-moves, playable, board stays complete.
  const game = new GameState(12345, runner);

  // Overlay defs from the FRESH board (bomb/fog present before play).
  const freshDefs = runner.getOverlays(game.board);
  ok(freshDefs.some((d) => d.mutationId === 'fog'), 'overlays include fog');
  ok(freshDefs.some((d) => d.mutationId === 'timebomb'), 'overlays include timebomb');
  ok(!freshDefs.some((d) => d.mutationId === 'gravity'), 'gravity renders no overlay (null filtered)');

  let played = 0;
  for (let i = 0; i < 10; i++) {
    const sw = findMatchSwap(game.board);
    if (!sw) break;
    game.makeMove(sw[0], sw[1]);
    played += 1;
    if (game.isGameOver) break;
  }
  ok(played >= 5, `all-3 game played ${played} moves without throwing`);
  ok(
    game.board.tiles.flat().every((t) => t !== null),
    'board never has nulls mid-session (post-fill + gravity)'
  );

  // Designed emergent case: bomb on a fogged tile — both flags coexist,
  // fog def lists the position (cloud covers bomb visually in the UI).
  const forced = withTileAt(game.board, { row: 2, col: 2 }, { fogged: true, isBomb: true, bombCountdown: 2 });
  const fogDef = fogMutation.renderOverlay!(forced);
  const bombDef = timebombMutation.renderOverlay!(forced);
  ok(
    fogDef?.tiles?.some((p) => p.row === 2 && p.col === 2) === true,
    'fogged+bomb tile listed in fog overlay (cloud wins visually)'
  );
  ok(
    bombDef?.tiles?.some((p) => p.row === 2 && p.col === 2) === true,
    'same tile listed in bomb overlay (peek reveals it)'
  );
}

// ── Step recording (UI replay contract) ────────────────────────────────────
section('Step recording (MoveStep contract)');
{
  const game = new GameState(12345, new MutationRunner([]));
  const sw = findMatchSwap(game.board)!;
  const res = game.makeMove(sw[0], sw[1]);
  const kinds = res.steps.map((s) => s.kind);
  ok(kinds[0] === 'swap', 'first step = swap');
  ok(kinds[kinds.length - 1] === 'complete', 'last step = complete');
  ok(kinds.includes('explode') && kinds.includes('clear') && kinds.includes('fill'), 'match cycle steps present');
  ok(kinds.includes('move-end'), 'move-end step present (zero-mutation: no tick)');

  const invalid = game.makeMove({ row: 0, col: 0 }, { row: 4, col: 4 });
  ok(invalid.valid === false && invalid.steps.length === 0, 'free-invalid swap records no steps');
}

// ── Summary ────────────────────────────────────────────────────────────────
console.log('\n══════════════════════════════════════════════════════════');
console.log(`RESULT: ${passed} passed, ${failed} failed`);
if (failed > 0) throw new Error('MUTATIONS VERIFY FAILED');
console.log('ALL CHECKS PASSED — Phase 7 mutation suite green ✓');
