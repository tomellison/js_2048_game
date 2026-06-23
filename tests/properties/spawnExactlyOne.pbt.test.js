/* eslint-disable max-len */
'use strict';

/**
 * Property 7: Spawn exactly one.
 *
 * An EFFECTIVE move increases the count of non-zero cells by exactly one: the
 * slide/merge step never increases the non-zero count (it slides tiles and may
 * merge pairs, which only keeps or reduces the count), and the post-move spawn
 * adds exactly one new tile. That spawned tile's value is always 2 or 4.
 *
 * Validates: Requirements 3.7, 4.2
 *
 * --- Approach / coordination note ---
 * `fast-check` is NOT installed in this repository, so (per the repo/spec
 * fallback used by the sibling property suites) this test uses a deterministic
 * hand-rolled seeded generator loop (~100 runs) instead of a shrinking
 * generator. The RNG is stubbed via `jest.spyOn(Math, 'random')` so spawns are
 * reproducible, and the spy is restored afterward.
 *
 * How the property is checked per run:
 *   1. Seed a board and put the game into `playing`.
 *   2. Snapshot the non-zero count and the board BEFORE the move.
 *   3. Compute the pure slide/merge-only result for the chosen direction by
 *      replicating the documented `compressMergeLeft` algorithm on the
 *      pre-move board (NO spawn). Count its non-zero cells.
 *   4. Call the real public move. If the slide/merge result differs from the
 *      pre-move board the move is EFFECTIVE, so assert:
 *        - non-zero count after === non-zero count of slide/merge-only + 1
 *        - the slide/merge step did not increase the non-zero count
 *        - the actual board differs from the slide/merge-only board in exactly
 *          one cell, that cell was 0 in the slide/merge result, and now holds 2
 *          or 4 (the spawned tile).
 *      If the move is NOT effective, no spawn happens (covered by Property 6);
 *      here we simply assert the non-zero count is unchanged.
 */

const Game = require('../../src/modules/Game.class');

const SIZE = 4;
const NUM_RUNS = 100;

// 0 == empty. Repeated low powers of two so adjacent equals (merges) and gaps
// (slides) - i.e. effective moves - are common in generated boards.
const TILE_POOL = [0, 0, 0, 2, 2, 4, 4, 8, 8, 16, 32, 64];

const MOVES = [
  { name: 'moveLeft', dir: 'left' },
  { name: 'moveRight', dir: 'right' },
  { name: 'moveUp', dir: 'up' },
  { name: 'moveDown', dir: 'down' },
];

/** Deterministic mulberry32 PRNG so runs (and stubbed spawns) are reproducible. */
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

/** Builds an arbitrary 4x4 board from the tile pool. */
function randomBoard(rng) {
  return Array.from({ length: SIZE }, () =>
    Array.from({ length: SIZE }, () => TILE_POOL[Math.floor(rng() * TILE_POOL.length)]),
  );
}

/** Reference slide/merge-left for one line (no spawn), matching design.md. */
function compressMergeLeft(row) {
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

function transpose(board) {
  return Array.from({ length: SIZE }, (unusedRow, col) =>
    Array.from({ length: SIZE }, (unusedCol, row) => board[row][col]),
  );
}

function reverseRows(board) {
  return board.map((row) => [...row].reverse());
}

/**
 * Pure slide/merge-only result for a whole board in a direction (NO spawn).
 * Mirrors the Game's transform -> compressMergeLeft -> untransform reduction.
 */
function slideMergeOnly(board, dir) {
  let working;

  switch (dir) {
    case 'right':
      working = reverseRows(board);
      break;
    case 'up':
      working = transpose(board);
      break;
    case 'down':
      working = reverseRows(transpose(board));
      break;
    case 'left':
    default:
      working = board.map((row) => [...row]);
      break;
  }

  working = working.map((row) => compressMergeLeft(row));

  switch (dir) {
    case 'right':
      return reverseRows(working);
    case 'up':
      return transpose(working);
    case 'down':
      return transpose(reverseRows(working));
    case 'left':
    default:
      return working;
  }
}

function nonZeroCount(board) {
  return board.reduce((sum, row) => sum + row.filter((v) => v !== 0).length, 0);
}

function serialize(board) {
  return JSON.stringify(board);
}

/** Returns the list of cells where two boards differ. */
function diffCells(a, b) {
  const diffs = [];

  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (a[r][c] !== b[r][c]) {
        diffs.push({ r, c, before: a[r][c], after: b[r][c] });
      }
    }
  }

  return diffs;
}

