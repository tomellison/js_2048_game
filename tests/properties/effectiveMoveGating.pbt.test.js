/* eslint-disable max-len */
'use strict';

/**
 * Property 6: Effective-move gating.
 *
 * If a Move does NOT change the board, then the score, the board, and the
 * status are ALL unchanged, and no Random_Tile is spawned.
 *
 * Validates: Requirements 3.6
 *
 * --- Approach / coordination note ---
 * `fast-check` is not a dependency of this repository, so (matching the other
 * property suites here) this test uses a deterministic hand-rolled generator
 * driven by a seeded PRNG (~150 runs) instead of `fast-check`. Failures are
 * reproducible because the PRNG seed is fixed.
 *
 * Two complementary sources of ineffective Moves are exercised:
 *
 *   1. GUARANTEED no-ops. We build boards that are already fully compressed to
 *      the left with no equal horizontal neighbors, so `moveLeft()` cannot
 *      slide or merge anything - it is a no-op by construction. This gives the
 *      assertions a reliable, dense supply of ineffective Moves.
 *
 *   2. OPPORTUNISTIC no-ops. We generate arbitrary boards, snapshot state, call
 *      a random Move, and only assert the property when the Move happened to be
 *      ineffective (detected by comparing the serialized board before/after).
 *
 * For every ineffective Move we assert: serialized board unchanged, score
 * unchanged, status unchanged, and the non-zero cell count unchanged (the last
 * proves no tile was spawned). `Math.random` is stubbed via `jest.spyOn` so
 * that IF an erroneous spawn were attempted it would (a) be deterministic and
 * (b) register a call we can detect - but the load-bearing checks are the
 * board-serialize equality and the non-zero-count equality.
 */

const Game = require('../../src/modules/Game.class');

const BOARD_SIZE = 4;
const NUM_RUNS = 150;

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

const POWERS = [2, 4, 8, 16, 32, 64, 128, 256, 512, 1024];

/**
 * Picks a random power-of-two tile value from POWERS.
 *
 * @param {() => number} rng
 * @returns {number}
 */
function pickPower(rng) {
  return POWERS[Math.floor(rng() * POWERS.length)];
}

/**
 * Builds a single row that is already compressed toward the left with NO two
 * adjacent equal non-zero values, then padded with trailing zeros. `moveLeft()`
 * is a guaranteed no-op for such a row (nothing slides, nothing merges).
 *
 * @param {() => number} rng
 * @returns {number[]}
 */
function packedLeftNoMergeRow(rng) {
  const length = Math.floor(rng() * (BOARD_SIZE + 1)); // 0..4 non-zero tiles.
  const row = [];

  for (let i = 0; i < length; i++) {
    let value = pickPower(rng);

    // Ensure no equal horizontal neighbor so the row cannot merge on moveLeft.
    while (i > 0 && value === row[i - 1]) {
      value = pickPower(rng);
    }

    row.push(value);
  }

  while (row.length < BOARD_SIZE) {
    row.push(0);
  }

  return row;
}

/**
 * Builds a board whose every row is packed-left and non-mergeable horizontally,
 * making `moveLeft()` a guaranteed no-op for the whole board.
 *
 * @param {() => number} rng
 * @returns {number[][]}
 */
function packedLeftNoMergeBoard(rng) {
  return Array.from({ length: BOARD_SIZE }, () => packedLeftNoMergeRow(rng));
}

const TILE_POOL = [0, 0, 0, 2, 4, 8, 16, 32, 64, 128];

/**
 * Builds an arbitrary 4x4 board of non-negative power-of-two / zero values.
 *
 * @param {() => number} rng
 * @returns {number[][]}
 */
function randomBoard(rng) {
  return Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => {
      return TILE_POOL[Math.floor(rng() * TILE_POOL.length)];
    }),
  );
}

/**
 * Counts the non-zero cells in a board. Used to prove no tile was spawned.
 *
 * @param {number[][]} board
 * @returns {number}
 */
function nonZeroCount(board) {
  return board.reduce(
    (sum, row) => sum + row.filter((value) => value !== 0).length,
    0,
  );
}

const MOVES = ['moveLeft', 'moveRight', 'moveUp', 'moveDown'];

