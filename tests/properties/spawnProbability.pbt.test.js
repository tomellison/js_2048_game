/* eslint-disable max-len */
'use strict';

/**
 * Property 8: Spawn probability.
 *
 * Over many spawns, the proportion of `4`s approaches 10% (and the proportion
 * of `2`s approaches 90%). This is a statistical property, so it is asserted
 * with a tolerance band rather than an exact value.
 *
 * Validates: Requirements 4.2
 *
 * Unlike the other property tests in this suite, this one intentionally uses
 * the REAL RNG (`Math.random`, exercised indirectly through the Game's tile
 * spawner) over a large sample. fast-check is not a dependency of this
 * repository; the statistical nature of this property does not need a shrinking
 * generator anyway - it needs volume.
 *
 * How spawns are observed: `start()` places exactly two Random_Tiles. When the
 * Game is constructed with the default (all-zero) board, the board is empty
 * before `start()`, so after `start()` every non-zero cell is exactly one of
 * the two freshly spawned tiles (value 2 or 4). Repeating across many fresh
 * games yields a large, clean sample of independent spawn values produced by
 * the documented value rule (4 at 10%, else 2).
 */

const Game = require('../../src/modules/Game.class');

// Large sample so the observed proportion is tightly concentrated around 0.10.
// Each start() on an empty board contributes exactly 2 spawned values, so
// NUM_GAMES games yield 2 * NUM_GAMES spawns.
const NUM_GAMES = 4000;
const EXPECTED_SAMPLE_SIZE = NUM_GAMES * 2; // 8000 spawns.

// Target probability of a 4 and the allowed deviation. With ~8000 samples the
// standard deviation of the observed proportion is ~0.0034, so a 0.03 band is
// ~9 sigma wide and effectively never trips on correct behavior, while still
// catching a genuinely wrong ratio (e.g. 50/50 or 0%).
const TARGET_FOUR_PROBABILITY = 0.1;
const TOLERANCE = 0.03;

/**
 * Collects every spawned tile value across many fresh games.
 *
 * @returns {number[]} A flat list of spawned values (each 2 or 4).
 */
function collectSpawnedValues() {
  const values = [];

  for (let i = 0; i < NUM_GAMES; i++) {
    const game = new Game();

    game.start();

    // The board started empty, so all non-zero cells are spawned tiles.
    for (const cell of game.getState().flat()) {
      if (cell !== 0) {
        values.push(cell);
      }
    }
  }

  return values;
}

describe('Property 8: Spawn probability (Requirements 4.2)', () => {
  test(`proportion of 4s approaches ${TARGET_FOUR_PROBABILITY} within +/-${TOLERANCE} over ~${EXPECTED_SAMPLE_SIZE} real-RNG spawns`, () => {
    const values = collectSpawnedValues();

    // Sanity: start() on an empty board spawns exactly two tiles per game.
    expect(values).toHaveLength(EXPECTED_SAMPLE_SIZE);

    // Every spawned value must be a 2 or a 4 (no other values, no zeros).
    const twos = values.filter((value) => value === 2).length;
    const fours = values.filter((value) => value === 4).length;

    expect(twos + fours).toBe(values.length);

    const fourProportion = fours / values.length;
    const twoProportion = twos / values.length;

    // The proportion of 4s approaches 10% within tolerance...
    expect(fourProportion).toBeGreaterThanOrEqual(
      TARGET_FOUR_PROBABILITY - TOLERANCE,
    );
    expect(fourProportion).toBeLessThanOrEqual(
      TARGET_FOUR_PROBABILITY + TOLERANCE,
    );

    // ...and, complementarily, the proportion of 2s approaches 90%.
    expect(twoProportion).toBeGreaterThanOrEqual(
      1 - TARGET_FOUR_PROBABILITY - TOLERANCE,
    );
    expect(twoProportion).toBeLessThanOrEqual(
      1 - TARGET_FOUR_PROBABILITY + TOLERANCE,
    );
  });
});
