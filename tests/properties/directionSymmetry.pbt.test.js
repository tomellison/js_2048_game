/* eslint-disable max-len */
'use strict';

/**
 * Property 9: Direction symmetry (RNG stubbed).
 *
 * Moving left on a board equals horizontally mirroring the board, moving right,
 * then mirroring back; analogously moving up relates to moving down via a
 * vertical mirror, and each vertical move reduces to a horizontal move via
 * transpose. These relationships validate the Game's single-algorithm
 * (transform -> compressMergeLeft -> untransform) reduction: every direction is
 * the same core slide/merge viewed through a board transform.
 *
 * Concretely, for a generated board B (with the post-move spawn removed):
 *   A) Left ↔ Right  :  Left(B)  == fliplr( Right( fliplr(B) ) )
 *   D) Up   ↔ Down   :  Up(B)    == flipud( Down( flipud(B) ) )
 *   B) Up via Left   :  Up(B)    == transpose( Left( transpose(B) ) )
 *   C) Down via Right:  Down(B)  == transpose( Right( transpose(B) ) )
 * where fliplr reverses each row (horizontal mirror) and flipud reverses the
 * order of the rows (vertical mirror).
 *
 * Validates: Requirements 3.1, 3.2
 *
 * --- Approach / coordination note ---
 * `fast-check` is NOT a dependency of this repository, so (matching the sibling
 * property suites and the repo/spec fallback) this test uses a deterministic
 * hand-rolled seeded PRNG driving ~100 random scenarios instead of a shrinking
 * generator. The structure still mirrors a property test: generate arbitrary
 * boards, then assert the invariant holds for every one.
 *
 * Because a real Effective_Move spawns one tile, the two symmetric paths would
 * otherwise spawn into different cells and never compare equal. We stub
 * `Math.random` (funneled through the Game's private `#randomInt`/`#randomValue`)
 * so spawns are deterministic, then DE-SPAWN each result before comparing: the
 * spawned tile is the single cell where the real post-move board differs from a
 * reference slide/merge-only board, so zeroing that one cell recovers the pure
 * slide/merge result. We then assert the de-spawned boards from the two
 * independent Game move calls satisfy the symmetry relation above. A Game move
 * that diverged from the documented reduction would either produce more than
 * one diff cell (caught by the de-spawn assertion) or break the cross-path
 * equality (caught by the symmetry assertion).
 */

const Game = require('../../src/modules/Game.class');

const SIZE = 4;
const NUM_RUNS = 100;

// 0 == empty. Repeated low powers of two so adjacent equals (merges) and gaps
// (slides) - i.e. effective moves - are common in generated boards.
const TILE_POOL = [0, 0, 0, 2, 2, 2, 4, 4, 8, 8, 16, 32, 64];

/** Deterministic mulberry32 PRNG so generated boards are reproducible. */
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

/** Transpose: rows become columns. */
function transpose(board) {
  return Array.from({ length: SIZE }, (unusedRow, col) =>
    Array.from({ length: SIZE }, (unusedCol, row) => board[row][col]),
  );
}

/** Horizontal mirror: reverse each row left-to-right (fliplr). */
function fliplr(board) {
  return board.map((row) => [...row].reverse());
}

/** Vertical mirror: reverse the order of the rows top-to-bottom (flipud). */
function flipud(board) {
  return board.map((row) => [...row]).reverse();
}

/**
 * Pure slide/merge-only result for a whole board in a direction (NO spawn).
 * Mirrors the Game's transform -> compressMergeLeft -> untransform reduction.
 */
function slideMergeOnly(board, dir) {
  let working;

  switch (dir) {
    case 'right':
      working = fliplr(board);
      break;
    case 'up':
      working = transpose(board);
      break;
    case 'down':
      working = fliplr(transpose(board));
      break;
    case 'left':
    default:
      working = board.map((row) => [...row]);
      break;
  }

  working = working.map((row) => compressMergeLeft(row));

  switch (dir) {
    case 'right':
      return fliplr(working);
    case 'up':
      return transpose(working);
    case 'down':
      return transpose(fliplr(working));
    case 'left':
    default:
      return working;
  }
}

function serialize(board) {
  return JSON.stringify(board);
}

const MOVE_FOR_DIR = {
  left: 'moveLeft',
  right: 'moveRight',
  up: 'moveUp',
  down: 'moveDown',
};

