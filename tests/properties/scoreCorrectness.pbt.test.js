/* eslint-disable max-len */
'use strict';

/**
 * Property 4: Score correctness and monotonicity.
 *
 * Validates: Requirements 3.5, 6.9
 *
 * Two things must hold across an arbitrary sequence of moves driven through the
 * public API:
 *
 *   1. Monotonicity: getScore() never decreases from one move to the next.
 *   2. Correctness: the increase in score produced by a single move equals the
 *      sum of the values of the tiles created by merges in that move.
 *
 * --- Approach / coordination note ---
 * `fast-check` is not installed in this repository, so this suite follows the
 * established repo convention (see boardShape.pbt.test.js / noDoubleMerge): a
 * deterministic, seeded hand-rolled generator loop (~100 runs) standing in for
 * a property-based runner. Seeds make any failure reproducible.
 *
 * The expected score gain for a move is computed INDEPENDENTLY of the Game's
 * internals by replicating the documented algorithm (design.md "Move
 * algorithm"): transform the pre-move board for the direction, run the
 * documented compressMergeLeft over each line, and sum `gained` across lines.
 * We snapshot the board+score BEFORE each move, compute the expected gain from
 * that pre-move board for the chosen direction, perform the move via the public
 * method, then assert `scoreAfter - scoreBefore === expectedGained` and
 * `scoreAfter >= scoreBefore`.
 *
 * The single Random_Tile spawned after an Effective_Move is always a 2 or a 4
 * and never contributes to the score, so it does not affect this comparison.
 * (A merge always reduces the non-zero tile count, so any move that produces a
 * positive `gained` necessarily changes the board and is therefore an
 * Effective_Move; an ineffective move has `gained === 0`. Hence comparing the
 * score delta to the expected gain computed from the pre-move board is valid
 * whether or not the move turns out to be effective.)
 */

const Game = require('../../src/modules/Game.class');

const BOARD_SIZE = 4;
const NUM_RUNS = 100;
const MAX_MOVES_PER_RUN = 60;
const MOVES = ['left', 'right', 'up', 'down'];
const MOVE_METHODS = {
  left: 'moveLeft',
  right: 'moveRight',
  up: 'moveUp',
  down: 'moveDown',
};

/** Small deterministic PRNG (mulberry32) for reproducible move sequences. */
function makeRng(seed) {
  let a = seed >>> 0;

  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;

    let t = Math.imul(a ^ (a >>> 15), 1 | a);

    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Reference implementation of the documented compress/merge-left algorithm.
 * Returns only the score gained (sum of values of tiles produced by merges).
 *
 * @param {number[]} row
 * @returns {number}
 */
function refGainedForLine(row) {
  const tiles = row.filter((value) => value !== 0);
  let gained = 0;
  let i = 0;

  while (i < tiles.length) {
    if (i + 1 < tiles.length && tiles[i] === tiles[i + 1]) {
      gained += tiles[i] * 2;
      i += 2;
    } else {
      i += 1;
    }
  }

  return gained;
}

/** Transpose: rows become columns. */
function transpose(board) {
  return Array.from({ length: BOARD_SIZE }, (ignoredRow, col) =>
    Array.from({ length: BOARD_SIZE }, (ignoredCol, row) => board[row][col]),
  );
}

/** Reverse every row of the board. */
function reverseRows(board) {
  return board.map((row) => [...row].reverse());
}

/**
 * Transforms the board so the requested direction reduces to a left move,
 * mirroring the documented transform table. Only the resulting LINES matter for
 * the score gain (gained is orientation-independent within a line), so we do
 * not need to untransform.
 *
 * @param {number[][]} board
 * @param {'left' | 'right' | 'up' | 'down'} direction
 * @returns {number[][]}
 */
function transformForDirection(board, direction) {
  switch (direction) {
    case 'right':
      return reverseRows(board);
    case 'up':
      return transpose(board);
    case 'down':
      return reverseRows(transpose(board));
    case 'left':
    default:
      return board.map((row) => [...row]);
  }
}

/**
 * Computes the expected score gain for a move in `direction` from the given
 * pre-move board, independently of the Game implementation.
 *
 * @param {number[][]} board
 * @param {'left' | 'right' | 'up' | 'down'} direction
 * @returns {number}
 */
function expectedGain(board, direction) {
  const lines = transformForDirection(board, direction);

  return lines.reduce((total, line) => total + refGainedForLine(line), 0);
}

describe('Property 4: Score correctness and monotonicity (Requirements 3.5, 6.9)', () => {
  test('a single move increases the score by exactly the sum of merged tiles, and the score never decreases', () => {
    for (let run = 0; run < NUM_RUNS; run++) {
      const rng = makeRng(0x5c04e + run * 0x9e3779b1);
      const game = new Game();

      game.start();

      let previousScore = game.getScore();

      // Score starts at 0 after start() (spawned tiles never score).
      expect(previousScore).toBe(0);

      for (let step = 0; step < MAX_MOVES_PER_RUN; step++) {
        // Moves are no-ops unless the game is actively playing; once the game
        // ends, the pre-move-gain comparison no longer applies (the move is
        // ignored), so stop driving this run.
        if (game.getStatus() !== 'playing') {
          break;
        }

        const direction = MOVES[Math.floor(rng() * MOVES.length)];
        const boardBefore = game.getState().map((row) => [...row]);
        const scoreBefore = game.getScore();
        const predictedGain = expectedGain(boardBefore, direction);

        game[MOVE_METHODS[direction]]();

        const scoreAfter = game.getScore();
        const delta = scoreAfter - scoreBefore;

        // Correctness: the gain equals the sum of values of tiles created by
        // merges in this move.
        expect(delta).toBe(predictedGain);

        // Monotonicity: a move never lowers the score.
        expect(scoreAfter).toBeGreaterThanOrEqual(previousScore);

        // The gain is always non-negative.
        expect(delta).toBeGreaterThanOrEqual(0);

        previousScore = scoreAfter;
      }
    }
  });

  test('concrete merges score exactly the sum of produced tiles (e.g. [2,2,4,4] left scores 4+8=12)', () => {
    const game = new Game([
      [2, 2, 4, 4],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);

    game.status = 'playing';

    const before = game.getScore();

    game.moveLeft();

    // [2,2,4,4] -> produces a 4 and an 8: gained = 12.
    expect(game.getScore() - before).toBe(12);
  });

  test('an ineffective move leaves the score unchanged', () => {
    // A single tile in the top-left corner cannot move left, so the board is
    // unchanged and no score is gained.
    const game = new Game([
      [2, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);

    game.status = 'playing';

    const before = game.getScore();

    game.moveLeft();

    expect(game.getScore()).toBe(before);
  });
});
