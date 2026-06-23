/* eslint-disable max-len */
'use strict';

/**
 * Property 12: Lose correctness.
 *
 * The game's status is `lose` IF AND ONLY IF there is no empty cell AND there
 * is no adjacent equal pair in any row or column (evaluated on the board the
 * Game sees after a Random_Tile spawn). Equivalently, a board is a
 * Lose_Condition exactly when no Move in any direction would change it.
 *
 * Validates: Requirements 5.2, 5.3
 *
 * --- Approach / coordination note ---
 * `#updateStatus` is PRIVATE and only runs after an Effective_Move spawns a
 * tile (spawn-before-status ordering). It cannot be invoked directly, and
 * forcing the Game into an exact arbitrary post-spawn board is impractical
 * because the slide/merge + single spawn constrain which full boards are
 * reachable. So this suite splits its assertions into two clearly labelled
 * groups, matching the spec's guidance:
 *
 *   1. REFERENCE PREDICATE EQUIVALENCE (the ~100-run seeded loop, NO Game):
 *      An independent reference predicate
 *        isLost(board) = noEmptyCell(board) && noAdjacentEqualPair(board)
 *      is checked for equivalence against a second, independently-derived
 *      characterization of Lose_Condition - "no Move in any direction is an
 *      Effective_Move" - computed with a pure slide/merge-only reference. This
 *      validates that the documented predicate faithfully captures Requirements
 *      5.2/5.3 across many generated FULL boards (no zeros). (For full boards a
 *      Move is effective iff it merges, so "no effective move" reduces exactly
 *      to "no adjacent equal pair", which is the predicate.)
 *
 *   2. PUBLIC-API CONCRETE CASES (drive the real Game):
 *      Targeted boards are pushed through the public Move API after setting
 *      `status = 'playing'`, so the Game's own (private) status detection runs
 *      via an Effective_Move + spawn. We assert getStatus() matches isLost on
 *      the resulting board:
 *        - the repo's canonical lose scenario (one empty cell; the only Move
 *          fills it and leaves no merges) -> 'lose';
 *        - a full-but-mergeable board where a Move opens and the spawn refills
 *          but a merge remains -> NOT 'lose' (stays 'playing').
 *      `Math.random` is stubbed so the single spawn is deterministic.
 *
 * Like the sibling property suites, `fast-check` is NOT a dependency here, so
 * the equivalence portion uses a deterministic hand-rolled seeded PRNG driving
 * ~100 scenarios rather than a shrinking generator.
 */

const Game = require('../../src/modules/Game.class');

const SIZE = 4;
const NUM_RUNS = 100;

// No 0 in the pool: the equivalence loop reasons about FULL boards (see note),
// with repeated low powers of two so unmergeable and mergeable boards both
// occur frequently among the generated samples.
const FULL_TILE_POOL = [2, 2, 4, 4, 8, 8, 16, 32, 64, 128];

const MOVE_FOR_DIR = {
  left: 'moveLeft',
  right: 'moveRight',
  up: 'moveUp',
  down: 'moveDown',
};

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

