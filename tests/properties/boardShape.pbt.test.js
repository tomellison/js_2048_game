/* eslint-disable max-len */
'use strict';

/**
 * Property 3: Board shape invariant.
 *
 * getState() is always a 4x4 array (4 rows, each of length 4) and every entry
 * is a non-negative integer. This holds for arbitrary constructed boards and
 * after any sequence of start()/move calls.
 *
 * Validates: Requirements 1.4, 2.1
 *
 * fast-check is not a dependency of this repository, so this property test
 * uses a small deterministic hand-rolled generator loop (a seeded PRNG driving
 * NUM_RUNS random scenarios) instead of `fast-check`. The structure mirrors a
 * property test: generate arbitrary inputs, then assert the invariant holds.
 */

const Game = require('../../src/modules/Game.class');

const BOARD_SIZE = 4;
const NUM_RUNS = 100;
const TILE_VALUES = [0, 0, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048];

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
 * Asserts the board-shape invariant: 4x4, every entry a non-negative integer.
 *
 * @param {number[][]} state
 * @param {string} context A label describing how the state was reached.
 */
function assertBoardShape(state, context) {
  expect(Array.isArray(state)).toBe(true);
  expect(state).toHaveLength(BOARD_SIZE);

  for (const row of state) {
    expect(Array.isArray(row)).toBe(true);
    expect(row).toHaveLength(BOARD_SIZE);

    for (const cell of row) {
      // Non-negative integer.
      expect(typeof cell).toBe('number');
      expect(Number.isInteger(cell)).toBe(true);
      expect(cell).toBeGreaterThanOrEqual(0);

      if (!(Number.isInteger(cell) && cell >= 0)) {
        throw new Error(
          `Board shape invariant violated (${context}): `
          + `cell=${cell}\nstate=${JSON.stringify(state)}`,
        );
      }
    }
  }
}

const MOVES = ['moveLeft', 'moveRight', 'moveUp', 'moveDown'];

describe('Property 3: Board shape invariant (Requirements 1.4, 2.1)', () => {
  test('holds for arbitrary constructed boards and after start()/move sequences', () => {
    const rng = makeRng(0x2048);

    for (let run = 0; run < NUM_RUNS; run++) {
      // Half the runs use an explicit initialState, half use the default board.
      const useInitialState = rng() < 0.5;
      const initialState = useInitialState ? randomBoard(rng) : undefined;
      const game = useInitialState ? new Game(initialState) : new Game();

      // Invariant after construction.
      assertBoardShape(game.getState(), `run ${run} after construction`);

      // Invariant after start() (places two random tiles).
      game.start();
      assertBoardShape(game.getState(), `run ${run} after start()`);

      // Invariant after an arbitrary sequence of moves.
      const moveCount = 1 + Math.floor(rng() * 20);

      for (let step = 0; step < moveCount; step++) {
        const move = MOVES[Math.floor(rng() * MOVES.length)];

        game[move]();
        assertBoardShape(
          game.getState(),
          `run ${run} after ${step + 1} moves (last: ${move})`,
        );
      }

      // Invariant after restart().
      game.restart();
      assertBoardShape(game.getState(), `run ${run} after restart()`);
    }
  });

  test('default board is the all-zero 4x4 grid', () => {
    const state = new Game().getState();

    assertBoardShape(state, 'default construction');
    expect(state.flat().every(cell => cell === 0)).toBe(true);
  });
});
