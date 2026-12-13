import { useCallback, useEffect, useReducer, useRef } from 'react';
import { GameState, getBombCountdown, posKey, swapTiles } from '../../shared/engine';
import type {
  AnimationMap,
  Board,
  DayConfig,
  GameOverReason,
  GameResult,
  MoveAttemptResult,
  MutationMeta,
  Position,
} from '../../shared/types';
import { sfx } from '../utils/sfx';
import { useReducedMotion } from './useReducedMotion';

/** Every duration in the pipeline lives here — tune the "feel" in one place. */
export const TIMING = {
  swap: 170,
  invalidSnap: 150,
  explode: 260,
  fill: 280,
  denied: 420,
  scan: 460,
  freeze: 800,
  tally: 600,
  popup: 900,
} as const;

export type EndPhase = 'none' | 'scan' | 'freeze' | 'tally' | 'done';

export interface ScorePopupData {
  id: number;
  amount: number;
  /** percent of board, centroid of the cleared tiles */
  x: number;
  y: number;
  combo: number;
}

interface GameHookState {
  board: Board;
  score: number;
  movesRemaining: number;
  isGameOver: boolean;
  gameOverReason: GameOverReason | null;
  gridDisabled: boolean;
  animMap: AnimationMap;
  cascadeDepth: number;
  endPhase: EndPhase;
  popups: ScorePopupData[];
}

type Action =
  | { type: 'INIT'; board: Board; score: number; movesRemaining: number }
  | { type: 'GRID_LOCK' }
  | { type: 'GRID_UNLOCK' }
  | {
      type: 'BOARD_INTERMEDIATE';
      board?: Board;
      animMap?: AnimationMap;
      cascadeDepth?: number;
      score?: number;
      movesRemaining?: number;
    }
  | { type: 'MOVE_COMPLETE'; payload: MoveAttemptResult }
  | { type: 'GAME_OVER'; reason: GameOverReason; board: Board }
  | { type: 'END_PHASE'; phase: EndPhase }
  | { type: 'ADD_POPUP'; popup: ScorePopupData }
  | { type: 'REMOVE_POPUP'; id: number };

function createInitialState(gs: GameState): GameHookState {
  return {
    board: gs.getBoard(),
    score: gs.getScore(),
    movesRemaining: gs.getMovesRemaining(),
    isGameOver: false,
    gameOverReason: null,
    gridDisabled: false,
    animMap: {},
    cascadeDepth: 0,
    endPhase: 'none',
    popups: [],
  };
}

function reducer(state: GameHookState, action: Action): GameHookState {
  switch (action.type) {
    case 'INIT':
      return { ...state, board: action.board, score: action.score, movesRemaining: action.movesRemaining };
    case 'GRID_LOCK':
      return { ...state, gridDisabled: true };
    case 'GRID_UNLOCK':
      return { ...state, gridDisabled: false, animMap: {}, cascadeDepth: 0 };
    case 'BOARD_INTERMEDIATE':
      return {
        ...state,
        board: action.board ?? state.board,
        animMap: action.animMap ?? state.animMap,
        cascadeDepth: action.cascadeDepth ?? state.cascadeDepth,
        score: action.score ?? state.score,
        movesRemaining: action.movesRemaining ?? state.movesRemaining,
      };
    case 'MOVE_COMPLETE': {
      const r = action.payload;
      // One atomic update: board + score + moves + clean animation map
      return {
        ...state,
        board: r.newBoard,
        score: r.newScore,
        movesRemaining: r.movesRemaining,
        animMap: {},
        cascadeDepth: 0,
        gridDisabled: r.isGameOver ? true : false,
      };
    }
    case 'GAME_OVER':
      return { ...state, isGameOver: true, gameOverReason: action.reason, board: action.board, gridDisabled: true };
    case 'END_PHASE':
      return { ...state, endPhase: action.phase };
    case 'ADD_POPUP':
      return { ...state, popups: [...state.popups, action.popup] };
    case 'REMOVE_POPUP':
      return { ...state, popups: state.popups.filter((p) => p.id !== action.id) };
    default:
      return state;
  }
}