/** Builds an arbitrary FULL 4x4 board (no empty cells) from the tile pool. */
function randomFullBoard(rng) {
  return Array.from({ length: SIZE }, () =>
    Array.from(
      { length: SIZE },
      () => FULL_TILE_POOL[Math.floor(rng() * FULL_TILE_POOL.length)],
    ),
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

/** Horizontal mirror: reverse each row left-to-right. */
function fliplr(board) {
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

// --- Reference predicates (independent of the Game implementation) ----------

/** True when the board contains no empty (0) cell. */
function noEmptyCell(board) {
  return board.every((row) => row.every((value) => value !== 0));
}

/** True when no two orthogonally-adjacent cells hold the same value. */
function noAdjacentEqualPair(board) {
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const value = board[r][c];

      if (c + 1 < SIZE && board[r][c + 1] === value) {
        return false;
      }

      if (r + 1 < SIZE && board[r + 1][c] === value) {
        return false;
      }
    }
  }

  return true;
}

/**
 * The documented reference predicate for Lose_Condition:
 * no empty cell AND no adjacent equal pair in any row or column.
 */
function isLost(board) {
  return noEmptyCell(board) && noAdjacentEqualPair(board);
}

/**
 * Independent characterization of Lose_Condition: NO Move in any direction is
 * an Effective_Move (the slide/merge-only board is identical to the input for
 * left, right, up, and down).
 */
function noEffectiveMoveInAnyDirection(board) {
  const target = serialize(board);

  return ['left', 'right', 'up', 'down'].every(
    (dir) => serialize(slideMergeOnly(board, dir)) === target,
  );
}

/**
 * Drives a single Move through the real Game's public API and returns the
 * resulting status and post-move board.
 *
 * The Game is constructed from `board`, forced into `playing` (so Moves are not
 * ignored), then the requested directional Move runs - which, when effective,
 * spawns one tile and triggers the Game's private status detection. The single
 * spawn is deterministic because `Math.random` is stubbed by the caller.
 *
 * @param {number[][]} board Seed board (not mutated by the caller's copy).
 * @param {'left'|'right'|'up'|'down'} dir
 * @returns {{ status: string, after: number[][] }}
 */
function playMove(board, dir) {
  const game = new Game(board);

  game.status = 'playing';
  game[MOVE_FOR_DIR[dir]]();

  return { status: game.getStatus(), after: game.getState().map((row) => [...row]) };
}

describe('Property 12: Lose correctness (Requirements 5.2, 5.3)', () => {
  // --- Group 2 fixtures: concrete boards driven through the public API ------

  // Canonical lose scenario: exactly one empty cell at [0][1]. A moveLeft
  // slides row 0 to [2,4,8,0] (the only Effective_Move change), then the
  // stubbed spawn drops a 4 into the lone remaining empty [0][3], producing a
  // FULL board with no adjacent equal pair anywhere -> 'lose'.
  const CANONICAL_LOSE_PRE_MOVE = [
    [2, 0, 4, 8],
    [4, 2, 4, 2],
    [2, 4, 8, 4],
    [4, 2, 4, 2],
  ];

  const EXPECTED_LOSE_BOARD = [
    [2, 4, 8, 4],
    [4, 2, 4, 2],
    [2, 4, 8, 4],
    [4, 2, 4, 2],
  ];

  // Full-but-mergeable board: a moveLeft merges row 0's leading 2,2 -> opens a
  // gap that the spawn refills, but the merged 4,4 (and other pairs) keep a
  // Merge available, so the post-spawn board is NOT a Lose_Condition.
  const FULL_MERGEABLE_PRE_MOVE = [
    [2, 2, 4, 8],
    [4, 8, 2, 4],
    [2, 4, 8, 2],
    [4, 2, 4, 8],
  ];

  describe('public API concrete cases (real Game status detection)', () => {
    let randomSpy;

    beforeEach(() => {
      // 0.05 < 0.1 -> spawned value is 4; with a single empty target cell the
      // (max - min + 1) index also resolves deterministically to that cell.
      randomSpy = jest.spyOn(Math, 'random').mockReturnValue(0.05);
    });

    afterEach(() => {
      randomSpy.mockRestore();
    });

    it("canonical lose: only Move fills the last empty with no merges -> 'lose'", () => {
      const { status, after } = playMove(CANONICAL_LOSE_PRE_MOVE, 'left');

      // The Game reached exactly the predicted full, unmergeable board...
      expect(serialize(after)).toBe(serialize(EXPECTED_LOSE_BOARD));
      // ...the reference predicate agrees it is a Lose_Condition...
      expect(isLost(after)).toBe(true);
      // ...and the Game's own status detection reports 'lose'.
      expect(status).toBe('lose');
    });

    it("full-but-mergeable board after a Move stays NOT lost -> 'playing'", () => {
      const { status, after } = playMove(FULL_MERGEABLE_PRE_MOVE, 'left');

      // A merge remains available, so the reference predicate is NOT lost...
      expect(isLost(after)).toBe(false);
      // ...and the Game agrees: still playing, definitely not 'lose'.
      expect(status).not.toBe('lose');
      expect(status).toBe('playing');
    });
  });

  // --- Group 1: reference predicate equivalence (no Game involved) ----------

  describe('reference predicate equivalence', () => {
    it('isLost agrees with the canonical/full-mergeable fixtures', () => {
      expect(isLost(EXPECTED_LOSE_BOARD)).toBe(true);
      expect(noEffectiveMoveInAnyDirection(EXPECTED_LOSE_BOARD)).toBe(true);

      expect(isLost(FULL_MERGEABLE_PRE_MOVE)).toBe(false);
      expect(noEffectiveMoveInAnyDirection(FULL_MERGEABLE_PRE_MOVE)).toBe(false);
    });

    it(`isLost(board) <-> no Effective_Move across ~${NUM_RUNS} full boards`, () => {
      const rng = makeRng(0x105e); // "lose"-ish seed for reproducibility.

      for (let run = 0; run < NUM_RUNS; run++) {
        const board = randomFullBoard(rng);

        // The documented predicate and the independent "no move possible"
        // characterization of Lose_Condition must agree on every board.
        expect(isLost(board)).toBe(noEffectiveMoveInAnyDirection(board));
      }
    });
  });
});