/**
 * Runs a real Game move via the public API on a separate `playing` instance,
 * then removes the single spawned tile so the result is the pure slide/merge
 * board that can be compared across symmetric paths.
 *
 * The spawned tile is located as the one cell where the real post-move board
 * differs from the reference slide/merge-only board. For an Effective_Move that
 * difference MUST be exactly one cell, it must have been empty in the reference,
 * and it must now hold a 2 or a 4 - all asserted here so a divergent move
 * implementation is caught. A non-effective move spawns nothing and leaves the
 * board untouched.
 *
 * @param {number[][]} board Seed board (not mutated).
 * @param {'left'|'right'|'up'|'down'} dir
 * @returns {number[][]} The de-spawned (pure slide/merge) board.
 */
function moveAndDeSpawn(board, dir) {
  const game = new Game(board);

  game.status = 'playing';

  const before = game.getState().map((row) => [...row]);
  const reference = slideMergeOnly(before, dir);
  const effective = serialize(reference) !== serialize(before);

  game[MOVE_FOR_DIR[dir]]();

  const after = game.getState();

  if (!effective) {
    // Not an Effective_Move: nothing spawns and the board is unchanged.
    expect(serialize(after)).toBe(serialize(before));

    return after.map((row) => [...row]);
  }

  // Effective move: the only difference vs the reference is the spawned tile.
  const diffs = [];

  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (reference[r][c] !== after[r][c]) {
        diffs.push({ r, c, value: after[r][c] });
      }
    }
  }

  expect(diffs).toHaveLength(1);
  expect(reference[diffs[0].r][diffs[0].c]).toBe(0);
  expect([2, 4]).toContain(diffs[0].value);

  const deSpawned = after.map((row) => [...row]);

  deSpawned[diffs[0].r][diffs[0].c] = 0;

  return deSpawned;
}

describe('Property 9: Direction symmetry (Requirements 3.1, 3.2)', () => {
  let randomSpy;

  beforeEach(() => {
    // Deterministic spawns so the two symmetric move paths are reproducible.
    // The de-spawn step does not depend on WHERE the tile lands, so a constant
    // is sufficient; 0.5 yields a spawn value of 2 (0.5 < 0.1 is false).
    randomSpy = jest.spyOn(Math, 'random').mockReturnValue(0.5);
  });

  afterEach(() => {
    randomSpy.mockRestore();
  });

  /**
   * Asserts all four symmetry relations for a single board, de-spawning each
   * move so the pure slide/merge results are compared.
   */
  function assertSymmetries(board) {
    // A) Left ↔ Right via horizontal mirror.
    const left = moveAndDeSpawn(board, 'left');
    const rightMirrored = moveAndDeSpawn(fliplr(board), 'right');

    expect(serialize(left)).toBe(serialize(fliplr(rightMirrored)));

    // D) Up ↔ Down via vertical mirror.
    const up = moveAndDeSpawn(board, 'up');
    const downMirrored = moveAndDeSpawn(flipud(board), 'down');

    expect(serialize(up)).toBe(serialize(flipud(downMirrored)));

    // B) Up reduces to Left in transposed space.
    const leftTransposed = moveAndDeSpawn(transpose(board), 'left');

    expect(serialize(up)).toBe(serialize(transpose(leftTransposed)));

    // C) Down reduces to Right in transposed space.
    const down = moveAndDeSpawn(board, 'down');
    const rightTransposed = moveAndDeSpawn(transpose(board), 'right');

    expect(serialize(down)).toBe(serialize(transpose(rightTransposed)));
  }

  it('concrete: left mirrors right on a known board', () => {
    const board = [
      [2, 2, 0, 4],
      [0, 8, 8, 0],
      [4, 0, 0, 4],
      [16, 16, 2, 2],
    ];

    const left = moveAndDeSpawn(board, 'left');
    const rightMirrored = moveAndDeSpawn(fliplr(board), 'right');

    // Left slide/merge of the board, computed by hand.
    expect(left).toEqual([
      [4, 4, 0, 0],
      [16, 0, 0, 0],
      [8, 0, 0, 0],
      [32, 4, 0, 0],
    ]);
    expect(serialize(left)).toBe(serialize(fliplr(rightMirrored)));
  });

  it('concrete: up reduces to left in transposed space on a known board', () => {
    const board = [
      [2, 0, 4, 0],
      [2, 8, 4, 0],
      [0, 8, 0, 2],
      [0, 0, 0, 2],
    ];

    const up = moveAndDeSpawn(board, 'up');
    const leftTransposed = moveAndDeSpawn(transpose(board), 'left');

    expect(up).toEqual([
      [4, 16, 8, 4],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    expect(serialize(up)).toBe(serialize(transpose(leftTransposed)));
  });

  it(`holds across ~${NUM_RUNS} generated boards (RNG stubbed)`, () => {
    const rng = makeRng(0x59117); // "symm"-ish seed for reproducibility.

    for (let run = 0; run < NUM_RUNS; run++) {
      const board = randomBoard(rng);

      assertSymmetries(board);
    }
  });
});
