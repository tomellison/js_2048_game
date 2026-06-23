/* eslint-disable max-len */
'use strict';

/**
 * Property 10: Idempotent blocked move.
 *
 * Applying the SAME Move twice when the FIRST application was ineffective
 * leaves the game state unchanged: the board, the score, and the status are
 * all identical after the second call as they were before it. In other words,
 * a blocked (no-op) Move is idempotent - repeating it changes nothing.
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
 *      slide or merge anything - it is a no-op by construction. We snapshot the
 *      state, call `moveLeft()` once (confirmed ineffective), then call it a
 *      second time and assert the state still matches the original snapshot.
 *
 *   2. OPPORTUNISTIC no-ops. We generate arbitrary boards, snapshot state, call
 *      a random Move once, and only when that first Move happened to be
 *      ineffective (detected by serializing the board before/after) do we call
 *      the same Move a second time and assert nothing changed.
 *
 * For idempotence we assert that after the second call the serialized board,
 * the score, the status, and the non-zero cell count all equal the values
 * captured BEFORE the first call (the last proves no Random_Tile was spawned by
 * either call). `Math.random` is stubbed via `jest.spyOn` so any erroneous
 * spawn would be deterministic and observable, but the load-bearing checks are
 * the board-serialize equality and the non-zero-count equality.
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
 * Snapshots the idempotence-relevant state of a game before a Move.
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

/**
 * Asserts a game's current state matches a pre-move snapshot exactly: board,
 * score, status, and non-zero count are all unchanged.
 *
 * @param {object} snapshot Pre-move snapshot.
 * @param {Game} game The game after one or more (ineffective) Moves.
 * @param {string} context A label describing the scenario for failure output.
 */
function assertMatchesSnapshot(snapshot, game, context) {
  const afterBoard = JSON.stringify(game.getState());

  expect(afterBoard).toBe(snapshot.board); // board unchanged (R3.6)
  expect(game.getScore()).toBe(snapshot.score); // score unchanged (R3.6)
  expect(game.getStatus()).toBe(snapshot.status); // status unchanged (R3.6)
  // No Random_Tile spawned: the non-zero cell count is identical.
  expect(nonZeroCount(game.getState())).toBe(snapshot.nonZero);

  if (afterBoard !== snapshot.board) {
    throw new Error(
      `Idempotent blocked move violated (${context}):\n`
      + `before=${snapshot.board}\nafter =${afterBoard}`,
    );
  }
}

describe('Property 10: Idempotent blocked move (Requirements 3.6)', () => {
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

  test('guaranteed no-op: repeating moveLeft on packed-left non-mergeable boards is idempotent', () => {
    const rng = makeRng(0x1d3a);

    for (let run = 0; run < NUM_RUNS; run++) {
      const board = packedLeftNoMergeBoard(rng);
      const game = new Game(board);

      game.status = 'playing';

      const snapshot = snapshotState(game);

      // First Move: ineffective by construction.
      randomSpy.mockClear();
      game.moveLeft();
      assertMatchesSnapshot(snapshot, game, `run ${run} first moveLeft`);
      expect(randomSpy).not.toHaveBeenCalled();

      // Second Move: must leave the (already blocked) state identical.
      randomSpy.mockClear();
      game.moveLeft();
      assertMatchesSnapshot(snapshot, game, `run ${run} second moveLeft`);
      expect(randomSpy).not.toHaveBeenCalled();
    }
  });

  test('opportunistic no-ops: when the first Move is ineffective, repeating it changes nothing', () => {
    const rng = makeRng(0xb10c);
    let ineffectiveSeen = 0;

    for (let run = 0; run < NUM_RUNS; run++) {
      const board = randomBoard(rng);
      const game = new Game(board);

      game.status = 'playing';

      const move = MOVES[Math.floor(rng() * MOVES.length)];
      const snapshot = snapshotState(game);

      randomSpy.mockClear();
      game[move]();

      const changedByFirst =
        JSON.stringify(game.getState()) !== snapshot.board;

      if (changedByFirst) {
        // Effective Move - outside the scope of this idempotence property.
        continue;
      }

      // The first Move was ineffective: confirm it left everything unchanged,
      // then prove the SECOND application is also a no-op (idempotence).
      ineffectiveSeen += 1;
      assertMatchesSnapshot(snapshot, game, `run ${run} first ${move}`);
      expect(randomSpy).not.toHaveBeenCalled();

      randomSpy.mockClear();
      game[move]();
      assertMatchesSnapshot(snapshot, game, `run ${run} second ${move}`);
      expect(randomSpy).not.toHaveBeenCalled();
    }

    // The generator is biased toward empty cells, so a healthy number of the
    // random Moves are genuinely ineffective; make sure we actually exercised
    // the property rather than skipping every case.
    expect(ineffectiveSeen).toBeGreaterThan(0);
  });

  test('concrete: a fully-blocked board stays identical across repeated moveLeft calls', () => {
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
    game.moveLeft();
    game.moveLeft();

    assertMatchesSnapshot(snapshot, game, 'concrete fully-blocked repeated moveLeft');
    expect(randomSpy).not.toHaveBeenCalled();
  });
});
