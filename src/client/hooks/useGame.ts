/**
 * DRIFT — useGame (Phase 6 §6.5, reworked in Phase 7 §7.4)
 * ===========================================================
 * The animation pipeline. The engine computes the whole move instantly
 * and records every intermediate board as `MoveStep`s (Phase 7) — this
 * hook REPLAYS those steps with timed waits (swap 200 / clear 300 /
 * fill 150, cascading). Phase 6's rng-clone reconstruction is gone:
 * mutations (Contagion, Gravity, TimeBomb) alter boards mid-pipeline and
 * only the engine can produce authoritative intermediates.
 *
 * Phase 7 additions:
 *  - MutationRunner built from dayConfig.activeMutations (id list),
 *    stored in a ref alongside the GameState
 *  - overlayDefinitions re-synced after every step (getOverlays(board),
 *    fog def enriched with the client-only peeking state)
 *  - peekTile(): fogged-tap → 1000ms peek (reveal 150 / visible 700 /
 *    conceal 150 — removal at ANIM_FOG_REVEAL_MS − 150)
 *  - gravity fallMap (per-tile CSS vars: distance/duration/stagger)
 *  - detonation: shake + explosion window + red −100 popup
 *
 * Safety rules (all still enforced): engine in a ref created in a layout
 * effect; engine calls only in handlers/async continuations; every
 * timeout registered in timeoutsRef → cleared on unmount; game-over
 * callback ref-mediated; prefers-reduced-motion collapses to one update.
 */
import { useCallback, useEffect, useLayoutEffect, useReducer, useRef } from 'react';
import type { Board, DayConfig, GameResult, OverlayDefinition, Position } from '@shared/types';
import { GameState } from '../engine/GameEngine';
import type { MoveAttemptResult, MoveRecord, MoveStep } from '../engine/GameEngine';
import { MutationRunner } from '../engine/MutationRunner';
import { ANIM_FOG_REVEAL_MS } from '@shared/constants';

// ---------------------------------------------------------------------------
// Animation state
// ---------------------------------------------------------------------------

/** Tile animation states (§6.1 union + 'tick' bomb ripple, Phase 7). */
export type AnimState =
  | 'idle'
  | 'selected'
  | 'swap-out'
  | 'swap-in'
  | 'match-explode'
  | 'fall-in'
  | 'spawn'
  | 'tick';

/** Per-cell animation instructions: key = `${row},${col}`. */
export type AnimationMap = Record<string, AnimState>;

/** Gravity fall instructions per cell (computed from engine FallData). */
export interface FallVars {
  /** CSS transform start offset (negative = above current position). */
  fromY: string;
  /** Total animation duration incl. landing bounce (ms). */
  duration: number;
  /** Column stagger delay (ms) — waterfall effect. */
  delay: number;
}

export interface ScorePopup {
  id: number;
  /** Positive = gain (green/white), negative = penalty (red, −100 bomb). */
  amount: number;
  position: Position;
}

/** Snapshot = the entire client game state. Reducer-only after INIT. */
export interface GameSnapshot {
  board: GameState['board'];
  score: number;
  movesRemaining: number;
  isGameOver: boolean;
  gameOverReason: GameState['gameOverReason'];
  /** Drives the Grid `disabled` prop (cascade, invalid, game over). */
  gridDisabled: boolean;
  animMap: AnimationMap;
  /** Gravity-only per-tile fall vars (empty for base fill). */
  fallMap: Record<string, FallVars>;
  /** 0 = no chip; otherwise ×N during a cascade. */
  combo: number;
  scorePopups: ScorePopup[];
  /** Running-tally display {from, to} during the freeze/tally phase. */
  tally: { from: number; to: number } | null;
  /** No-valid-moves scan wave. */
  scanning: boolean;
  /** Keys flashing the frozen-denied red border. */
  denied: Record<string, true>;
  /** MutationOverlay definitions, re-synced after every pipeline step. */
  overlayDefinitions: OverlayDefinition[];
  /** Fog tiles currently peeked ("row,col") — client-only, 1000ms windows. */
  peekingKeys: string[];
  /** Bomb-detonation positions while the 350ms blast plays. */
  detonating: Position[] | null;
  /** Screen shake during detonation (§7.10). */
  shaking: boolean;
}