export function useGame(dayConfig: DayConfig, mutations: MutationMeta[]) {
  // The engine instance is NOT React state — it lives in a ref and is created exactly once.
  const gameStateRef = useRef<GameState | null>(null);
  if (gameStateRef.current === null) gameStateRef.current = new GameState(dayConfig, mutations);
  const gs = gameStateRef.current;

  const [state, dispatch] = useReducer(reducer, gs, createInitialState);

  const reducedMotion = useReducedMotion();
  const reducedRef = useRef(reducedMotion);
  reducedRef.current = reducedMotion;

  const isAnimatingRef = useRef(false);
  const isOverRef = useRef(false);
  const timeoutsRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const popupIdRef = useRef(0);
  const pendingResultRef = useRef<GameResult | null>(null);

  const later = useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timeoutsRef.current = timeoutsRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timeoutsRef.current.push(id);
  }, []);

  // Unmount mid-cascade must never fire stale timers into a dead component
  useEffect(
    () => () => {
      timeoutsRef.current.forEach(clearTimeout);
      timeoutsRef.current = [];
    },
    [],
  );

  const unlock = useCallback(() => {
    isAnimatingRef.current = false;
    dispatch({ type: 'GRID_UNLOCK' });
  }, []);

  // ── Game-over choreography: (scan) → freeze → tally → done ──
  const runGameOverSequence = useCallback(
    (reason: GameOverReason, board: Board) => {
      pendingResultRef.current = gs.getResult();
      const reduced = reducedRef.current;
      let t = 0;

      if (!reduced && reason === 'no_valid_moves') {
        const map: AnimationMap = {};
        board.tiles.forEach((rowTiles, row) =>
          rowTiles.forEach((tile, col) => {
            if (tile) map[`${row},${col}`] = 'scan';
          }),
        );
        dispatch({ type: 'END_PHASE', phase: 'scan' });
        dispatch({ type: 'BOARD_INTERMEDIATE', animMap: map });
        t += TIMING.scan;
        later(() => dispatch({ type: 'BOARD_INTERMEDIATE', animMap: {} }), t);
      } else if (!reduced && reason === 'bomb_exploded') {
        const map: AnimationMap = {};
        board.tiles.forEach((rowTiles, row) =>
          rowTiles.forEach((tile, col) => {
            if (tile?.isBomb) map[`${row},${col}`] = 'denied';
          }),
        );
        dispatch({ type: 'BOARD_INTERMEDIATE', animMap: map });
        sfx.denied();
        t += TIMING.denied;
        later(() => dispatch({ type: 'BOARD_INTERMEDIATE', animMap: {} }), t);
      }

      // Board freeze: static, uninteractive, no overlay — let the player absorb the final state
      later(() => dispatch({ type: 'END_PHASE', phase: 'freeze' }), t);
      t += reduced ? 400 : TIMING.freeze;

      // Score tally in GameInfo
      later(() => {
        dispatch({ type: 'END_PHASE', phase: 'tally' });
        sfx.tally();
      }, t);
      t += reduced ? 0 : TIMING.tally;

      later(() => dispatch({ type: 'END_PHASE', phase: 'done' }), t);
    },
    [gs, later],
  );

  const finalize = useCallback(
    (result: MoveAttemptResult) => {
      dispatch({ type: 'MOVE_COMPLETE', payload: result });
      if (result.isGameOver && result.gameOverReason) {
        isOverRef.current = true;
        dispatch({ type: 'GAME_OVER', reason: result.gameOverReason, board: result.newBoard });
        sfx.gameOver();
        runGameOverSequence(result.gameOverReason, result.newBoard);
      } else {
        isAnimatingRef.current = false;
      }
    },
    [runGameOverSequence],
  );

  /** The one action the UI can take. Engine answers instantly; we stretch it into a timed sequence. */
  const makeMove = useCallback(
    (p1: Position, p2: Position) => {
      if (isAnimatingRef.current || isOverRef.current) return;

      // Step 1 — lock the board
      isAnimatingRef.current = true;
      dispatch({ type: 'GRID_LOCK' });

      // Step 2 — ask the engine (event handler only; never during render)
      const result = gs.makeMove(p1, p2);
      const reduced = reducedRef.current;
      const k1 = posKey(p1);
      const k2 = posKey(p2);

      if (!result.valid) {
        switch (result.reason) {
          case 'no_match': {
            // Visually swap, then snap back. No move consumed.
            if (reduced) return unlock();
            sfx.invalid();
            const swapped = swapTiles(result.newBoard, p1, p2);
            dispatch({
              type: 'BOARD_INTERMEDIATE',
              board: swapped,
              animMap: { [k1]: 'swap-out', [k2]: 'swap-out' },
            });
            later(
              () =>
                dispatch({
                  type: 'BOARD_INTERMEDIATE',
                  board: result.newBoard,
                  animMap: { [k1]: 'swap-in', [k2]: 'swap-in' },
                }),
              TIMING.invalidSnap,
            );
            later(unlock, TIMING.invalidSnap * 2 + 30);
            return;
          }
          case 'frozen': {
            // Move IS consumed. Flash the frozen tile(s) red.
            if (reduced) return finalize(result);
            sfx.denied();
            const map: AnimationMap = {};
            [p1, p2].forEach((p) => {
              if (result.newBoard.tiles[p.row][p.col]?.frozen) map[posKey(p)] = 'denied';
            });
            dispatch({ type: 'BOARD_INTERMEDIATE', animMap: map });
            later(() => finalize(result), TIMING.denied);
            return;
          }
          default:
            // not_adjacent / out_of_bounds / game_over → nothing to animate
            return unlock();
        }
      }

      // Reduced motion: skip the choreography, apply one atomic state update
      if (reduced) return finalize(result);

      // Step 3 — swap (tiles glide to each other's cell)
      sfx.swap();
      const scoreBefore = result.newScore - result.scoreGained;
      let t = 0;
      dispatch({
        type: 'BOARD_INTERMEDIATE',
        board: result.boardAfterSwap ?? undefined,
        animMap: { [k1]: 'swap-out', [k2]: 'swap-out' },
        movesRemaining: result.movesRemaining,
      });
      t += TIMING.swap;

      // Steps 4–6 — for each round (initial match, then cascades): explode → gravity fill
      let running = scoreBefore;
      result.rounds.forEach((round, i) => {
        running += round.scoreGained;
        const scoreAfterRound = running;

        later(() => {
          const map: AnimationMap = {};
          round.cleared.forEach((p) => {
            map[posKey(p)] = 'match-explode';
          });
          const cx = round.cleared.reduce((s, p) => s + p.col + 0.5, 0) / round.cleared.length;
          const cy = round.cleared.reduce((s, p) => s + p.row + 0.5, 0) / round.cleared.length;
          const n = round.boardAfterFill.size;
          dispatch({ type: 'BOARD_INTERMEDIATE', animMap: map, cascadeDepth: i, score: scoreAfterRound });
          dispatch({
            type: 'ADD_POPUP',
            popup: {
              id: ++popupIdRef.current,
              amount: round.scoreGained,
              x: Math.min(86, Math.max(14, (cx / n) * 100)),
              y: Math.min(88, Math.max(12, (cy / n) * 100)),
              combo: i,
            },
          });
          sfx.match(i);
        }, t);
        t += TIMING.explode;

        later(() => {
          const map: AnimationMap = {};
          round.fallen.forEach((p) => {
            map[posKey(p)] = 'fall-in';
          });
          round.spawned.forEach((p) => {
            map[posKey(p)] = 'spawn';
          });
          dispatch({ type: 'BOARD_INTERMEDIATE', board: round.boardAfterFill, animMap: map });
        }, t);
        t += TIMING.fill;
      });

      // Steps 7–9 — authoritative state in one batch, then unlock or enter the game-over flow
      later(() => finalize(result), t);
    },
    [gs, later, unlock, finalize],
  );

  const removePopup = useCallback((id: number) => dispatch({ type: 'REMOVE_POPUP', id }), []);

  return {
    board: state.board,
    score: state.score,
    movesRemaining: state.movesRemaining,
    maxMoves: dayConfig.maxMoves,
    isGameOver: state.isGameOver,
    gameOverReason: state.gameOverReason,
    gridDisabled: state.gridDisabled,
    animMap: state.animMap,
    cascadeDepth: state.cascadeDepth,
    endPhase: state.endPhase,
    popups: state.popups,
    bombCountdown: getBombCountdown(state.board),
    makeMove,
    removePopup,
    pendingResultRef,
  };
}