/**
 * Core assertion for one (board, direction) pair. Returns true when the move
 * was effective (so callers can count how many effective moves were exercised).
 */
function checkSpawnExactlyOne(seedBoard, move) {
  const game = new Game(seedBoard);

  game.status = 'playing';

  const before = game.getState().map((row) => [...row]);
  const beforeNonZero = nonZeroCount(before);
  const slideMerge = slideMergeOnly(before, move.dir);
  const slideMergeNonZero = nonZeroCount(slideMerge);

  // The slide/merge step must never INCREASE the non-zero count.
  expect(slideMergeNonZero).toBeLessThanOrEqual(beforeNonZero);

  const effective = serialize(slideMerge) !== serialize(before);

  game[move.name]();

  const after = game.getState();
  const afterNonZero = nonZeroCount(after);

  if (!effective) {
    // Not an Effective_Move: no tile is spawned (Property 6 territory), so the
    // non-zero count is unchanged.
    expect(afterNonZero).toBe(beforeNonZero);

    return false;
  }

  // Effective move: exactly one spawned tile on top of the slide/merge result.
  expect(afterNonZero).toBe(slideMergeNonZero + 1);

  // The actual board equals the slide/merge-only board plus one new tile, so it
  // differs from it in exactly one cell.
  const diffs = diffCells(slideMerge, after);

  expect(diffs).toHaveLength(1);

  const spawned = diffs[0];

  // The spawned cell was empty in the slide/merge result and now holds 2 or 4.
  expect(spawned.before).toBe(0);
  expect([2, 4]).toContain(spawned.after);

  return true;
}

describe('Property 7: Spawn exactly one (Requirements 3.7, 4.2)', () => {
  let randomSpy;

  beforeEach(() => {
    // Stub Math.random with a seeded PRNG so spawns are deterministic and
    // reproducible across runs; restored after each test.
    const rng = makeRng(0x07ade1);

    randomSpy = jest.spyOn(Math, 'random').mockImplementation(rng);
  });

  afterEach(() => {
    randomSpy.mockRestore();
  });

  it('concrete: effective move adds exactly one tile (2 or 4) over slide/merge', () => {
    // [2,2,2,2] in the top row slides/merges left to [4,4,0,0] (2 non-zero).
    const board = [
      [2, 2, 2, 2],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ];

    const wasEffective = checkSpawnExactlyOne(board, MOVES[0]);

    expect(wasEffective).toBe(true);
  });

  it('concrete: ineffective move (already packed left) spawns nothing', () => {
    // Left-packed with no equal neighbors: moveLeft changes nothing.
    const board = [
      [2, 4, 8, 16],
      [4, 8, 16, 32],
      [8, 16, 32, 64],
      [16, 32, 64, 128],
    ];

    const wasEffective = checkSpawnExactlyOne(board, MOVES[0]);

    expect(wasEffective).toBe(false);
  });

  it('holds across ~100 generated boards and directions (RNG stubbed)', () => {
    const rng = makeRng(0x2048);
    let effectiveSeen = 0;

    for (let run = 0; run < NUM_RUNS; run++) {
      const board = randomBoard(rng);
      const move = MOVES[Math.floor(rng() * MOVES.length)];

      if (checkSpawnExactlyOne(board, move)) {
        effectiveSeen += 1;
      }
    }

    // Sanity: the generator must actually exercise effective moves (otherwise
    // the core assertion would be vacuously satisfied).
    expect(effectiveSeen).toBeGreaterThan(0);
  });
});