type GameAction =
  | {
      type: 'INIT';
      payload: { board: GameSnapshot['board']; score: number; movesRemaining: number };
    }
  | {
      type: 'MOVE_COMPLETE';
      payload: {
        board: GameSnapshot['board'];
        score: number;
        movesRemaining: number;
        isGameOver: boolean;
        gameOverReason: GameState['gameOverReason'];
      };
    }
  | {
      type: 'BOARD_INTERMEDIATE';
      payload: {
        board: GameSnapshot['board'];
        animMap: AnimationMap;
        fallMap?: Record<string, FallVars>;
      };
    }
  | { type: 'ANIM'; payload: AnimationMap }
  | { type: 'GRID_LOCK' }
  | { type: 'GRID_UNLOCK' }
  | { type: 'GAME_OVER' }
  | { type: 'COMBO'; payload: number }
  | { type: 'POPUP_ADD'; payload: ScorePopup }
  | { type: 'POPUP_REMOVE'; payload: number }
  | { type: 'TALLY'; payload: { from: number; to: number } | null }
  | { type: 'SCAN'; payload: boolean }
  | { type: 'DENIED'; payload: Record<string, true> }
  | { type: 'OVERLAYS'; payload: OverlayDefinition[] }
  | { type: 'PEEK_ADD'; payload: string }
  | { type: 'PEEK_REMOVE'; payload: string }
  | { type: 'DETONATE'; payload: Position[] | null };

const emptySnapshot = (size: number, maxMoves: number): GameSnapshot => ({
  board: { size, tiles: Array.from({ length: size }, () => Array(size).fill(null)) },
  score: 0,
  movesRemaining: maxMoves,
  isGameOver: false,
  gameOverReason: null,
  gridDisabled: false,
  animMap: {},
  fallMap: {},
  combo: 0,
  scorePopups: [],
  tally: null,
  scanning: false,
  denied: {},
  overlayDefinitions: [],
  peekingKeys: [],
  detonating: null,
  shaking: false,
});

function reducer(state: GameSnapshot, action: GameAction): GameSnapshot {
  switch (action.type) {
    case 'INIT':
      return {
        ...emptySnapshot(state.board.size, state.movesRemaining),
        board: action.payload.board,
        score: action.payload.score,
        movesRemaining: action.payload.movesRemaining,
      };
    case 'MOVE_COMPLETE':
      return {
        ...state,
        board: action.payload.board,
        score: action.payload.score,
        movesRemaining: action.payload.movesRemaining,
        isGameOver: action.payload.isGameOver,
        gameOverReason: action.payload.gameOverReason,
        animMap: {},
        fallMap: {},
        combo: 0,
        denied: {},
        detonating: null,
        shaking: false,
      };
    case 'BOARD_INTERMEDIATE':
      return {
        ...state,
        board: action.payload.board,
        animMap: action.payload.animMap,
        fallMap: action.payload.fallMap ?? {},
      };
    case 'ANIM':
      return { ...state, animMap: action.payload };
    case 'GRID_LOCK':
      return { ...state, gridDisabled: true };
    case 'GRID_UNLOCK':
      return { ...state, gridDisabled: false };
    case 'GAME_OVER':
      return { ...state, isGameOver: true, gridDisabled: true, animMap: {}, combo: 0 };
    case 'COMBO':
      return { ...state, combo: action.payload };
    case 'POPUP_ADD':
      return { ...state, scorePopups: [...state.scorePopups, action.payload] };
    case 'POPUP_REMOVE':
      return { ...state, scorePopups: state.scorePopups.filter((p) => p.id !== action.payload) };
    case 'TALLY':
      return { ...state, tally: action.payload };
    case 'SCAN':
      return { ...state, scanning: action.payload };
    case 'DENIED':
      return { ...state, denied: action.payload };
    case 'OVERLAYS':
      return { ...state, overlayDefinitions: action.payload };
    case 'PEEK_ADD':
      return { ...state, peekingKeys: [...state.peekingKeys, action.payload] };
    case 'PEEK_REMOVE':
      return { ...state, peekingKeys: state.peekingKeys.filter((k) => k !== action.payload) };
    case 'DETONATE':
      return {
        ...state,
        detonating: action.payload,
        shaking: action.payload !== null,
      };
  }
}

