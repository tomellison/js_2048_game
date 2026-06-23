'use strict';

const BOARD_SIZE = 4;

/**
 * Creates a fresh 4x4 board filled with zeros.
 *
 * @returns {number[][]}
 */
function emptyBoard() {
  const board = [];

  for (let row = 0; row < BOARD_SIZE; row++) {
    board.push(Array.from({ length: BOARD_SIZE }, () => 0));
  }

  return board;
}

/**
 * Returns a deep copy of a board so callers cannot mutate shared state.
 *
 * @param {number[][]} board
 * @returns {number[][]}
 */
function deepCopy(board) {
  return board.map((row) => [...row]);
}

/**
 * Serializes a board to a string for cheap equality comparisons.
 *
 * @param {number[][]} board
 * @returns {string}
 */
function serialize(board) {
  return JSON.stringify(board);
}

/**
 * Returns the transpose of a board (rows become columns).
 *
 * @param {number[][]} board
 * @returns {number[][]}
 */
function transpose(board) {
  const result = [];

  for (let col = 0; col < BOARD_SIZE; col++) {
    const column = [];

    for (let row = 0; row < BOARD_SIZE; row++) {
      column.push(board[row][col]);
    }

    result.push(column);
  }

  return result;
}

/**
 * Returns a copy of the board with every row reversed.
 *
 * @param {number[][]} board
 * @returns {number[][]}
 */
function reverseRows(board) {
  return board.map((row) => [...row].reverse());
}

/**
 * Slides and merges a single row toward the left (move-direction) edge.
 *
 * Zeros are dropped so non-zero tiles slide to the edge, equal neighbors are
 * merged once while scanning from the edge inward, a tile produced by a merge
 * is never merged again within the same call, and the result is padded back to
 * the board width with trailing zeros.
 *
 * @param {number[]} row A single board row.
 * @returns {{ row: number[], gained: number }}
 * The compressed/merged row and the sum of the values of all tiles produced by
 * merges in this row.
 */
function compressMergeLeft(row) {
  const tiles = row.filter((value) => value !== 0);
  const result = [];
  let gained = 0;
  let i = 0;

  while (i < tiles.length) {
    if (i + 1 < tiles.length && tiles[i] === tiles[i + 1]) {
      const merged = tiles[i] * 2;

      result.push(merged);
      gained += merged;
      i += 2;
    } else {
      result.push(tiles[i]);
      i += 1;
    }
  }

  while (result.length < BOARD_SIZE) {
    result.push(0);
  }

  return { row: result, gained };
}

/**
 * This class represents the game.
 * Now it has a basic structure, that is needed for testing.
 * Feel free to add more props and methods if needed.
 */
class Game {
  /**
   * Creates a new game instance.
   *
   * @param {number[][]} initialState
   * The initial state of the board.
   * @default
   * [[0, 0, 0, 0],
   *  [0, 0, 0, 0],
   *  [0, 0, 0, 0],
   *  [0, 0, 0, 0]]
   *
   * If passed, the board will be initialized with the provided
   * initial state.
   */
  constructor(initialState) {
    this.initialState = initialState ? deepCopy(initialState) : emptyBoard();
    this.board = deepCopy(this.initialState);
    this.score = 0;
    this.status = 'idle';
  }

  /**
   * Slides and merges all tiles toward the left edge.
   *
   * @returns {void}
   */
  moveLeft() {
    this.#move('left');
  }

  /**
   * Slides and merges all tiles toward the right edge.
   *
   * @returns {void}
   */
  moveRight() {
    this.#move('right');
  }

  /**
   * Slides and merges all tiles toward the top edge.
   *
   * @returns {void}
   */
  moveUp() {
    this.#move('up');
  }

  /**
   * Slides and merges all tiles toward the bottom edge.
   *
   * @returns {void}
   */
  moveDown() {
    this.#move('down');
  }

  /**
   * @returns {number}
   */
  getScore() {
    return this.score;
  }

  /**
   * @returns {number[][]}
   */
  getState() {
    return this.board;
  }

  /**
   * Returns the current game status.
   *
   * @returns {string} One of: 'idle', 'playing', 'win', 'lose'
   *
   * `idle` - the game has not started yet (the initial state);
   * `playing` - the game is in progress;
   * `win` - the game is won;
   * `lose` - the game is lost
   */
  getStatus() {
    return this.status;
  }

  /**
   * Starts the game.
   *
   * Sets the status to `playing`, resets the score to `0`, and places exactly
   * two Random_Tiles on the current board.
   *
   * @returns {void}
   */
  start() {
    this.status = 'playing';
    this.score = 0;
    this.#addRandomTile();
    this.#addRandomTile();
  }

  /**
   * Resets the game.
   *
   * Restores the board to a fresh deep copy of the initial state, resets the
   * score to `0`, and sets the status back to `idle`.
   *
   * @returns {void}
   */
  restart() {
    this.board = deepCopy(this.initialState);
    this.score = 0;
    this.status = 'idle';
  }

