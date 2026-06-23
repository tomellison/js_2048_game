/* eslint-disable max-len */
'use strict';

/**
 * Property 2: Powers of two only.
 *
 * Every non-zero cell in getState() is always a power of two >= 2
 * (i.e. value & (value - 1) === 0 and value >= 2). This holds after start()
 * and after any sequence of moves driven through the public API.
 *
 * Validates: Requirements 3.2
 *
 * fast-check is not a dependency of this repository, so this property test
 * uses a small deterministic hand-rolled generator loop (a seeded PRNG driving
 * NUM_RUNS random scenarios) instead of `fast-check`. The structure mirrors a
 * property test: generate arbitrary inputs, then assert the invariant holds.
 *
 * Note on coordination: the directional move methods come from task 5.1 and may
 * still be no-op stubs when this test runs. If moves are no-ops the property
 * still holds trivially - no non-power-of-two value can ever appear because the
 * only tiles introduced come from start()'s 2/4 spawns and power-of-two seeds -
 * so the test passes either way and stays green against the intended behavior.
 */

const Game = require('../../src/modules/Game.class');

const BOARD_SIZE = 4;
const NUM_RUNS = 100;

// Only powers of two >= 2, plus 0 (empty), so seeded boards never inject an
// illegal value themselves - the property genuinely tests slide/merge output.
const POWER_OF_TWO_TILES = [0, 0, 0, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024];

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
 * Builds an arbitrary 4x4 board where every non-zero cell is a power of two.
 *
 * @param {() => number} rng
 * @returns {number[][]}
 */
function randomPowerOfTwoBoard(rng) {
  return Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => {
      const index = Math.floor(rng() * POWER_OF_TWO_TILES.length);

      return POWER_OF_TWO_TILES[index];
    }),
  );
}

/**
 * True when value is a power of two >= 2.
 *
 * @param {number} value
 * @returns {boolean}
 */
function isPowerOfTwoAtLeastTwo(value) {
  return Number.isInteger(value) && value >= 2 && (value & (value - 1)) === 0;
}

/**
 * Asserts every non-zero cell of the board is a power of two >= 2.
 *
 * @param {number[][]} state
 * @param {string} context A label describing how the state was reached.
 */
function assertPowersOfTwoOnly(state, context) {
  for (const row of state) {
    for (const cell of row) {
      if (cell === 0) {
        continue;
      }

      const ok = isPowerOfTwoAtLeastTwo(cell);

      if (!ok) {
        throw new Error(
          `Powers-of-two invariant violated (${context}): `
          + `cell=${cell}\nstate=${JSON.stringify(state)}`,
        );
      }

      expect(ok).toBe(true);
    }
  }
}

const MOVES = ['moveLeft', 'moveRight', 'moveUp', 'moveDown'];

describe('Property 2: Powers of two only (Requirements 3.2)', () => {
  test('every non-zero cell is a power of two >= 2 after start() and any move sequence', () => {
    const rng = makeRng(0x2048);

    for (let run = 0; run < NUM_RUNS; run++) {
      // Half the runs seed a power-of-two board to exercise real merges; the
      // other half use the default empty board so start() drives the spawns.
      const useSeed = rng() < 0.5;
      const game = useSeed ? new Game(randomPowerOfTwoBoard(rng)) : new Game();

      // Invariant after construction.
      assertPowersOfTwoOnly(game.getState(), `run ${run} after construction`);

      // start() places two random tiles (each 2 or 4).
      game.start();
      assertPowersOfTwoOnly(game.getState(), `run ${run} after start()`);

      // Apply an arbitrary sequence of moves, checking after each.
      const moveCount = 1 + Math.floor(rng() * 30);

      for (let step = 0; step < moveCount; step++) {
        const move = MOVES[Math.floor(rng() * MOVES.length)];

        game[move]();
        assertPowersOfTwoOnly(
          game.getState(),
          `run ${run} after ${step + 1} moves (last: ${move})`,
        );
      }
    }
  });

  test('a known merge chain keeps every tile a power of two', () => {
    // Deterministic merge path: two 2s merge to 4, then two 4s merge to 8, etc.
    const game = new Game([
      [2, 2, 4, 4],
      [8, 8, 16, 16],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);

    game.start();
    assertPowersOfTwoOnly(game.getState(), 'merge chain after start');

    for (const move of MOVES) {
      game[move]();
      assertPowersOfTwoOnly(game.getState(), `merge chain after ${move}`);
    }
  });
});