// ---------------------------------------------------------------------------
// Timings (§6.5 + Phase 7 additions) — referenced from the runbook.
// ---------------------------------------------------------------------------

export const TIMINGS = {
  SWAP: 200,
  SNAP: 150,
  CLEAR: 300,
  FILL: 150,
  DENIED: 300,
  SCAN: 400,
  FREEZE: 800,
  TALLY: 600,
  POPUP: 800,
  /** Phase 7: bomb blast window (§7.10 frames 0–350ms). */
  DETONATE: 350,
  /** Phase 7: countdown tick ripple (§7.10 "Tick at Move End", 500ms). */
  TICK: 500,
  /** Phase 7: fog reveal — conceal starts at 850 so it ends at 1000. */
  FOG_VISIBLE: ANIM_FOG_REVEAL_MS - 150,
} as const;

/** Gravity fall curve (§7.8): duration = BASE + (rows − 1) × PER_ROW. */
export const GRAVITY = {
  BASE_FALL_MS: 100,
  PER_ROW_MS: 50,
  COLUMN_STAGGER_MS: 30,
} as const;

const cellKey = (pos: Position): string => `${pos.row},${pos.col}`;

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export interface UseGameApi {
  snapshot: GameSnapshot;
  makeMove: (pos1: Position, pos2: Position) => void;
  /** Fogged-tap entry point (§7.4) — peek, NOT swap selection. */
  peekTile: (row: number, col: number) => void;
}