/**
 * Asserts the full effective-move-gating property for one ineffective Move:
 * board, score, status, and non-zero count are all unchanged.
 *
 * @param {object} snapshot Pre-move snapshot.
 * @param {Game} game The game after the (ineffective) Move.
 * @param {string} context A label describing the scenario for failure output.
 */
function assertUnchanged(snapshot, game, context) {
  const afterBoard = JSON.stringify(game.getState());

  expect(afterBoard).toBe(snapshot.board); // board unchanged (R3.6)
  expect(game.getScore()).toBe(snapshot.score); // score unchanged (R3.6)
  expect(game.getStatus()).toBe(snapshot.status); // status unchanged (R3.6)
  // No Random_Tile spawned: the non-zero cell count is identical.
  expect(nonZeroCount(game.getState())).toBe(snapshot.nonZero);

  if (afterBoard !== snapshot.board) {
    throw new Error(
      `Effective-move gating violated (${context}):\n`
      + `before=${snapshot.board}\nafter =${afterBoard}`,
    );
  }
}

/**
 * Snapshots the gating-relevant state of a game before a Move.
 *
 * @param {Game} game
 * @returns {{ board: string, score: number, status: string, nonZero: number }}
 */
function snapshotState(game) {
  return {
    board: JSON.stringify(game.getState()),
    score: game.getScore(),
    status: game.getStatus(),
    nonZero: nonZeroCount(game.getState()),
  };
}

describe('Property 6: Effective-move gating (Requirements 3.6)', () => {
  let randomSpy;

  beforeEach(() => {
    // Stub Math.random so any (erroneous) spawn would be deterministic AND
    // observable via the spy's call count. The real checks remain the board
    // serialize + non-zero count equality.
    randomSpy = jest.spyOn(Math, 'random').mockReturnValue(0.5);
  });

  afterEach(() => {
    randomSpy.mockRestore();
  });

  test('guaranteed no-op: moveLeft on packed-left non-mergeable boards leaves everything unchanged', () => {
    const rng = makeRng(0x60a7);

    for (let run = 0; run < NUM_RUNS; run++) {
      const board = packedLeftNoMergeBoard(rng);
      const game = new Game(board);

      game.status = 'playing';

      const snapshot = snapshotState(game);

      randomSpy.mockClear();
      game.moveLeft();

      // This board is a no-op by construction, so it must remain unchanged.
      assertUnchanged(snapshot, game, `run ${run} guaranteed moveLeft no-op`);

      // No spawn attempt should have touched the RNG on an ineffective Move.
      expect(randomSpy).not.toHaveBeenCalled();
    }
  });

  test('opportunistic no-ops: any Move that does not change the board leaves score, status, and tile count unchanged', () => {
    const rng = makeRng(0xc0ffee);
    let ineffectiveSeen = 0;

    for (let run = 0; run < NUM_RUNS; run++) {
      const board = randomBoard(rng);
      const game = new Game(board);

      game.status = 'playing';

      const move = MOVES[Math.floor(rng() * MOVES.length)];
      const snapshot = snapshotState(game);

      randomSpy.mockClear();
      game[move]();

      const changed = JSON.stringify(game.getState()) !== snapshot.board;

      if (changed) {
        // Effective Move - outside the scope of this property; skip.
        continue;
      }

      ineffectiveSeen += 1;
      assertUnchanged(snapshot, game, `run ${run} opportunistic ${move} no-op`);
      expect(randomSpy).not.toHaveBeenCalled();
    }

    // The generator is biased toward empty cells, so a healthy number of the
    // random Moves are genuinely ineffective; make sure we actually exercised
    // the property rather than skipping every case.
    expect(ineffectiveSeen).toBeGreaterThan(0);
  });

  test('concrete no-op: a fully-blocked row board is unchanged for moveLeft', () => {
    const game = new Game([
      [2, 4, 8, 16],
      [4, 8, 16, 32],
      [8, 16, 32, 64],
      [16, 32, 64, 128],
    ]);

    game.status = 'playing';

    const snapshot = snapshotState(game);

    randomSpy.mockClear();
    game.moveLeft();

    assertUnchanged(snapshot, game, 'concrete fully-blocked moveLeft');
    expect(randomSpy).not.toHaveBeenCalled();
  });
});
