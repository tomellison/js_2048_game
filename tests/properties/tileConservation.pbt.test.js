/* eslint-disable max-len */
'use strict';

/**
 * Property 1: Tile conservation outside merges (RNG stubbed).
 *
 * The multiset of tile values after a move equals the multiset before, except
 * that each merge replaces two tiles of value `v` with one tile of value `2v`.
 * No values appear or vanish otherwise - excluding the single spawned tile.
 *
 * Validates: Requirements 3.1, 3.2
 *
 * --- Approach / coordination note ---
 * fast-check is not a dependency of this repository, so this suite uses a
 * deterministic hand-rolled generator loop (a seeded PRNG driving ~100 random
 * scenarios) as the spec/README fallback allows. The structure mirrors a
 * property test: generate arbitrary inputs, then assert the invariant holds.
 *
 * Isolating the spawned tile (the crux of this property):
 *   After an Effective_Move the Game adds exactly one Random_Tile, which would
 *   otherwise contaminate the "conservation" comparison. We isolate it two
 *   ways that reinforce each other:
 *
 *     1. SUM/COUNT bound (stub-independent): merges combine two equals into
 *        their double, so the slide/merge step conserves the total tile sum and
 *        never increases the non-zero tile count. The ONLY change comes from the
 *        spawned tile (value 2 or 4). Hence for an effective move
 *        `sum_after - sum_before in {2, 4}` and `nonZero_after - nonZero_before
 *        === 1`; for a non-effective move both deltas are 0.
 *
 *     2. EXACT subtraction (RNG stubbed): we stub `Math.random` (funneled
 *        through the Game's private `#randomInt`/`#randomValue`) so the spawn is
 *        deterministic - a known value dropped in a known empty cell. We
 *        independently compute the expected post-slide/merge board with a
 *        reference implementation of the documented algorithm, then assert the
 *        real board equals that reference board with exactly one extra spawned
 *        tile. Removing that one tile yields a board whose multiset is exactly
 *        the reference merge of the input - i.e. conservation outside merges.
 */

const Game = require('../../src/modules/Game.class');

const SIZE = 4;
const NUM_RUNS = 100;

/**
 * Deterministic linear congruential generator so failures are reproducible.
 *
 * @param {number} seed
 * @returns {() => number} A function returning floats in [0, 1).
 */
function makeRng(seed) {
  let state = seed >>> 0;

  return function next() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;

    return state / 0x100000000;
  };
}

/**
 * Builds an arbitrary 4x4 board. The pool repeats small powers of two and zero
 * so that equal neighbors (and therefore merges) occur frequently - the
 * interesting input space for a conservation property.
 *
 * @param {() => number} rng
 * @returns {number[][]}
 */
function randomBoard(rng) {
  const pool = [0, 0, 0, 2, 2, 2, 4, 4, 8, 8, 16, 32, 64];

  return Array.from({ length: SIZE }, () =>
    Array.from({ length: SIZE }, () => pool[Math.floor(rng() * pool.length)]),
  );
}

/** Reference: slide+merge a single row toward the left (move-direction) edge. */
function refCompressMergeLeft(row) {
  const tiles = row.filter((v) => v !== 0);
  const result = [];
  let i = 0;

  while (i < tiles.length) {
    if (i + 1 < tiles.length && tiles[i] === tiles[i + 1]) {
      result.push(tiles[i] * 2);
      i += 2;
    } else {
      result.push(tiles[i]);
      i += 1;
    }
  }

  while (result.length < SIZE) {
    result.push(0);
  }

  return result;
}

const transpose = (b) => b[0].map((unused, c) => b.map((row) => row[c]));
const reverseRows = (b) => b.map((row) => [...row].reverse());

/**
 * Reference directional move (slide + merge only, NO spawn). Mirrors the
 * documented transform/untransform reduction in design.md.
 *
 * @param {number[][]} board
 * @param {'left'|'right'|'up'|'down'} direction
 * @returns {number[][]}
 */
function refMove(board, direction) {
  let working;

  switch (direction) {
    case 'right':
      working = reverseRows(board);
      break;
    case 'up':
      working = transpose(board);
      break;
    case 'down':
      working = reverseRows(transpose(board));
      break;
    default:
      working = board.map((row) => [...row]);
  }

  working = working.map((row) => refCompressMergeLeft(row));

  switch (direction) {
    case 'right':
      return reverseRows(working);
    case 'up':
      return transpose(working);
    case 'down':
      return transpose(reverseRows(working));
    default:
      return working;
  }
}

const sum = (board) => board.flat().reduce((acc, v) => acc + v, 0);
const nonZeroCount = (board) => board.flat().filter((v) => v !== 0).length;
const serialize = (board) => JSON.stringify(board);

/** Sorted multiset of the non-zero tiles on a board, for order-free compare. */
function nonZeroMultiset(board) {
  return board
    .flat()
    .filter((v) => v !== 0)
    .sort((a, b) => a - b);
}