export function useGame(
  dayConfig: DayConfig,
  onGameOver: (result: GameResult, history: MoveRecord[]) => void
): UseGameApi {
  const [snapshot, dispatch] = useReducer(
    reducer,
    dayConfig.gridSize,
    (size: number) => emptySnapshot(size, dayConfig.maxMoves)
  );

  const gameStateRef = useRef<GameState | null>(null);
  const runnerRef = useRef<MutationRunner | null>(null);
  const timeoutsRef = useRef<number[]>([]);
  const lockedRef = useRef(false);
  const popupIdRef = useRef(0);
  const onGameOverRef = useRef(onGameOver);
  const boardRef = useRef(snapshot.board);
  const peekingRef = useRef<string[]>([]);

  // Latest-state mirrors for the async pipeline (refs, never read in render).
  useEffect(() => {
    boardRef.current = snapshot.board;
  }, [snapshot.board]);
  useEffect(() => {
    peekingRef.current = snapshot.peekingKeys;
  }, [snapshot.peekingKeys]);
  useEffect(() => {
    onGameOverRef.current = onGameOver;
  }, [onGameOver]);

  const registerTimeout = useCallback((fn: () => void, ms: number): void => {
    const id = window.setTimeout(() => {
      timeoutsRef.current = timeoutsRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timeoutsRef.current.push(id);
  }, []);

  const wait = useCallback(
    (ms: number) =>
      new Promise<void>((resolve) => {
        registerTimeout(resolve, ms);
      }),
    [registerTimeout]
  );

  const reducedMotion = useCallback(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    []
  );

  const addPopup = useCallback(
    (amount: number, at: Position): void => {
      popupIdRef.current += 1;
      const id = popupIdRef.current;
      dispatch({ type: 'POPUP_ADD', payload: { id, amount, position: at } });
      registerTimeout(() => dispatch({ type: 'POPUP_REMOVE', payload: id }), TIMINGS.POPUP);
    },
    [registerTimeout]
  );

  /** §7.4: overlays re-synced after every pipeline step. Fog's def is
   *  enriched with the client-only peeking state (the runner can't know it). */
  const syncOverlays = useCallback((board: Board): void => {
    const defs = runnerRef.current?.getOverlays(board) ?? [];
    const enriched = defs.map((d) =>
      d.mutationId === 'fog'
        ? { ...d, data: { ...d.data, peekingPositions: [...peekingRef.current] } }
        : d
    );
    dispatch({ type: 'OVERLAYS', payload: enriched });
  }, []);

  const gameoverSequence = useCallback(
    async (game: GameState, result: MoveAttemptResult): Promise<void> => {
      // no_valid_moves: visible scan wave FIRST (board freezes, then the
      // scan sweeps — the player SEES why the game ended).
      if (result.gameOverReason === 'no_valid_moves') {
        dispatch({ type: 'SCAN', payload: true });
        await wait(TIMINGS.SCAN);
        dispatch({ type: 'SCAN', payload: false });
      }
      // Freeze 800 → running tally 600 → App takes over (SUBMITTING).
      await wait(TIMINGS.FREEZE);
      const from = Math.max(result.newScore - Math.max(result.scoreGained, 0), 0);
      dispatch({ type: 'TALLY', payload: { from, to: result.newScore } });
      await wait(TIMINGS.TALLY);
      dispatch({ type: 'TALLY', payload: null });
      dispatch({ type: 'GAME_OVER' });
      // Callback, not render — the pipeline ends HERE; App transitions.
      // Phase 8: hand over moveHistory for the share grid (§8.6).
      onGameOverRef.current(game.getResult(), game.moveHistory);
    },
    [wait]
  );

  /** Fill-step animations: Gravity fallData → distance/duration/stagger
   *  vars; base fill → Phase 6 spawn/fall-in by id membership. */
  const buildFillVisuals = (
    step: Extract<MoveStep, { kind: 'fill' }>,
    prevBoard: Board
  ): { animMap: AnimationMap; fallMap: Record<string, FallVars>; waitMs: number } => {
    const animMap: AnimationMap = {};
    const fallMap: Record<string, FallVars> = {};

    if (step.fallData) {
      let maxEnd = 0;
      for (let r = 0; r < step.board.size; r++) {
        for (let c = 0; c < step.board.size; c++) {
          const tile = step.board.tiles[r]?.[c];
          if (!tile) continue;
          const fd = step.fallData[tile.id];
          if (!fd) continue;
          const rows = fd.isNew ? fd.toRow + 1 : Math.max(fd.toRow - fd.fromRow, 1);
          const duration = GRAVITY.BASE_FALL_MS + (rows - 1) * GRAVITY.PER_ROW_MS;
          const delay = fd.columnIndex * GRAVITY.COLUMN_STAGGER_MS;
          fallMap[`${r},${c}`] = {
            fromY: `calc(-1 * ${rows} * (100% + var(--grid-gap)))`,
            duration,
            delay,
          };
          animMap[`${r},${c}`] = 'fall-in';
          maxEnd = Math.max(maxEnd, duration + delay);
        }
      }
      return { animMap, fallMap, waitMs: maxEnd > 0 ? maxEnd : TIMINGS.FILL };
    }

    // Base fill (Phase 6): spawn = brand-new id, fall-in = displaced tile.
    const prevIds = new Set<string>();
    for (const row of prevBoard.tiles) for (const t of row) if (t) prevIds.add(t.id);
    for (let r = 0; r < step.board.size; r++) {
      for (let c = 0; c < step.board.size; c++) {
        const tile = step.board.tiles[r]?.[c];
        if (!tile) continue;
        if (prevBoard.tiles[r]?.[c]) continue; // untouched → idle
        animMap[`${r},${c}`] = prevIds.has(tile.id) ? 'fall-in' : 'spawn';
      }
    }
    return { animMap, fallMap, waitMs: TIMINGS.FILL };
  };

  /** Replays engine-recorded steps with timed waits (the Phase 6 pipeline
   *  body, now fed by the engine instead of rng-clone reconstruction). */
  const replaySteps = async (
    result: MoveAttemptResult,
    pos1: Position,
    pos2: Position
  ): Promise<void> => {
    const k1 = cellKey(pos1);
    const k2 = cellKey(pos2);
    let prevBoard = boardRef.current;

    for (const step of result.steps) {
      switch (step.kind) {
        case 'swap': {
          dispatch({ type: 'ANIM', payload: { [k1]: 'swap-out', [k2]: 'swap-out' } });
          await wait(TIMINGS.SWAP);
          dispatch({ type: 'BOARD_INTERMEDIATE', payload: { board: step.board, animMap: {} } });
          prevBoard = step.board;
          syncOverlays(step.board);
          break;
        }
        case 'explode': {
          const explodeMap: AnimationMap = {};
          for (const m of step.matches) {
            for (const pos of m.positions) explodeMap[cellKey(pos)] = 'match-explode';
          }
          dispatch({
            type: 'BOARD_INTERMEDIATE',
            payload: { board: step.board, animMap: explodeMap },
          });
          prevBoard = step.board;
          syncOverlays(step.board);
          await wait(TIMINGS.CLEAR);
          break;
        }
        case 'clear': {
          dispatch({ type: 'BOARD_INTERMEDIATE', payload: { board: step.board, animMap: {} } });
          prevBoard = step.board;
          break;
        }
        case 'fill': {
          const visuals = buildFillVisuals(step, prevBoard);
          dispatch({
            type: 'BOARD_INTERMEDIATE',
            payload: { board: step.board, animMap: visuals.animMap, fallMap: visuals.fallMap },
          });
          prevBoard = step.board;
          syncOverlays(step.board);
          await wait(visuals.waitMs);
          break;
        }
        case 'move-end': {
          dispatch({
            type: 'BOARD_INTERMEDIATE',
            payload: {
              board: step.board,
              animMap: step.tick ? { [cellKey(step.tick)]: 'tick' } : {},
            },
          });
          prevBoard = step.board;
          syncOverlays(step.board);
          if (step.tick) await wait(TIMINGS.TICK);
          break;
        }
        case 'detonate': {
          dispatch({ type: 'DETONATE', payload: step.positions });
          syncOverlays(step.board);
          await wait(TIMINGS.DETONATE);
          dispatch({ type: 'DETONATE', payload: null });
          dispatch({ type: 'BOARD_INTERMEDIATE', payload: { board: step.board, animMap: {} } });
          if (step.scoreDelta !== 0) addPopup(step.scoreDelta, step.positions[0] ?? pos1);
          prevBoard = step.board;
          syncOverlays(step.board);
          break;
        }
        case 'complete': {
          dispatch({
            type: 'MOVE_COMPLETE',
            payload: {
              board: step.board,
              score: result.newScore,
              movesRemaining: result.movesRemaining,
              isGameOver: result.isGameOver,
              gameOverReason: result.gameOverReason ?? null,
            },
          });
          syncOverlays(step.board);
          return;
        }
      }
    }
  };

  /** Single state update for prefers-reduced-motion (§6.5). */
  const applyInstant = (result: MoveAttemptResult, pos1: Position): void => {
    dispatch({
      type: 'MOVE_COMPLETE',
      payload: {
        board: result.newBoard,
        score: result.newScore,
        movesRemaining: result.movesRemaining,
        isGameOver: result.isGameOver,
        gameOverReason: result.gameOverReason ?? null,
      },
    });
    syncOverlays(result.newBoard);
    if (result.scoreGained > 0) addPopup(result.scoreGained, pos1);
    const blast = result.steps.find((s) => s.kind === 'detonate');
    if (blast && blast.kind === 'detonate' && blast.scoreDelta !== 0) {
      addPopup(blast.scoreDelta, blast.positions[0] ?? pos1);
    }
  };

  const runPipeline = useCallback(
    async (game: GameState, pos1: Position, pos2: Position): Promise<void> => {
      const k1 = cellKey(pos1);
      const k2 = cellKey(pos2);
      const result = game.makeMove(pos1, pos2);

      if (reducedMotion()) {
        // Free-invalid swaps change nothing; valid + blocked moves (which
        // carry move-end steps: tick/detonation) apply in one update.
        if (!result.valid && result.steps.length === 0) {
          lockedRef.current = false;
          dispatch({ type: 'GRID_UNLOCK' });
          return;
        }
        applyInstant(result, pos1);
        if (result.isGameOver) {
          await gameoverSequence(game, result);
        } else {
          lockedRef.current = false;
          dispatch({ type: 'GRID_UNLOCK' });
        }
        return;
      }

      if (!result.valid) {
        if (result.reason === 'no_match') {
          // Step 8a: snap-back (out 150 → in 150, no move consumed).
          dispatch({ type: 'ANIM', payload: { [k1]: 'swap-out', [k2]: 'swap-out' } });
          await wait(TIMINGS.SNAP);
          dispatch({ type: 'ANIM', payload: { [k1]: 'swap-in', [k2]: 'swap-in' } });
          await wait(TIMINGS.SNAP);
          dispatch({ type: 'ANIM', payload: {} });
          lockedRef.current = false;
          dispatch({ type: 'GRID_UNLOCK' });
          return;
        }
        if (result.reason === 'frozen' || result.reason === 'blocked') {
          // Step 8b: frozen-denied flash, then replay move-end steps —
          // TimeBomb ticks/detonates even on blocked moves (§3.9).
          dispatch({ type: 'DENIED', payload: { [k1]: true, [k2]: true } });
          await wait(TIMINGS.DENIED);
          dispatch({ type: 'DENIED', payload: {} });
          await replaySteps(result, pos1, pos2);
        } else {
          lockedRef.current = false;
          dispatch({ type: 'GRID_UNLOCK' });
          return;
        }
      } else {
        await replaySteps(result, pos1, pos2);
      }

      if (result.isGameOver) {
        await gameoverSequence(game, result);
      } else {
        lockedRef.current = false;
        dispatch({ type: 'GRID_UNLOCK' });
      }
    },
    // applyInstant/replaySteps are stable closures over stable callbacks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [wait, reducedMotion, addPopup, syncOverlays, gameoverSequence]
  );

  const makeMove = useCallback(
    (pos1: Position, pos2: Position): void => {
      const game = gameStateRef.current;
      if (!game || lockedRef.current || game.isGameOver) return;
      lockedRef.current = true;
      dispatch({ type: 'GRID_LOCK' });
      void runPipeline(game, pos1, pos2);
    },
    [runPipeline]
  );

  /** §7.4: fogged-tap → peek (NOT selection). Tapping a currently-peeking
   *  tile falls through to Grid's normal selection path (routing lives in
   *  Grid; this only guards double-triggers). */
  const peekTile = useCallback(
    (row: number, col: number): void => {
      const key = `${row},${col}`;
      if (peekingRef.current.includes(key)) return;
      // Mirror into the ref BEFORE syncing overlays — the reducer state
      // (and its effect) won't land until the next render.
      peekingRef.current = [...peekingRef.current, key];
      dispatch({ type: 'PEEK_ADD', payload: key });
      registerTimeout(() => {
        peekingRef.current = peekingRef.current.filter((k) => k !== key);
        dispatch({ type: 'PEEK_REMOVE', payload: key });
        syncOverlays(boardRef.current);
      }, TIMINGS.FOG_VISIBLE);
      // Cloud state changed → overlays must reflect it immediately.
      syncOverlays(boardRef.current);
    },
    [registerTimeout, syncOverlays]
  );

  // --- engine bootstrap (layout effect: runs before first paint) -----------
  useLayoutEffect(() => {
    const runner = new MutationRunner(dayConfig.activeMutations);
    const game = new GameState(dayConfig.seed, runner, dayConfig);
    gameStateRef.current = game;
    runnerRef.current = runner;
    dispatch({
      type: 'INIT',
      payload: { board: game.board, score: 0, movesRemaining: game.movesRemaining },
    });
    syncOverlays(game.board); // fog clouds + bomb visible from move 0
    return () => {
      timeoutsRef.current.forEach((id) => window.clearTimeout(id));
      timeoutsRef.current = [];
      lockedRef.current = false;
      gameStateRef.current = null;
      runnerRef.current = null;
    };
  }, [dayConfig, syncOverlays]);

  return { snapshot, makeMove, peekTile };
}
