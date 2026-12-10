/**
 * DRIFT — ui-verify (Phase 6 exit suite)
 * ========================================
 * Headless component checks: renderToStaticMarkup + pure-function tests.
 * No DOM, no browser — bundled with esbuild (same pattern as
 * routes-verify) and run under plain Node.
 *
 * Coverage: colors palette (§6.2), Tile layers/overlays (§6.1), Grid
 * markup + selection machine (§6.3), Header day variants (§6.6),
 * GameInfo thresholds (§6.7), ShapeSvg primitives, SeededRandom.clone
 * determinism (pipeline prerequisite).
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { Tile } from '../components/Tile';
import { Grid, nextSelection } from '../components/Grid';
import { Header } from '../components/Header';
import { GameInfo } from '../components/GameInfo';
import { MutationOverlay } from '../components/MutationOverlay';
import { Results, formatCount, percentileOf, tierForPercentile } from '../components/Results';
import { ScoreBreakdown } from '../components/ScoreBreakdown';
import { Streak, StreakChip } from '../components/Streak';
import { LeaderboardRows } from '../components/Leaderboard';
import { MutationVote, computeTallyViews } from '../components/MutationVote';
import { DNAStrand, DNAStrandView } from '../components/DNAStrand';
import {
  Tutorial,
  TUTORIAL_SCREENS,
  TutorialMatchIllustration,
  TutorialVoteIllustration,
} from '../components/Tutorial';
import { MutationIntro, orderIntroCards } from '../components/MutationIntro';
import { MutationTooltipCard } from '../components/Header';
import { MUTATION_TOOLTIPS, TOOLTIP_DIFFICULTY_COLORS } from '../utils/mutationTooltips';
import { VoteCard } from '../components/VoteCard';
import { VoteBar } from '../components/VoteBar';
import { ExtinctionHeader } from '../components/ExtinctionHeader';
import { countUpDuration, easeOutCubic } from '../hooks/useCountUp';
import { generateShareText, ordinalSuffix, rankEmoji, topPercent } from '../utils/share';
import { ShapeSvg, TILE_COLORS, TILE_COLOR_NAMES } from '../utils/colors';
import { TileColor } from '@shared/types';
import type { DayConfig, DNANode, GameResult, MutationId, PlayerState, TileState } from '@shared/types';
import { MUTATION_META } from '@shared/mutation-meta';
import { GameState } from '../engine/GameEngine';
import type { MoveRecord } from '../engine/GameEngine';
import { MutationRunner } from '../engine/MutationRunner';
import { SeededRandom } from '../engine/SeededRandom';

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

// ── §6.2 colors ───────────────────────────────────────────────────────────
section('colors.ts palette');
{
  const allColors = [
    TileColor.RED,
    TileColor.BLUE,
    TileColor.GREEN,
    TileColor.YELLOW,
    TileColor.PURPLE,
  ];
  ok(allColors.every((c) => TILE_COLORS[c] !== undefined), 'all 5 TileColor entries exist');
  ok(
    allColors.every((c) => /^#[0-9A-F]{6}$/.test(TILE_COLORS[c].base)),
    'every base is #RRGGBB'
  );
  const shapeNames = allColors.map((c) => TILE_COLORS[c].shapeName);
  ok(new Set(shapeNames).size === 5, '5 distinct shape indicators');
  ok(
    ['triangle', 'circle', 'square', 'star', 'diamond'].every((s) =>
      shapeNames.includes(s as (typeof shapeNames)[number])
    ),
    'shape set matches spec (triangle/circle/square/star/diamond)'
  );
  ok(
    allColors.every((c) =>
      ['Red', 'Blue', 'Green', 'Yellow', 'Purple'].includes(TILE_COLOR_NAMES[c])
    ),
    'aria color names present'
  );
  ok(
    TILE_COLORS[TileColor.RED].base === '#E8513A' &&
      TILE_COLORS[TileColor.BLUE].base === '#4A90D9' &&
      TILE_COLORS[TileColor.GREEN].base === '#52B788' &&
      TILE_COLORS[TileColor.YELLOW].base === '#F0C040' &&
      TILE_COLORS[TileColor.PURPLE].base === '#9B72CF',
    'spec hexes exact (Ember/Tide/Moss/Sol/Dusk)'
  );
}

// ── ShapeSvg primitives ───────────────────────────────────────────────────
section('ShapeSvg');
{
  const html = (name: 'triangle' | 'circle' | 'square' | 'star' | 'diamond') =>
    renderToStaticMarkup(<ShapeSvg shapeName={name} />);
  ok(html('triangle').includes('<polygon'), 'triangle → polygon');
  ok(html('circle').includes('<circle'), 'circle → circle');
  ok(html('square').includes('<rect'), 'square → rect');
  ok(html('star').includes('<polygon'), 'star → polygon');
  ok(html('diamond').includes('<polygon'), 'diamond → polygon');
  ok(
    html('circle').includes('fill-opacity="0.75"') || html('circle').includes('fillOpacity'),
    'shapes render white @ 75% (SSR may inline style)'
  );
}

// ── SeededRandom.clone (pipeline prerequisite) ────────────────────────────
section('SeededRandom.clone');
{
  const a = new SeededRandom(12345);
  const b = a.clone();
  const seqA = [a.next(), a.next(), a.next(), a.next(), a.next()];
  const seqB = [b.next(), b.next(), b.next(), b.next(), b.next()];
  ok(JSON.stringify(seqA) === JSON.stringify(seqB), 'clone replays identical sequence');
  ok(a.next() === b.next(), 'streams stay aligned after clone');
  const c = new SeededRandom(999);
  ok(c.next() !== new SeededRandom(12345).next(), 'different seed diverges');
}

// ── §6.1 Tile ────────────────────────────────────────────────────────────
section('Tile');
{
  const base = {
    color: TileColor.RED,
    selected: false,
    matched: false,
    fogged: false,
    frozen: false,
    isBomb: false,
    bombCountdown: 0,
    isGhost: false,
    justFallen: false,
    row: 2,
    col: 3,
    onTap: () => {},
    disabled: false,
    animState: 'idle' as const,
  };
  const plain = renderToStaticMarkup(<Tile {...base} />);
  ok(plain.includes('aria-label="Red tile at row 3 column 4"'), 'aria label: color + 1-indexed row/col');
  ok(plain.includes('tile-shape'), 'layer-4 shape container present');
  ok(!plain.includes('disabled'), 'no HTML disabled attribute (manual guard only)');
  ok(plain.startsWith('<button'), 'renders as button (pointer handlers, not onClick)');

  const selected = renderToStaticMarkup(<Tile {...base} selected />);
  ok(selected.includes('is-selected'), 'selected class');
  ok(selected.includes(', selected'), 'aria +selected');

  const frozen = renderToStaticMarkup(<Tile {...base} frozen />);
  ok(frozen.includes('is-frozen') && frozen.includes('❄️'), 'frost overlay + ❄️');
  ok(frozen.includes(', frozen'), 'aria +frozen');

  const fogged = renderToStaticMarkup(<Tile {...base} fogged />);
  ok(fogged.includes('is-fogged') && fogged.includes('👁'), 'fog overlay + 👁');
  ok(fogged.includes(', fogged'), 'aria +fogged');

  const bomb = renderToStaticMarkup(<Tile {...base} isBomb bombCountdown={3} />);
  ok(bomb.includes('tile-bomb-chip') && bomb.includes('>3<'), 'bomb countdown chip = 3');
  ok(bomb.includes('bomb with 3 moves remaining'), 'aria +bomb countdown');
  ok(!bomb.includes('tile-bomb-chip-critical'), 'countdown 3 → not yet critical');
  const bomb2 = renderToStaticMarkup(<Tile {...base} isBomb bombCountdown={2} />);
  ok(bomb2.includes('tile-bomb-chip-critical'), 'countdown 2 → critical');

  const ghost = renderToStaticMarkup(<Tile {...base} isGhost />);
  ok(ghost.includes('is-ghost'), 'ghost sheen class');

  const explode = renderToStaticMarkup(<Tile {...base} animState="match-explode" matched />);
  ok(explode.includes('anim-match-explode'), 'explode anim class');
  const swapOut = renderToStaticMarkup(
    <Tile {...base} animState="swap-out" swapDelta={{ dc: 1, dr: 0 }} />
  );
  ok(swapOut.includes('anim-swap-out') && swapOut.includes('--dx'), 'swap-out delta var');
  const disabled = renderToStaticMarkup(<Tile {...base} disabled />);
  ok(disabled.includes('is-disabled'), 'disabled class (manual guard)');
  const denied = renderToStaticMarkup(<Tile {...base} denied />);
  ok(denied.includes('is-denied'), 'denied flash class');
}

// ── §6.3 Grid ────────────────────────────────────────────────────────────
section('Grid');
{
  const game = new GameState(12345, new MutationRunner([]), {
    dayNumber: 1,
    seed: 12345,
    gridSize: 5,
    maxMoves: 15,
    activeMutations: [],
    isExtinction: false,
    voteOptions: ['fog', 'frozen', 'timebomb'],
    createdAt: 0,
  });
  const html = renderToStaticMarkup(
    <Grid
      board={game.board}
      animMap={{}}
      onSwapAttempt={() => {}}
      disabled={false}
    />
  );
  const cells = html.match(/role="gridcell"/g)?.length ?? 0;
  ok(cells === 25, `25 gridcells rendered (got ${cells})`);
  ok(html.includes('aria-label="Puzzle board"'), 'grid aria-label');
  ok((html.match(/tile-shape/g)?.length ?? 0) === 25, '25 shape layers');
  const firstRow = game.board.tiles[0] ?? [];
  const first = firstRow[0];
  if (first) {
    ok(
      html.includes(
        `aria-label="${TILE_COLOR_NAMES[first.color]} tile at row 1 column 1"`
      ),
      `cell (0,0) aria color = ${TILE_COLOR_NAMES[first.color]}`
    );
  }
  // Row-0 spot check against the runbook snapshot: P B G P G
  const row0 = firstRow.map((t) => (t ? TILE_COLOR_NAMES[t.color] : '?'));
  ok(
    row0.join(',') === 'Purple,Blue,Green,Purple,Green',
    `seed-12345 row 0 = P B G P G (got ${row0.join(' ')})`
  );

  // Empty cell → placeholder
  const holed = {
    size: 5,
    tiles: game.board.tiles.map((row, r) =>
      (row ?? []).map((t, c) => (r === 0 && c === 0 ? null : t))
    ),
  };
  const holedHtml = renderToStaticMarkup(
    <Grid board={holed} animMap={{}} onSwapAttempt={() => {}} disabled={false} />
  );
  ok(holedHtml.includes('tile-empty'), 'null cell → empty placeholder');
  ok((holedHtml.match(/role="gridcell"/g)?.length ?? 0) === 24, '24 live tiles + 1 empty');

  // Overlays flow through Grid props
  const fixture: TileState = {
    color: TileColor.BLUE,
    row: 0,
    col: 0,
    id: 'fixture',
    fogged: true,
    frozen: false,
    isBomb: false,
    bombCountdown: 0,
    isGhost: false,
    ghostTrueColor: null,
    matched: false,
    selected: false,
    justFallen: false,
  };
  const fxBoard = { size: 1, tiles: [[fixture]] };
  const fxHtml = renderToStaticMarkup(
    <Grid board={fxBoard} animMap={{}} onSwapAttempt={() => {}} disabled />
  );
  ok(fxHtml.includes('is-fogged'), 'Grid passes fogged → Tile');
  ok(fxHtml.includes('is-disabled'), 'Grid disabled → all tiles disabled');
  const scanHtml = renderToStaticMarkup(
    <Grid board={fxBoard} animMap={{}} onSwapAttempt={() => {}} disabled={false} scanning />
  );
  ok(scanHtml.includes('is-scanning'), 'scanning class on grid');
}

// ── §6.3 selection machine ───────────────────────────────────────────────
section('nextSelection (4 cases)');
{
  const a = { row: 1, col: 1 };
  const b = { row: 1, col: 2 };
  const c = { row: 3, col: 3 };
  ok(nextSelection(null, a).select !== null, 'case 1: nothing selected → select tap');
  const sel = nextSelection(a, a);
  ok(sel.select === null && sel.swap === null, 'case 2: same tile → deselect');
  const adj = nextSelection(a, b);
  ok(adj.select === null && adj.swap !== null, 'case 3: adjacent → swap + clear');
  const re = nextSelection(a, c);
  ok(re.select?.row === 3 && re.swap === null, 'case 4: non-adjacent → reselect');
}

// ── §6.6 Header ──────────────────────────────────────────────────────────
section('Header');
{
  const metas = (['fog', 'frozen', 'timebomb', 'ghost'] as MutationId[]).map(
    (id) => MUTATION_META[id]
  );
  const day1 = renderToStaticMarkup(
    <Header dayNumber={1} activeMutations={[]} isExtinction={false} streakCount={0} />
  );
  ok(day1.includes('DAY 1') && day1.includes('NEW'), 'Day 1 → NEW variant');
  ok(!day1.includes('streak'), 'streak 0 → no chip');

  const day7 = renderToStaticMarkup(
    <Header dayNumber={7} activeMutations={[]} isExtinction={false} streakCount={3} />
  );
  ok(day7.includes('💀🔥'), 'Day 7 → 💀🔥');
  ok(day7.includes('🔥 3'), 'streak chip shows count');

  const day8btns = renderToStaticMarkup(
    <Header
      dayNumber={8}
      activeMutations={metas}
      isExtinction
      streakCount={12}
      onToggleResults={() => {}}
      onToggleDna={() => {}}
    />
  );
  // Mutation pills carry a title attr; the +N overflow chip and streak
  // chip do not.
  const pillCount = (day8btns.match(/class="pill [^"]*" title="/g)?.length ?? 0);
  ok(pillCount === 3, `max 3 titled pills (got ${pillCount})`);
  ok(day8btns.includes('+1'), 'overflow +1');
  ok(day8btns.includes('EXTINCTION'), 'extinction chip');
  ok(day8btns.includes('DAY 8') && day8btns.includes('◆'), 'Day 8 → ◆ variant');
  ok(
    day8btns.includes('aria-label="View results"') &&
      day8btns.includes('aria-label="View DNA strand"'),
    'overlay buttons preserved'
  );
}

// ── §6.7 GameInfo ────────────────────────────────────────────────────────
section('GameInfo');
{
  const base = {
    movesRemaining: 15,
    score: 0,
    combo: 0,
    activeMutations: [] as MutationId[],
    boardBombCountdown: null as number | null,
    tally: null as { from: number; to: number } | null,
  };
  const calm = renderToStaticMarkup(<GameInfo {...base} movesRemaining={10} score={1840} />);
  ok(calm.includes('1,840'), 'score comma-formatted');
  ok(!calm.includes('moves-low') && !calm.includes('moves-critical'), '10 moves → neutral');
  const amber = renderToStaticMarkup(<GameInfo {...base} movesRemaining={5} />);
  ok(amber.includes('moves-low'), '5 moves → amber class');
  const red = renderToStaticMarkup(<GameInfo {...base} movesRemaining={3} />);
  ok(red.includes('moves-critical'), '3 moves → red pulse class');
  const combo = renderToStaticMarkup(<GameInfo {...base} combo={2} />);
  ok(combo.includes('COMBO ×2'), 'combo chip ×2');
  const bomb = renderToStaticMarkup(
    <GameInfo {...base} activeMutations={['fog', 'timebomb']} boardBombCountdown={4} />
  );
  ok(bomb.includes('bomb-strip') && bomb.includes('4'), 'bomb strip shows countdown 4');
  const noFog = renderToStaticMarkup(
    <GameInfo {...base} activeMutations={['frozen']} boardBombCountdown={4} />
  );
  ok(!noFog.includes('bomb-strip'), 'no bomb strip without timebomb mutation');
}

// ── Phase 7: MutationOverlay (§7.11) ──────────────────────────────────────
section('MutationOverlay');
{
  const fogDef = {
    mutationId: 'fog' as const,
    type: 'per-tile' as const,
    tiles: [
      { row: 0, col: 0 },
      { row: 2, col: 3 },
    ],
    data: { peekingPositions: ['0,0'] },
  };
  const html = renderToStaticMarkup(
    <MutationOverlay overlays={[fogDef]} detonating={null} gridSize={5} />
  );
  ok(html.includes('mutation-overlay'), 'root layer present');
  ok(
    (html.match(/class="fog-cloud(?: |")/g)?.length ?? 0) === 2,
    'two fog clouds (one per fogged tile)'
  );
  ok(html.includes('is-peeking'), 'peeking tile marked (cloud fades)');
  ok(html.includes('calc(0 * (100% / 5)'), 'cell position math uses grid-gap calc');
  ok(html.includes('☁️'), 'cloud icon rendered');

  const blast = renderToStaticMarkup(
    <MutationOverlay
      overlays={[]}
      detonating={[
        { row: 1, col: 1 },
        { row: 1, col: 2 },
      ]}
      gridSize={5}
    />
  );
  ok((blast.match(/bomb-explosion/g)?.length ?? 0) === 2, 'blast renders per destroyed tile');
  ok(
    renderToStaticMarkup(<MutationOverlay overlays={[]} detonating={null} gridSize={5} />) === '',
    'nothing rendered when idle (no fog, no blast)'
  );
}

// ── Phase 7: Tile gravity fall + bomb arming (§7.8/§7.10) ─────────────────
section('Tile gravity + arming');
{
  const base = {
    color: TileColor.GREEN,
    selected: false,
    matched: false,
    fogged: false,
    frozen: false,
    isBomb: false,
    bombCountdown: 0,
    isGhost: false,
    justFallen: false,
    row: 4,
    col: 2,
    onTap: () => {},
    disabled: false,
    animState: 'fall-in' as const,
  };
  const falling = renderToStaticMarkup(
    <Tile
      {...base}
      fall={{ fromY: 'calc(-1 * 3 * (100% + var(--grid-gap)))', duration: 200, delay: 60 }}
    />
  );
  ok(falling.includes('has-fall'), 'has-fall class with gravity vars');
  ok(
    falling.includes('--fall-from-y') && falling.includes('--fall-duration') && falling.includes('200ms'),
    'fall CSS custom properties emitted'
  );
  const baseFall = renderToStaticMarkup(<Tile {...base} />);
  ok(!baseFall.includes('has-fall'), 'no has-fall without gravity data');

  const bomb3 = renderToStaticMarkup(<Tile {...base} isBomb bombCountdown={3} animState="idle" />);
  ok(bomb3.includes('tile-bomb-chip-warn') && !bomb3.includes('is-arming'), 'countdown 3 → amber chip, no pulse');
  const bomb2 = renderToStaticMarkup(<Tile {...base} isBomb bombCountdown={2} animState="idle" />);
  ok(bomb2.includes('is-arming') && !bomb2.includes('is-arming-deadly'), 'countdown 2 → arming pulse');
  const bomb1 = renderToStaticMarkup(<Tile {...base} isBomb bombCountdown={1} animState="idle" />);
  ok(bomb1.includes('is-arming-deadly') && bomb1.includes('tile-bomb-chip-deadly'), 'countdown 1 → deadly pulse + glow chip');
}

// ── Phase 7: Grid pass-through (peek/fall) ────────────────────────────────
section('Grid Phase 7 props');
{
  const game = new GameState(12345, new MutationRunner([]), {
    dayNumber: 1,
    seed: 12345,
    gridSize: 5,
    maxMoves: 15,
    activeMutations: [],
    isExtinction: false,
    voteOptions: ['fog', 'frozen', 'timebomb'],
    createdAt: 0,
  });
  const html = renderToStaticMarkup(
    <Grid
      board={game.board}
      animMap={{}}
      onSwapAttempt={() => {}}
      disabled={false}
      peekingKeys={['0,0']}
      fallMap={{
        '1,1': { fromY: 'calc(-1 * 2 * (100% + var(--grid-gap)))', duration: 150, delay: 30 },
      }}
    />
  );
  ok(html.includes('--fall-duration'), 'Grid forwards fall vars to the tile');
}

// ══════════════════════════════════════════════════════════════════════
// Phase 8 — Results / Leaderboard / Streak / Share
// ══════════════════════════════════════════════════════════════════════

// ── §8.2 pure helpers ────────────────────────────────────────────────────
section('Phase 8 — ordinal / rank emoji / percentile / tiers');
{
  ok(
    ordinalSuffix(1) === '1st' &&
      ordinalSuffix(2) === '2nd' &&
      ordinalSuffix(3) === '3rd' &&
      ordinalSuffix(4) === '4th' &&
      ordinalSuffix(11) === '11th' &&
      ordinalSuffix(12) === '12th' &&
      ordinalSuffix(13) === '13th' &&
      ordinalSuffix(21) === '21st' &&
      ordinalSuffix(111) === '111th',
    'ordinalSuffix edge cases'
  );
  ok(
    rankEmoji(1) === '🥇' &&
      rankEmoji(2) === '🥈' &&
      rankEmoji(3) === '🥉' &&
      rankEmoji(4) === '🏅' &&
      rankEmoji(10) === '🏅' &&
      rankEmoji(11) === '📊' &&
      rankEmoji(99) === '📊' &&
      rankEmoji(100) === '🌱',
    'rankEmoji table'
  );
  ok(topPercent(42, 1203) === 4, 'topPercent(42/1203) = 4');
  ok(topPercent(1, 1) === 1 && topPercent(5, 0) === 1, 'topPercent guards');
  ok(percentileOf(42, 1203) === 97, 'percentileOf(42/1203) = 97');
  ok(percentileOf(1, 1) === 0 && percentileOf(1, 0) === 0, 'percentile NaN guards');

  const cases: Array<[number, string]> = [
    [100, 'Solo'],
    [99, 'Apex'],
    [95, 'Apex'],
    [94, 'Elite'],
    [85, 'Elite'],
    [84, 'Sharp'],
    [70, 'Sharp'],
    [69, 'Solid'],
    [50, 'Solid'],
    [49, 'Learning'],
    [30, 'Learning'],
    [29, 'Rough'],
    [10, 'Rough'],
    [9, 'Novice'],
    [0, 'Novice'],
  ];
  ok(
    cases.every(([pct, name]) => tierForPercentile(pct).name === name),
    'all 8 tiers assign by percentile boundaries'
  );
  ok(
    tierForPercentile(97).message.includes('Top 4%') &&
      tierForPercentile(97).message.includes('bent to your will'),
    'Apex message uses literal Top (100−pct+1)% formula'
  );
  ok(formatCount(999) === '999' && formatCount(1234) === '1,234' && formatCount(12000) === '12.0k', 'formatCount');
}

// ── §8.1 useCountUp math ─────────────────────────────────────────────────
section('Phase 8 — count-up math');
{
  ok(countUpDuration(0) === 800 && countUpDuration(100) === 820, '800ms floor + formula');
  ok(countUpDuration(1000) === 1000, 'mid score → 800 + (score/100)*20');
  ok(countUpDuration(5000) === 1500, 'large score → 1500ms cap');
  ok(easeOutCubic(0) === 0 && easeOutCubic(1) === 1, 'ease-out-cubic endpoints');
  ok(Math.abs(easeOutCubic(0.5) - 0.875) < 1e-9, 'ease-out-cubic(0.5) = 0.875');
}

// ── Fixtures ─────────────────────────────────────────────────────────────
const dayConfigFx = (overrides?: Partial<DayConfig>): DayConfig => ({
  dayNumber: 42,
  seed: 12345,
  gridSize: 5,
  maxMoves: 15,
  activeMutations: ['fog', 'timebomb'],
  isExtinction: false,
  voteOptions: ['fog', 'frozen', 'timebomb'],
  createdAt: 0,
  ...overrides,
});

const breakdownFx = (total: number) => ({
  matchPoints: 800,
  comboBonus: 200,
  mutationBonus: 50,
  mutationPenalty: 100,
  movesBonus: 240,
  total,
});

const resultFx = (overrides?: Partial<GameResult>): GameResult => ({
  score: 1190,
  movesUsed: 10,
  movesRemaining: 5,
  matchesMade: 18,
  longestCombo: 3,
  rank: 42,
  totalPlayers: 1203,
  percentile: 97,
  scoreBreakdown: breakdownFx(1190),
  ...overrides,
});

const playerFx = (overrides?: Partial<PlayerState>): PlayerState => ({
  username: 'testplayer',
  streak: 6,
  lastPlayedDay: 42,
  totalGames: 12,
  bestScore: 2400,
  bestRank: 3,
  highestStreak: 8,
  hasPlayedToday: true,
  hasVotedToday: false,
  ...overrides,
});

// ── §8.1 Results render ──────────────────────────────────────────────────
section('Phase 8 — Results ceremony render');
{
  const html = renderToStaticMarkup(
    <Results
      result={resultFx()}
      playerState={playerFx()}
      dayConfig={dayConfigFx()}
      shareText="share-text"
      isReadOnly={false}
      activeMutations={[MUTATION_META.fog, MUTATION_META.frozen, MUTATION_META.timebomb]}
      userVotedFor={null}
      initialTallies={null}
      onVoteSuccess={() => {}}
      onLeaderboardPress={() => {}}
    />
  );
  ok(html.includes('results-overlay') && html.includes('results-panel'), 'overlay + panel present');
  ok(html.includes('1,190'), 'SSR count-up shows formatted final score (no RAF)');
  ok(html.includes('#42') && html.includes('1,203') && html.includes('Top 3%'), 'rank line: #42 of 1,203 • Top 3%');
  ok(html.includes('The board bent to your will.'), 'Apex tier message (percentile 97)');
  ok(html.includes('10 / 15') && html.includes('>18<') && html.includes('×3'), 'stat row values');
  ok(html.includes('Share Result'), 'share button label');
  ok(html.includes('Vote for tomorrow'), 'vote CTA shown when unvoted');
  ok(!html.includes('Vote counted'), 'no voted chip when unvoted');
  ok(html.includes('animation-delay:200ms') && html.includes('animation-delay:1600ms'), 'reveal timeline 200ms + 1600ms');
  ok(
    /class="breakdown-body"/.test(html) && !html.includes('breakdown-body is-open'),
    'breakdown accordion collapsed by default'
  );
  ok(html.includes('6 day streak') || html.includes('>6<'), 'streak rendered');
  ok(html.includes('See full leaderboard'), 'leaderboard preview expand link');

  // Voted state: CTA replaced.
  const voted = renderToStaticMarkup(
    <Results
      result={resultFx()}
      playerState={playerFx({ hasVotedToday: true })}
      dayConfig={dayConfigFx()}
      shareText="x"
      isReadOnly={false}
      activeMutations={[MUTATION_META.fog, MUTATION_META.frozen, MUTATION_META.timebomb]}
      userVotedFor={null}
      initialTallies={null}
      onVoteSuccess={() => {}}
      onLeaderboardPress={() => {}}
    />
  );
  ok(voted.includes('Vote counted') && !voted.includes('Vote for tomorrow'), 'voted → chip, no CTA');

  // Rank 1 banner + confetti.
  const rank1 = renderToStaticMarkup(
    <Results
      result={resultFx({ rank: 1, percentile: 100, scoreBreakdown: breakdownFx(1190) })}
      playerState={playerFx()}
      dayConfig={dayConfigFx()}
      shareText="x"
      isReadOnly={false}
      activeMutations={[MUTATION_META.fog, MUTATION_META.frozen, MUTATION_META.timebomb]}
      userVotedFor={null}
      initialTallies={null}
      onVoteSuccess={() => {}}
      onLeaderboardPress={() => {}}
    />
  );
  ok(rank1.includes('🥇 #1 TODAY'), 'rank 1 → gold banner');
  ok((rank1.match(/confetti-bit/g)?.length ?? 0) === 12, '12 confetti particles');
  ok(!rank1.includes('Top 0%'), 'no Top% line beside the banner');

  // Early player (<10) suppresses tier + Top%.
  const early = renderToStaticMarkup(
    <Results
      result={resultFx({ rank: 2, totalPlayers: 8, percentile: 75 })}
      playerState={playerFx()}
      dayConfig={dayConfigFx()}
      shareText="x"
      isReadOnly={false}
      activeMutations={[MUTATION_META.fog, MUTATION_META.frozen, MUTATION_META.timebomb]}
      userVotedFor={null}
      initialTallies={null}
      onVoteSuccess={() => {}}
      onLeaderboardPress={() => {}}
    />
  );
  ok(early.includes('Early player — 2 of 8 so far.'), 'early-player message');
  ok(!early.includes('Top '), 'no percentile line under 10 players');

  // Single player.
  const solo = renderToStaticMarkup(
    <Results
      result={resultFx({ rank: 1, totalPlayers: 1, percentile: 0 })}
      playerState={playerFx()}
      dayConfig={dayConfigFx()}
      shareText="x"
      isReadOnly={false}
      activeMutations={[MUTATION_META.fog, MUTATION_META.frozen, MUTATION_META.timebomb]}
      userVotedFor={null}
      initialTallies={null}
      onVoteSuccess={() => {}}
      onLeaderboardPress={() => {}}
    />
  );
  ok(solo.includes('First player today!'), 'totalPlayers 1 → First player message');
}

// ── §8.1 ScoreBreakdown ──────────────────────────────────────────────────
section('Phase 8 — ScoreBreakdown receipt');
{
  const html = renderToStaticMarkup(<ScoreBreakdown breakdown={breakdownFx(1190)} />);
  ok(html.includes('Match Points') && html.includes('+800'), 'match points row');
  ok(html.includes('breakdown-row-penalty') && html.includes('-100'), 'penalty row red-classed, negative');
  ok(html.includes('breakdown-row-bonus') && html.includes('+240'), 'bonus rows green-classed');
  ok(html.includes('breakdown-total') && html.includes('1190'), 'total row');
  ok(html.includes('aria-expanded="false"'), 'collapsed (aria-expanded false)');
}

// ── §8.5 Streak ──────────────────────────────────────────────────────────
section('Phase 8 — Streak chip + full modes');
{
  ok(renderToStaticMarkup(<StreakChip streak={0} />) === '', 'chip hidden at 0');
  const c1 = renderToStaticMarkup(<StreakChip streak={1} />);
  ok(c1.includes('🔥 1') && c1.includes('streak-chip-one') && c1.includes('keep it going'), 'chip grey at 1 + title');
  const c3 = renderToStaticMarkup(<StreakChip streak={3} />);
  ok(c3.includes('streak-chip-warm'), 'chip warm at 3');
  const c7 = renderToStaticMarkup(<StreakChip streak={7} />);
  ok(c7.includes('streak-chip-hot'), 'chip gradient at 7');

  const std = renderToStaticMarkup(<Streak streak={2} highestStreak={5} isReadOnly={false} />);
  ok(std.includes('>2<') && std.includes('day streak') && !std.includes('streak-active'), 'mode 1 standard strip');
  const act = renderToStaticMarkup(<Streak streak={9} highestStreak={9} isReadOnly={false} />);
  ok(act.includes('streak-active'), 'mode 2 active gradient at 9');

  const ms = renderToStaticMarkup(<Streak streak={7} highestStreak={7} isReadOnly={false} />);
  ok(ms.includes('7 DAY STREAK'), 'milestone title uppercase');
  ok(ms.includes('streak-milestone-badge') && ms.includes('One week.'), 'milestone badge + flavor');
  ok((ms.match(/streak-particle/g)?.length ?? 0) >= 8, '8 flame particles');

  const msRo = renderToStaticMarkup(<Streak streak={7} highestStreak={7} isReadOnly />);
  ok(!msRo.includes('7 DAY STREAK'), 'read-only revisit does NOT re-celebrate');

  const broken = renderToStaticMarkup(<Streak streak={0} highestStreak={25} isReadOnly />);
  ok(broken.includes('Streak reset') && broken.includes('25'), 'broken streak shows lifetime best');
  ok(broken.includes('Play tomorrow'), 'broken streak motivates return');
  ok(renderToStaticMarkup(<Streak streak={0} highestStreak={0} isReadOnly />) === '', 'new player: nothing');
}

// ── §8.3 Leaderboard ─────────────────────────────────────────────────────
section('Phase 8 — Leaderboard');
{
  const entries = Array.from({ length: 10 }, (_, i) => ({
    rank: i + 1,
    username: i === 0 ? 'driftmaster' : i === 1 ? 'redpanda42' : `player${i + 1}`,
    score: 2840 - i * 170,
    isCurrentPlayer: false,
  }));
  const playerEntry = { rank: 42, username: 'testplayer', score: 1840, isCurrentPlayer: true };

  const full = renderToStaticMarkup(
    <LeaderboardRows
      entries={entries}
      playerEntry={playerEntry}
      totalPlayers={1203}
      dayNumber={42}
      hasPlayed
      variant="full"
    />
  );
  ok((full.match(/class="lb-row/g)?.length ?? 0) === 11, '10 entries + YOU row');
  ok(full.includes('lb-gold') && full.includes('lb-silver') && full.includes('lb-bronze'), 'medal badges');
  ok(full.includes('lb-gap'), 'gap row when player outside top 10');
  ok(full.includes('YOU') && full.includes('lb-row-you'), 'player row highlighted + labelled YOU');
  ok(full.includes('Day'), 'header shows day');
  ok(full.includes('1,203'), 'totalPlayers comma-formatted');

  const longName = renderToStaticMarkup(
    <LeaderboardRows
      entries={[{ rank: 1, username: 'a_very_long_username_here', score: 100, isCurrentPlayer: false }]}
      playerEntry={null}
      totalPlayers={1}
      dayNumber={1}
      hasPlayed={false}
      variant="full"
    />
  );
  ok(longName.includes('a_very_long_usern…'), 'long username truncated with ellipsis');

  const preview = renderToStaticMarkup(
    <LeaderboardRows
      entries={entries}
      playerEntry={playerEntry}
      totalPlayers={1203}
      dayNumber={42}
      hasPlayed
      variant="preview"
    />
  );
  ok((preview.match(/class="lb-row/g)?.length ?? 0) === 4, 'preview = top 3 + player row');

  const loading = renderToStaticMarkup(
    <LeaderboardRows entries={[]} playerEntry={null} totalPlayers={0} dayNumber={5} hasPlayed={false} variant="full" loading />
  );
  ok(loading.includes('lb-skeleton') && loading.includes('data-loading'), 'skeleton while loading');

  const empty = renderToStaticMarkup(
    <LeaderboardRows entries={[]} playerEntry={null} totalPlayers={0} dayNumber={5} hasPlayed={false} variant="full" />
  );
  ok(empty.includes('Be the first to play Day 5!'), 'empty state prompt');
}

// ── §8.6 Share text ──────────────────────────────────────────────────────
section('Phase 8 — Share text');
{
  const move = (valid: boolean, matched: boolean): MoveRecord => ({
    moveNumber: 1,
    pos1: { row: 0, col: 0 },
    pos2: { row: 0, col: 1 },
    valid,
    matchesFound: matched
      ? [
          [
            {
              positions: [
                { row: 0, col: 0 },
                { row: 0, col: 1 },
                { row: 0, col: 2 },
              ],
              color: TileColor.RED,
              length: 3,
              isCombo: false,
              isVertical: false,
            },
          ],
        ]
      : [],
    scoreGained: matched ? 100 : 0,
    boardBefore: { size: 5, tiles: Array.from({ length: 5 }, () => Array(5).fill(null)) },
    boardAfter: { size: 5, tiles: Array.from({ length: 5 }, () => Array(5).fill(null)) },
    ...(valid ? {} : { reason: 'frozen' }),
  });

  const history: MoveRecord[] = [
    move(true, true),
    move(true, false),
    move(false, false),
    move(true, true),
    move(true, true),
    move(true, true),
  ];
  const metas = ['fog', 'timebomb'].map((id) => MUTATION_META[id as MutationId]);

  const text = generateShareText({
    result: resultFx({ rank: 17, totalPlayers: 1203, percentile: 99 }),
    playerState: playerFx({ streak: 6 }),
    dayNumber: 42,
    activeMutations: metas,
    moveHistory: history,
    maxMoves: 15,
    postUrl: 'https://www.reddit.com/comments/abc123',
    fallbackLink: 'r/drift_v2_dev2',
  });
  ok(text.startsWith('🧬 DRIFT Day 42 — 1190pts (📊 #17)'), 'headline + table rank emoji (11–99 → 📊)');
  ok(text.includes('Top 2%') && text.includes('🔥6 day streak'), 'secondary line: rank-based Top% + streak');
  ok(text.includes(`Mutations: ${MUTATION_META.fog.emoji} ${MUTATION_META.timebomb.emoji}`), 'mutation emoji line');
  const gridLines = text.split('\n').filter((l) => /^[🟩⬛⬜]{5}$/u.test(l));
  ok(gridLines.length === 3, 'move grid = 3 rows of 5');
  ok(gridLines[0] === '🟩⬛⬛🟩🟩', 'grid cells: match/no-match/invalid mapping');
  ok(text.includes('⬜⬜⬜'), 'unused moves are ⬜');
  ok(text.includes('→ https://www.reddit.com/comments/abc123'), 'closing line with postUrl');
  ok(text.length <= 280, `under SHARE_MAX_LENGTH (got ${text.length})`);

  // Zero streak → no streak line; <5 players → no percentile line.
  const noStreak = generateShareText({
    result: resultFx({ rank: 3, totalPlayers: 4, percentile: 25 }),
    playerState: playerFx({ streak: 0 }),
    dayNumber: 1,
    activeMutations: [],
    moveHistory: null,
    maxMoves: 15,
    postUrl: '',
    fallbackLink: 'r/drift_v2_dev2',
  });
  ok(!noStreak.includes('streak'), 'streak 0 omitted');
  ok(!noStreak.includes('Top '), 'percentile omitted below 5 players');
  ok(noStreak.includes('Mutations: none (Day 1)'), 'no mutations → none (Day 1)');
  ok(!noStreak.includes('🟩') && !noStreak.includes('⬜'), 'null history → no move grid');
  ok(noStreak.includes('r/drift_v2_dev2'), 'subreddit fallback link');

  // Extreme: rank 1000 of 10000, 7 mutations, 50 streak, day 100, full grid.
  const seven = ['fog', 'gravity', 'contagion', 'timebomb', 'mirror', 'vortex', 'frozen'].map(
    (id) => MUTATION_META[id as MutationId]
  );
  const fullHistory: MoveRecord[] = Array.from({ length: 15 }, (_, i) => move(i % 4 !== 3, i % 3 !== 2));
  const extreme = generateShareText({
    result: resultFx({ rank: 1000, totalPlayers: 10000, percentile: 90 }),
    playerState: playerFx({ streak: 50 }),
    dayNumber: 100,
    activeMutations: seven,
    moveHistory: fullHistory,
    maxMoves: 15,
    postUrl: 'https://www.reddit.com/r/a_rather_long_subreddit_name/comments/abcdefghij/some_long_slug_here',
    fallbackLink: 'r/drift_v2_dev2',
  });
  ok(extreme.length <= 280, `extreme case ≤280 (got ${extreme.length})`);
  ok(extreme.startsWith('🧬 DRIFT Day 100 — 1190pts'), 'extreme keeps headline intact');
}

// ── Summary ──────────────────────────────────────────────────────────────
// ── Phase 9 — Voting system (§9.2–9.5) ────────────────────────────────
section('Phase 9 — tally math (§9.3)');
{
  const v = computeTallyViews({ fog: 3, frozen: 1, timebomb: 1 }, ['fog', 'frozen', 'timebomb']);
  ok(v.total === 5, 'total = sum of counts');
  ok(v.views.fog?.percentage === 60 && v.views.frozen?.percentage === 20, '60.0 / 20.0 split');
  ok(v.winnerId === 'fog' && !v.tied, 'leader identified');
  const tie = computeTallyViews({ fog: 1, frozen: 1, timebomb: 1 }, ['fog', 'frozen', 'timebomb']);
  ok(tie.tied && tie.winnerId === 'fog', 'three-way tie → tied flag (badge suppressed client-side)');
  const zero = computeTallyViews({}, ['fog', 'frozen', 'timebomb']);
  ok(zero.total === 0 && zero.views.fog?.percentage === 0 && !zero.tied, 'total 0 → 0.0%, no tie');
  const two = computeTallyViews({ fog: 2, frozen: 2, timebomb: 0 }, ['fog', 'frozen', 'timebomb']);
  ok(!two.tied && two.winnerId === 'fog', 'two-way lead keeps server-parity winner');
}

section('Phase 9 — vote states (§9.2)');
{
  // LOCKED_NO_PLAY
  const locked = renderToStaticMarkup(
    <MutationVote
      dayConfig={dayConfigFx()}
      activeMutations={[MUTATION_META.fog]}
      hasPlayedToday={false}
      hasVotedToday={false}
      userVotedFor={null}
      initialTallies={null}
      onVoteSuccess={() => {}}
      isExtinction={false}
    />
  );
  ok(locked.includes('Complete today') && locked.includes('unlock voting'), 'locked copy');
  ok(locked.includes('data-vote-state="LOCKED_NO_PLAY"'), 'locked state attr');
  ok(!locked.includes('vote-bar'), 'no bars pre-vote');

  // PENDING (played, unvoted)
  const pending = renderToStaticMarkup(
    <MutationVote
      dayConfig={dayConfigFx({ dayNumber: 1, voteOptions: ['gravity', 'contagion', 'mirror'] })}
      activeMutations={[MUTATION_META.fog]}
      hasPlayedToday
      hasVotedToday={false}
      userVotedFor={null}
      initialTallies={null}
      onVoteSuccess={() => {}}
      isExtinction={false}
    />
  );
  ok(pending.includes('data-vote-state="PENDING"'), 'pending state attr');
  ok(pending.includes('Vote for Day 2'), 'header = Vote for Day {N+1}');
  ok(!pending.includes('vote-bar'), 'counts invisible before voting (anchoring guard)');
  ok((pending.match(/vote-card /g) || []).length === 3, 'three option cards');
  ok(pending.includes('Live now:'), 'active-mutation context line');

  // ALREADY_VOTED with a snapshot — bars instant, no reveal class
  const voted = renderToStaticMarkup(
    <MutationVote
      dayConfig={dayConfigFx()}
      activeMutations={[MUTATION_META.fog]}
      hasPlayedToday
      hasVotedToday
      userVotedFor="fog"
      initialTallies={{ fog: 7, frozen: 4, timebomb: 1 }}
      onVoteSuccess={() => {}}
      isExtinction={false}
    />
  );
  ok(voted.includes('data-vote-state="ALREADY_VOTED"'), 'already-voted state attr');
  ok(voted.includes('You voted earlier today'), 'already banner');
  ok(voted.includes('vote-bar') && !voted.includes('is-revealing'), 'bars present, no reveal animation on return visit');
  ok(
    [0, 100, 200].every((d) =>
      renderToStaticMarkup(
        <VoteBar voteCount={1} percentage={33.3} isWinning={false} color="#5B8DEF" delayMs={d} animate isExtinction={false} tied={false} />
      ).includes(`animation-delay:${d}ms`)
    ),
    'staggered delays 0/100/200 (inline)'
  );
  ok(voted.includes('animation-delay:0ms'), 'return visit renders without reveal delay');
  ok(voted.includes('✓ Your vote'), 'your-vote badge');
  ok((voted.match(/vote-card-voted/g) || []).length === 1, 'exactly one highlighted card');
  ok((voted.match(/vote-card-dimmed/g) || []).length === 2, 'other cards receded');
  ok(voted.includes('vote-card-badge-lead') === false || !/vote-card-badge-lead/.test(voted), 'no second badge on chosen card');
  ok(voted.includes('58.3%'), 'percentage 1dp from count/total (7/12)');
  ok(voted.includes('Refresh tallies'), 'manual refresh control');
  ok(voted.includes('players have voted today'), 'total-votes line');

  // Returning voter missing userVotedFor → graceful fallback message
  const checking = renderToStaticMarkup(
    <MutationVote
      dayConfig={dayConfigFx()}
      activeMutations={[MUTATION_META.fog]}
      hasPlayedToday
      hasVotedToday
      userVotedFor={null}
      initialTallies={null}
      onVoteSuccess={() => {}}
      isExtinction={false}
    />
  );
  ok(checking.includes('checking your selection'), 'missing userVotedFor degrades gracefully');
}

section('Phase 9 — VoteCard / VoteBar / Extinction (§9.2/9.4)');
{
  const base = {
    option: { id: 'fog' as MutationId, emoji: '🌫️', name: 'Fog of War', description: 'Board dims', difficulty: 1 },
    isExtinction: false,
    showBar: true,
    bar: { voteCount: 3, percentage: 60, isWinning: true },
    isUserChoice: false,
    isLeading: false,
    barDelayMs: 0,
    animateBar: true,
    tied: false,
    onOpen: () => {},
    onCancel: () => {},
    onConfirm: () => {},
  };

  // Inline confirmation inside the card (not a modal)
  const confirming = renderToStaticMarkup(<VoteCard {...base} phase="confirming" />);
  ok(confirming.includes('Vote for Fog of War?'), 'inline confirm question');
  ok(confirming.includes('Cancel') && confirming.includes('Confirm Vote'), 'cancel + confirm controls');
  ok(confirming.includes('vote-confirm'), 'confirm block inside the card');

  // Submitting keeps the confirm + spinner
  const submitting = renderToStaticMarkup(<VoteCard {...base} phase="submitting" />);
  ok(submitting.includes('vote-spinner'), 'spinner while submitting');

  // Voted card styling
  const chosen = renderToStaticMarkup(<VoteCard {...base} phase="voted" isUserChoice />);
  ok(chosen.includes('vote-card-voted'), 'voted class');
  ok(chosen.includes('✓ Your vote'), 'yours badge');
  const lead = renderToStaticMarkup(<VoteCard {...base} phase="dimmed" isLeading />);
  ok(lead.includes('▲ Leading'), 'leading badge for non-chosen leader');

  // Bars: hidden visibility via CSS only — markup exists when shown
  const bar = renderToStaticMarkup(
    <VoteBar voteCount={3} percentage={60} isWinning color="#5B8DEF" delayMs={200} animate isExtinction={false} tied={false} />
  );
  ok(bar.includes('vote-bar-fill is-revealing') && bar.includes('animation-delay:200ms'), 'bar reveal class + delay');
  ok(bar.includes('60.0%') && bar.includes('vote-bar-pct'), 'pct label with 1 decimal');
  ok(bar.includes('🏆'), 'leading trophy');
  const lowBar = renderToStaticMarkup(
    <VoteBar voteCount={1} percentage={5} isWinning={false} color="#5B8DEF" delayMs={0} animate={false} isExtinction={false} tied={false} />
  );
  ok(!lowBar.includes('vote-bar-count'), 'count hidden under ~15%');
  ok(lowBar.includes('5.0%'), 'still shows percentage');
  const tiedBar = renderToStaticMarkup(
    <VoteBar voteCount={2} percentage={33.3} isWinning color="#5B8DEF" delayMs={0} animate isExtinction={false} tied
    />
  );
  ok(!tiedBar.includes('🏆'), 'tie suppresses trophy');

  // Extinction variant
  const ext = renderToStaticMarkup(
    <MutationVote
      dayConfig={dayConfigFx({ dayNumber: 7, isExtinction: true, voteOptions: ['fog', 'gravity', 'contagion'] })}
      activeMutations={[MUTATION_META.fog, MUTATION_META.gravity, MUTATION_META.contagion]}
      hasPlayedToday
      hasVotedToday
      userVotedFor="gravity"
      initialTallies={{ fog: 2, gravity: 5, contagion: 1 }}
      onVoteSuccess={() => {}}
      isExtinction
    />
  );
  ok(ext.includes('Extinction Event — Day 7'), 'extinction section header');
  ok(ext.includes('EXTINCTION EVENT') && ext.includes('💀 🧬 💀'), 'ExtinctionHeader banner');
  ok(ext.includes('One mutation will be erased from DRIFT forever'), 'extinction subheader');
  ok(ext.includes('🗑️') && ext.includes('Fog of War'), 'extinction card = 🗑️ + name');
  ok(ext.includes('— Remove this mutation?'), 'extinction desc suffix');
  ok(!ext.includes('difficulty'), 'difficulty hidden on extinction');
  ok(ext.includes('vote-card-extinction'), 'danger-red card class');
  const extHeader = renderToStaticMarkup(<ExtinctionHeader dayNumber={7} />);
  ok(extHeader.includes('EXTINCTION EVENT'), 'header component standalone');
  ok(ext.includes('vote-card-voted'), 'extinction chosen card highlighted');
}


// ── Phase 11 — personality layer ────────────────────────────────────────
section('Phase 11 — DNA strand (11.1 / 11.2)');
{
  // Self-fetching wrapper renders its loading state under SSR (effects
  // never run) — that IS the skeleton checklist item.
  const skel = renderToStaticMarkup(<DNAStrand />);
  ok(skel.includes('data-dna-state="loading"'), 'wrapper starts loading');
  ok((skel.match(/dna-skel-circle/g) || []).length === 5, '5 skeleton circles');
  ok(skel.includes('dna-skel-line'), 'skeleton connector bars');

  const nodes: DNANode[] = [
    { day: 1, mutationId: 'fog', action: 'added', emoji: '🌫️', name: 'Fog of War', voteCount: 3, totalVotes: 5 },
    { day: 2, mutationId: 'gravity', action: 'added', emoji: '⬇️', name: 'Gravity', voteCount: 2, totalVotes: 4 },
    { day: 7, mutationId: 'ghost', action: 'removed', emoji: '👻', name: 'Ghost', voteCount: 4, totalVotes: 6 },
  ];
  const ready = renderToStaticMarkup(
    <DNAStrandView history={nodes} currentDay={7} isLoading={false} isError={false} onRetry={() => {}} />
  );
  ok(ready.includes('data-dna-state="ready"'), 'ready state');
  ok(ready.includes('Day 1') && ready.includes('Day 7'), 'Day labels above nodes');
  ok(ready.includes('Fog of War') && ready.includes('Ghost'), 'name labels below');
  ok((ready.match(/class="dna-node[ "]/g) || []).length === 3, 'three nodes');
  ok(ready.includes('dna-x'), '✕ badge on removed node');
  ok((ready.match(/dna-node-today/g) || []).length === 1, 'exactly one today highlight');
  const todayTail = ready.slice(ready.indexOf('dna-node-today'));
  ok(
    ready.includes('dna-node-today') && todayTail.includes('Day 7') && !todayTail.includes('Day 1'),
    'today = rightmost node (day 7)'
  );
  const paths = ready.match(/<path /g) ?? [];
  ok(paths.length === 4, '2 helix strands × 2 connectors');
  ok(ready.includes('C 24 8') && ready.includes('C 24 40'), 'cubic beziers arc up + down');
  ok((ready.match(/<line /g) ?? []).length === 6, '3 rungs × 2 connectors');

  const many: DNANode[] = Array.from({ length: 45 }, (_, i) => ({
    day: i + 1,
    mutationId: 'fog',
    action: 'added',
    emoji: '🌫️',
    name: `Fog ${i + 1}`,
    voteCount: 1,
    totalVotes: 2,
  }));
  const clipped = renderToStaticMarkup(
    <DNAStrandView history={many} currentDay={45} isLoading={false} isError={false} onRetry={() => {}} />
  );
  ok(clipped.includes('Showing last 30 days of history'), 'clip note for >30');
  ok((clipped.match(/class="dna-node[ "]/g) || []).length === 30, 'sliced to last 30');
  ok(clipped.includes('Day 45<') && !clipped.includes('Day 15<'), 'window is days 16–45');

  const empty = renderToStaticMarkup(
    <DNAStrandView history={[]} currentDay={1} isLoading={false} isError={false} onRetry={() => {}} />
  );
  ok(empty.includes('No mutations yet. Vote after your first game.'), 'empty state copy');
  const err = renderToStaticMarkup(
    <DNAStrandView history={[]} currentDay={1} isLoading={false} isError onRetry={() => {}} />
  );
  ok(err.includes('Could not load mutation history.') && err.includes('Retry'), 'error state + retry');
}

section('Phase 11 — Tutorial (11.3 / 11.4)');
{
  const t = renderToStaticMarkup(<Tutorial onComplete={() => {}} />);
  ok(t.includes('Welcome to DRIFT'), 'screen 1 headline');
  ok(t.includes('Different laws of physics every day'), 'screen 1 body');
  ok((t.match(/class="tut-dot[ "]|class="tut-dot tut-dot-active"/g) || []).length === 3, 'three progress dots');
  ok(t.includes('tut-dot-active'), 'dot 1 active on mount');
  ok(t.includes('tut-skip'), 'Skip button on screen 1');
  ok(t.includes('Next →'), 'Next CTA on screens 1–2');
  ok(t.includes('tut-grid'), 'grid illustration on screen 1');
  ok(
    ['#E8513A', '#4A90D9', '#52B788', '#F0C040', '#9B72CF'].every((c) => t.includes(c)),
    'illustration uses real tile colors'
  );

  ok(TUTORIAL_SCREENS.length === 3, 'three screens of copy');
  ok(TUTORIAL_SCREENS[1]?.headline === 'Match 3 or more tiles', 'screen 2 headline');
  ok(TUTORIAL_SCREENS[1]?.body.includes('15 moves') === true, 'screen 2 body');
  ok(TUTORIAL_SCREENS[2]?.cta === 'Start Playing', 'screen 3 CTA label');
  ok(TUTORIAL_SCREENS[2]?.body.includes('Every 7th day') === true, 'screen 3 body');
  ok(TUTORIAL_SCREENS[0]?.headline === 'Welcome to DRIFT', 'screen 1 copy locked');

  const match = renderToStaticMarkup(<TutorialMatchIllustration />);
  ok(match.includes('+100'), 'score pop preview');
  ok((match.match(/tut-tile-glow/g) || []).length === 3, 'three green match tiles');
  const votes = renderToStaticMarkup(<TutorialVoteIllustration />);
  ok(
    votes.includes('Fog of War') && votes.includes('Time Bomb') && votes.includes('Gravity'),
    'three mini vote cards'
  );
  ok(votes.includes('tut-vote-winning'), 'middle card highlighted as winning');
  ok(
    votes.includes('width:40%') && votes.includes('width:35%') && votes.includes('width:25%'),
    '40/35/25 bar widths'
  );
}

section('Phase 11 — mutation tooltips (11.5)');
{
  ok(Object.keys(MUTATION_TOOLTIPS).length === 8, 'all 8 mutations documented');
  ok(
    MUTATION_TOOLTIPS.fog.blurb === '3 tiles are hidden. Tap to peek for 1 second.',
    'fog blurb exact'
  );
  ok(MUTATION_TOOLTIPS.timebomb.difficulty === 'Brutal', 'timebomb = Brutal');
  ok(MUTATION_TOOLTIPS.gravity.difficulty === 'Easy', 'gravity = Easy');
  ok(MUTATION_TOOLTIPS.ghost.tip.includes('suspect the ghost'), 'ghost tip exact-ish');
  ok(TOOLTIP_DIFFICULTY_COLORS.Brutal === '#9B72CF', 'brutal badge color');
  ok(TOOLTIP_DIFFICULTY_COLORS.Easy === '#52B788', 'easy badge color');

  const card = renderToStaticMarkup(<MutationTooltipCard id="gravity" />);
  ok(card.includes('Gravity') && card.includes('Tiles fall downward'), 'tooltip body');
  ok(card.includes('💡'), 'tip line with bulb');
  ok(card.includes('#52B788'), 'difficulty badge colored by tier');

  const metas = (['fog', 'gravity'] as MutationId[]).map((id) => MUTATION_META[id]);
  const h = renderToStaticMarkup(
    <Header
      dayNumber={3}
      activeMutations={metas}
      isExtinction={false}
      streakCount={2}
      newMutationId="gravity"
    />
  );
  ok(!h.includes('mutation-tooltip'), 'tooltip closed on mount');
  ok(h.includes('data-pill-anchor'), 'pills wrapped in tappable anchors');
  ok(h.includes('pill-new') && h.includes('✨'), 'NEW badge on today\'s mutation pill');
}

section('Phase 11 — MutationIntro (11.6)');
{
  const active = [
    { id: 'fog' as MutationId, emoji: '🌫️', name: 'Fog of War', difficulty: 2 },
    { id: 'gravity' as MutationId, emoji: '⬇️', name: 'Gravity', difficulty: 1 },
  ];
  const ordered = orderIntroCards(active, 'gravity');
  ok(ordered[0]?.id === 'gravity' && ordered.length === 2, 'NEW mutation ordered first');
  ok(orderIntroCards(active, null)[0]?.id === 'fog', 'no NEW → active order kept');
  ok(orderIntroCards(active, 'ghost')[0]?.id === 'fog', 'unknown NEW id → unchanged');

  const intro = renderToStaticMarkup(
    <MutationIntro activeMutations={active} newMutationId="gravity" onComplete={() => {}} />
  );
  ok(intro.includes('intro-title'), 'Today\'s Mutations title');
  const gi = intro.indexOf('Gravity');
  const fi = intro.indexOf('Fog of War');
  ok(gi !== -1 && fi !== -1 && gi < fi, 'NEW card renders before the rest');
  ok(intro.includes('intro-card-new') && intro.includes('✨ NEW'), 'NEW badge + emphasis class');
  ok(intro.includes('Tap to skip'), 'tap-to-skip prompt');
  ok(
    intro.includes('animation-delay:400ms') && intro.includes('animation-delay:550ms'),
    'cards staggered 150ms (400 / 550)'
  );
  ok(intro.includes('Easy') && intro.includes('Medium'), 'difficulty labels on cards');
}

console.log('\n══════════════════════════════════════════════════════════');
console.log(`RESULT: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  // Thrown (not process.exit) — client tsconfig has no node types.
  throw new Error('UI VERIFY FAILED');
}
console.log('ALL CHECKS PASSED — Phase 11 UI suite green ✓');