  /**
   * Places one Random_Tile in a uniformly chosen empty cell.
   *
   * Collects every empty cell, and if at least one exists picks one uniformly
   * at random and assigns it a value of `2` (90%) or `4` (10%). When no empty
   * cell exists the board is left unchanged.
   *
   * @returns {void}
   */
  #addRandomTile() {
    const empties = [];

    for (let row = 0; row < BOARD_SIZE; row++) {
      for (let col = 0; col < BOARD_SIZE; col++) {
        if (this.board[row][col] === 0) {
          empties.push({ row, col });
        }
      }
    }

    if (empties.length === 0) {
      return;
    }

    const pick = empties[this.#randomInt(0, empties.length - 1)];

    this.board[pick.row][pick.col] = this.#randomValue();
  }

  /**
   * Returns a uniformly distributed random integer in the inclusive range
   * [min, max]. Funnels `Math.random` through a single helper so tests can
   * stub it deterministically.
   *
   * @param {number} min Lower bound (inclusive).
   * @param {number} max Upper bound (inclusive).
   * @returns {number}
   */
  #randomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  /**
   * Returns the value for a freshly spawned tile: `4` with probability 10% and
   * `2` with probability 90%. Funnels `Math.random` through a single helper so
   * tests can stub it deterministically.
   *
   * @returns {number}
   */
  #randomValue() {
    return Math.random() < 0.1 ? 4 : 2;
  }

  /**
   * Performs a Move in the given direction.
   *
   * Moves are ignored unless the game is `playing`. The board is transformed so
   * every direction reduces to a left compress/merge, each row is compressed,
   * and the board is transformed back. The Move only commits (score change,
   * Random_Tile spawn, status update) when it is an Effective_Move - i.e. the
   * board actually changed. The Random_Tile is spawned BEFORE the status is
   * re-evaluated so that lose detection sees the post-spawn board.
   *
   * @param {'left' | 'right' | 'up' | 'down'} direction
   * @returns {void}
   */
  #move(direction) {
    if (this.status !== 'playing') {
      return;
    }

    const boardBefore = serialize(this.board);
    let working = this.#transform(this.board, direction);
    let gained = 0;

    working = working.map((row) => {
      const merged = compressMergeLeft(row);

      gained += merged.gained;

      return merged.row;
    });

    working = this.#untransform(working, direction);

    if (serialize(working) === boardBefore) {
      return;
    }

    this.board = working;
    this.score += gained;
    this.#addRandomTile();
    this.#updateStatus();
  }

  /**
   * Transforms the board so the requested direction can be processed as a
   * left-ward compress/merge.
   *
   * @param {number[][]} board
   * @param {'left' | 'right' | 'up' | 'down'} direction
   * @returns {number[][]}
   */
  #transform(board, direction) {
    switch (direction) {
      case 'right':
        return reverseRows(board);
      case 'up':
        return transpose(board);
      case 'down':
        return reverseRows(transpose(board));
      case 'left':
      default:
        return deepCopy(board);
    }
  }

  /**
   * Reverses the transform applied by `#transform` so the processed board is
   * mapped back to its original orientation.
   *
   * @param {number[][]} board
   * @param {'left' | 'right' | 'up' | 'down'} direction
   * @returns {number[][]}
   */
  #untransform(board, direction) {
    switch (direction) {
      case 'right':
        return reverseRows(board);
      case 'up':
        return transpose(board);
      case 'down':
        return transpose(reverseRows(board));
      case 'left':
      default:
        return board;
    }
  }

  /**
   * Re-evaluates the game status after an Effective_Move.
   *
   * Sets `win` when any cell holds `2048`; otherwise keeps `playing` while an
   * empty cell exists or any Merge is still possible; otherwise sets `lose`.
   *
   * @returns {void}
   */
  #updateStatus() {
    for (let row = 0; row < BOARD_SIZE; row++) {
      for (let col = 0; col < BOARD_SIZE; col++) {
        if (this.board[row][col] === 2048) {
          this.status = 'win';

          return;
        }
      }
    }

    if (this.#hasEmptyCell() || this.#canMergeAnywhere()) {
      this.status = 'playing';

      return;
    }

    this.status = 'lose';
  }

  /**
   * @returns {boolean} `true` when at least one cell is empty.
   */
  #hasEmptyCell() {
    return this.board.some((row) => row.some((value) => value === 0));
  }

  /**
   * @returns {boolean}
   * `true` when any two horizontally or vertically adjacent cells hold the same
   * non-zero value (a Merge is possible).
   */
  #canMergeAnywhere() {
    for (let row = 0; row < BOARD_SIZE; row++) {
      for (let col = 0; col < BOARD_SIZE; col++) {
        const value = this.board[row][col];

        if (value === 0) {
          continue;
        }

        if (col + 1 < BOARD_SIZE && this.board[row][col + 1] === value) {
          return true;
        }

        if (row + 1 < BOARD_SIZE && this.board[row + 1][col] === value) {
          return true;
        }
      }
    }

    return false;
  }

  // Add your own methods here
}

module.exports = Game;