/**
 * Finds the single cell that differs between a reference merge board and the
 * real post-move board (the spawned tile). Asserts the difference is exactly
 * one cell that was empty in the reference and holds the expected spawn value.
 *
 * @returns {{ row: number, col: number, value: number }}
 */
function locateSpawn(reference, actual, expectedValue) {
  const diffs = [];

  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (reference[r][c] !== actual[r][c]) {
        diffs.push({ row: r, col: c, value: actual[r][c] });
      }
    }
  }

  expect(diffs).toHaveLength(1);
  expect(reference[diffs[0].row][diffs[0].col]).toBe(0);
  expect(diffs[0].value).toBe(expectedValue);

  return diffs[0];
}

const MOVES = {
  left: 'moveLeft',
  right: 'moveRight',
  up: 'moveUp',
  down: 'moveDown',
};

describe('Property 1: Tile conservation outside merges (Requirements 3.1, 3.2)', () => {
  /**
   * Stub configurations for the RNG. `Math.random` is funneled through the
   * Game's private `#randomInt` (called first in the spawner) and `#randomValue`
   * (called second). A single constant return value makes both deterministic:
   *   - 0.50 -> randomValue() === 2 (0.50 < 0.1 is false); randomInt picks a
   *     fixed interior empty cell.
   *   - 0.05 -> randomValue() === 4 (0.05 < 0.1 is true); randomInt picks the
   *     first empty cell.
   */
  const STUBS = [
    { label: 'spawn value 2', randomReturn: 0.5, spawnValue: 2 },
    { label: 'spawn value 4', randomReturn: 0.05, spawnValue: 4 },
  ];

  afterEach(() => {
    jest.restoreAllMocks();
  });

  for (const stub of STUBS) {
    test(`conservation holds across ~${NUM_RUNS} stubbed moves (${stub.label})`, () => {
      const rng = makeRng(0x2048 ^ stub.spawnValue);

      jest.spyOn(Math, 'random').mockReturnValue(stub.randomReturn);

      for (let run = 0; run < NUM_RUNS; run++) {
        const direction = ['left', 'right', 'up', 'down'][
          Math.floor(rng() * 4)
        ];
        const board = randomBoard(rng);

        const game = new Game(board);

        game.status = 'playing';

        const before = game.getState().map((row) => [...row]);
        const sumBefore = sum(before);
        const nzBefore = nonZeroCount(before);

        const merged = refMove(before, direction);
        const effective = serialize(merged) !== serialize(before);

        game[MOVES[direction]]();

        const after = game.getState();

        // The slide/merge step alone conserves the total tile sum (a merge turns
        // two v's into one 2v) and never increases the non-zero count.
        expect(sum(merged)).toBe(sumBefore);
        expect(nonZeroCount(merged)).toBeLessThanOrEqual(nzBefore);

        if (!effective) {
          // Non-effective move: board, sum and tile count are untouched and no
          // tile is spawned.
          expect(serialize(after)).toBe(serialize(before));
          expect(sum(after)).toBe(sumBefore);
          expect(nonZeroCount(after)).toBe(nzBefore);
          continue;
        }

        // Effective move: the ONLY difference vs the reference merge is the one
        // spawned tile. Locate and subtract it.
        const spawn = locateSpawn(merged, after, stub.spawnValue);

        // SUM/COUNT bound (stub-independent form of the property): the only
        // change in total mass / tile count is the single spawned tile.
        expect(sum(after) - sumBefore).toBe(stub.spawnValue);
        expect([2, 4]).toContain(sum(after) - sumBefore);
        expect(nonZeroCount(after) - nzBefore).toBe(
          nonZeroCount(merged) - nzBefore + 1,
        );
        expect(nonZeroCount(after)).toBe(nonZeroCount(merged) + 1);

        // EXACT subtraction: removing the spawned tile reproduces the reference
        // merge board exactly, so the multiset after a move equals the multiset
        // before transformed solely by merges (v + v -> 2v).
        const reconstructed = after.map((row) => [...row]);

        reconstructed[spawn.row][spawn.col] = 0;
        expect(serialize(reconstructed)).toBe(serialize(merged));
        expect(nonZeroMultiset(reconstructed)).toEqual(nonZeroMultiset(merged));
      }
    });
  }

  test('concrete: merging two equal tiles replaces {v, v} with {2v}, plus one spawn', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.5); // spawn a 2.

    const game = new Game([
      [2, 2, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);

    game.status = 'playing';
    game.moveLeft();

    const after = game.getState();

    // The pair {2, 2} became {4}; total mass rose by exactly the spawned 2.
    expect(after[0][0]).toBe(4);
    expect(sum(after)).toBe(2 + 2 + 2); // 4 (merge) + 2 (spawn) = 6.
    expect(nonZeroCount(after)).toBe(2); // the merged 4 and the spawned 2.
    expect(after.flat().filter((v) => v === 8)).toHaveLength(0);
  });
});
