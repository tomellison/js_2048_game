/* eslint-disable max-len */
'use strict';

/**
 * Property 13: Restart fidelity.
 *
 * After restart(), getState() deep-equals the initialState passed to the
 * constructor (or the all-zero board when none was given), getScore() is 0,
 * getStatus() is 'idle', AND mutating the array returned by getState() does not
 * affect future restarts (the restored board is a fresh deep copy, isolated
 * from both the caller's original initialState and any previously returned
 * state).
 *
 * Validates: Requirements 1.3, 2.3
 *
 * fast-check is not a dependency of this repository, so this property test
 * uses a small deterministic hand-rolled generator loop (a seeded PRNG driving
 * NUM_RUNS random scenarios) instead of `fast-check`. The structure mirrors a
 * property test: generate arbitrary inputs, then assert the invariant holds.
 *
 * Note on coordination: the directional move methods come from task 5.1 and may
 * still be no-op stubs when this test runs. The restart fidelity property holds
 * regardless of whether moves mutate the board - restart() always restores the
 * original initialState - so this test stays green against the intended
 * behavior either way.
 */

const Game = require('../../src/modules/Game.class');

const BOARD_SIZE = 4;
const NUM_RUNS = 100;
const TILE_VALUES = [0, 0, 0, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048];

/**
 * Deterministic linear congruential generator so failures are reproducible.
 *
 * @param {number} seed
 * @returns {() => number} A function returning floats in [0, 1).
 */
function makeRng(seed) {
  let state = seed >>> 0;

  return function next() {
    // Numerical Recipes LCG constants.
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;

    return state / 0x100000000;
  };
}

/**
 * Builds an arbitrary 4x4 board of non-negative tile values.
 *
 * @param {() => number} rng
 * @returns {number[][]}
 */
function randomBoard(rng) {
  return Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => {
      const index = Math.floor(rng() * TILE_VALUES.length);

      return TILE_VALUES[index];
    }),
  );
}

/**
 * Returns a fresh all-zero 4x4 board (the expected default initial state).
 *
 * @returns {number[][]}
 */
function emptyBoard() {
  return Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => 0),
  );
}

const MOVES = ['moveLeft', 'moveRight', 'moveUp', 'moveDown'];

/**
 * Drives the game through start() and an arbitrary sequence of moves so the
 * board/score/status are likely to have drifted away from the initial state
 * before restart() is exercised.
 *
 * @param {Game} game
 * @param {() => number} rng
 */
function playSomeMoves(game, rng) {
  game.start();

  const moveCount = 1 + Math.floor(rng() * 20);

  for (let step = 0; step < moveCount; step++) {
    const move = MOVES[Math.floor(rng() * MOVES.length)];

    game[move]();
  }
}

describe('Property 13: Restart fidelity (Requirements 1.3, 2.3)', () => {
  test('restart() restores initialState, zero score, and idle status across arbitrary play', () => {
    const rng = makeRng(0x2048);

    for (let run = 0; run < NUM_RUNS; run++) {
      // Half the runs use an explicit initialState, half use the default board.
      const useInitialState = rng() < 0.5;
      const initialState = useInitialState ? randomBoard(rng) : undefined;
      const expectedBoard = useInitialState
        ? initialState.map((row) => [...row])
        : emptyBoard();

      const game = useInitialState ? new Game(initialState) : new Game();

      playSomeMoves(game, rng);
      game.restart();

      // Board deep-equals the original initialState (or empty default).
      expect(game.getState()).toEqual(expectedBoard);
      // Score reset.
      expect(game.getScore()).toBe(0);
      // Status back to idle.
      expect(game.getStatus()).toBe('idle');

      if (game.getStatus() !== 'idle' || game.getScore() !== 0) {
        throw new Error(
          `Restart fidelity violated (run ${run}): `
          + `status=${game.getStatus()} score=${game.getScore()}`,
        );
      }
    }
  });

  test('restart() is isolated from the caller mutating the original initialState', () => {
    const rng = makeRng(0xbeef);

    for (let run = 0; run < NUM_RUNS; run++) {
      const initialState = randomBoard(rng);
      const expectedBoard = initialState.map((row) => [...row]);

      const game = new Game(initialState);

      playSomeMoves(game, rng);

      // Mutate the caller's original array AFTER construction: the constructor
      // must have stored a deep copy, so this must not affect restart().
      initialState[0][0] = 9999;

      game.restart();

      expect(game.getState()).toEqual(expectedBoard);

      if (JSON.stringify(game.getState()) !== JSON.stringify(expectedBoard)) {
        throw new Error(
          `Constructor deep-copy isolation violated (run ${run}): `
          + `state=${JSON.stringify(game.getState())}`,
        );
      }
    }
  });

  test('mutating the state returned by getState() does not affect future restarts', () => {
    const rng = makeRng(0xfeed);

    for (let run = 0; run < NUM_RUNS; run++) {
      const useInitialState = rng() < 0.5;
      const initialState = useInitialState ? randomBoard(rng) : undefined;
      const expectedBoard = useInitialState
        ? initialState.map((row) => [...row])
        : emptyBoard();

      const game = useInitialState ? new Game(initialState) : new Game();

      // First restart, then corrupt the returned board in place.
      game.restart();

      const leaked = game.getState();

      for (let row = 0; row < BOARD_SIZE; row++) {
        for (let col = 0; col < BOARD_SIZE; col++) {
          leaked[row][col] = 9999;
        }
      }

      // A subsequent restart must still reproduce the original initialState,
      // proving restart() rebuilds from an internal deep copy rather than
      // handing back a shared reference.
      game.restart();

      expect(game.getState()).toEqual(expectedBoard);

      if (JSON.stringify(game.getState()) !== JSON.stringify(expectedBoard)) {
        throw new Error(
          `Restart deep-copy isolation violated (run ${run}): `
          + `state=${JSON.stringify(game.getState())}`,
        );
      }
    }
  });
});
