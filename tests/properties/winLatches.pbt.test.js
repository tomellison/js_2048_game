/* eslint-disable max-len */
'use strict';

/**
 * Property 11: Win latches.
 *
 * Once getStatus() reports 'win', it stays 'win' for every subsequent Move
 * (in any direction, in any order) until restart() is called, at which point
 * the status returns to 'idle'. This holds because the Game's #move gates on
 * status === 'playing': as soon as a 2048 tile appears the status becomes
 * 'win', and all later moves are no-ops that touch neither the board, the
 * score, nor the status.
 *
 * Validates: Requirements 5.1, 2.5
 *
 * --- Approach / coordination note ---
 * `fast-check` is NOT a dependency of this repository, so (matching the sibling
 * property suites and the repo/spec fallback) this test uses a deterministic
 * hand-rolled seeded PRNG to drive ~80 random win scenarios with random
 * follow-up move sequences, instead of a shrinking generator. The structure
 * still mirrors a property test: generate arbitrary winning setups, then assert
 * the invariant holds for every one.
 *
 * Each scenario:
 *   1. Seeds a board holding a 1024 + 1024 pair adjacent in the move direction
 *      (plus harmless low tiles that can never reach 2048), forces
 *      status = 'playing', then performs the merging Move. The merge produces a
 *      2048 tile, so #updateStatus latches the status to 'win'.
 *   2. Captures the post-win board/score, then fires a random sequence of
 *      follow-up moves and asserts after EACH one that status is still 'win'
 *      and that the board and score are unchanged (moves are gated).
 *   3. Calls restart() and asserts status returns to 'idle'.
 *
 * Math.random is stubbed so the single tile spawned by the winning Move is
 * deterministic and never itself produces a 2048; the assertions do not depend
 * on where that tile lands.
 */

const Game = require('../../src/modules/Game.class');

const SIZE = 4;
const NUM_RUNS = 80;
const MAX_FOLLOWUP_MOVES = 8;

const MOVE_METHODS = ['moveLeft', 'moveRight', 'moveUp', 'moveDown'];

/** Deterministic mulberry32 PRNG so generated scenarios are reproducible. */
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

/** Integer in the inclusive range [min, max] from the seeded PRNG. */
function rngInt(rng, min, max) {
  return Math.floor(rng() * (max - min + 1)) + min;
}

function emptyBoard() {
  return Array.from({ length: SIZE }, () =>
    Array.from({ length: SIZE }, () => 0),
  );
}

function serialize(board) {
  return JSON.stringify(board);
}

/**
 * Builds a winning scenario: a board where a single Move merges a 1024 + 1024
 * pair into 2048, along with the name of that winning Move.
 *
 * The pair is placed flush against the chosen direction's edge (so the merge is
 * guaranteed and the Move is an Effective_Move). A few low-value tiles are
 * sprinkled into other lines to vary the board without ever being able to reach
 * 2048 in this single Move.
 *
 * @param {() => number} rng Seeded PRNG.
 * @returns {{ board: number[][], winningMove: string }}
 */
function makeWinScenario(rng) {
  const board = emptyBoard();
  const direction = MOVE_METHODS[rngInt(rng, 0, MOVE_METHODS.length - 1)];
  const line = rngInt(rng, 0, SIZE - 1);

  // Place the 1024 pair adjacent and flush to the move-direction edge.
  switch (direction) {
    case 'moveLeft':
      board[line][0] = 1024;
      board[line][1] = 1024;
      break;
    case 'moveRight':
      board[line][SIZE - 1] = 1024;
      board[line][SIZE - 2] = 1024;
      break;
    case 'moveUp':
      board[0][line] = 1024;
      board[1][line] = 1024;
      break;
    case 'moveDown':
    default:
      board[SIZE - 1][line] = 1024;
      board[SIZE - 2][line] = 1024;
      break;
  }

  // Sprinkle harmless low tiles into still-empty cells (small powers of two
  // that cannot reach 2048 from this board in a single Move).
  const lowPool = [2, 4, 8, 16];
  const extras = rngInt(rng, 0, 3);

  for (let placed = 0; placed < extras; placed++) {
    const r = rngInt(rng, 0, SIZE - 1);
    const c = rngInt(rng, 0, SIZE - 1);

    if (board[r][c] === 0) {
      board[r][c] = lowPool[rngInt(rng, 0, lowPool.length - 1)];
    }
  }

  return { board, winningMove: direction };
}

describe('Property 11: Win latches (Requirements 5.1, 2.5)', () => {
  let randomSpy;

  beforeEach(() => {
    // Deterministic spawn for the single tile produced by the winning Move.
    // 0.5 keeps the spawned value at 2 (0.5 < 0.1 is false) and the index
    // selection deterministic; the property does not depend on placement.
    randomSpy = jest.spyOn(Math, 'random').mockReturnValue(0.5);
  });

  afterEach(() => {
    randomSpy.mockRestore();
  });

  /**
   * Drives one scenario to a win, then asserts the win latches across a random
   * follow-up move sequence and that restart() returns the status to 'idle'.
   *
   * @param {number[][]} board Seed board containing the 1024 pair.
   * @param {string} winningMove Move method that merges the pair into 2048.
   * @param {string[]} followups Sequence of Move method names to fire post-win.
   */
  function assertWinLatches(board, winningMove, followups) {
    const game = new Game(board);

    game.status = 'playing';

    // Trigger the win: the 1024 + 1024 merge produces a 2048 tile.
    game[winningMove]();

    expect(game.getStatus()).toBe('win');
    expect(game.getState().some((row) => row.includes(2048))).toBe(true);

    const boardAtWin = serialize(game.getState());
    const scoreAtWin = game.getScore();

    // Every subsequent Move must be a no-op: status stays 'win', and the board
    // and score are left untouched because moves are gated on 'playing'.
    for (const move of followups) {
      game[move]();

      expect(game.getStatus()).toBe('win');
      expect(serialize(game.getState())).toBe(boardAtWin);
      expect(game.getScore()).toBe(scoreAtWin);
    }

    // restart() is the only exit from the latched 'win' status.
    game.restart();

    expect(game.getStatus()).toBe('idle');
  }

  it('concrete: a 1024+1024 merge wins and the win survives further moves', () => {
    const board = [
      [1024, 1024, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ];

    assertWinLatches(board, 'moveLeft', [
      'moveRight',
      'moveUp',
      'moveDown',
      'moveLeft',
    ]);
  });

  it('concrete: restart() after a win clears the latched status to idle', () => {
    const board = [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 1024],
      [0, 0, 0, 1024],
    ];

    const game = new Game(board);

    game.status = 'playing';
    game.moveDown();

    expect(game.getStatus()).toBe('win');

    game.restart();

    expect(game.getStatus()).toBe('idle');
    expect(serialize(game.getState())).toBe(serialize(board));
    expect(game.getScore()).toBe(0);
  });

  it(`holds across ~${NUM_RUNS} generated win scenarios (RNG stubbed)`, () => {
    const rng = makeRng(0x77177); // "win"-ish seed for reproducibility.

    for (let run = 0; run < NUM_RUNS; run++) {
      const { board, winningMove } = makeWinScenario(rng);
      const followupCount = rngInt(rng, 1, MAX_FOLLOWUP_MOVES);
      const followups = [];

      for (let i = 0; i < followupCount; i++) {
        followups.push(MOVE_METHODS[rngInt(rng, 0, MOVE_METHODS.length - 1)]);
      }

      assertWinLatches(board, winningMove, followups);
    }
  });
});
