'use strict';

import Game from '../modules/Game.class';

const BOARD_SIZE = 4;

/**
 * Looks up every DOM node the UI_Controller needs, exactly once at startup.
 *
 * Returns `null` (after logging a clear console error) when any required
 * element is missing so the caller can abort wiring instead of throwing on
 * every later interaction.
 *
 * @returns {{
 *   cells: HTMLElement[][],
 *   score: HTMLElement,
 *   button: HTMLElement,
 *   messageStart: HTMLElement,
 *   messageWin: HTMLElement,
 *   messageLose: HTMLElement,
 * } | null}
 */
function queryElements() {
  // 16 field cells read row-major into a 4x4 mapping that matches the board.
  const rows = document.querySelectorAll('.game-field tr.field-row');
  const cells = [];

  rows.forEach((rowEl) => {
    const rowCells = rowEl.querySelectorAll('td.field-cell');

    cells.push(Array.from(rowCells));
  });

  const score = document.querySelector('.game-score');
  const button = document.querySelector('.button');
  const messageStart = document.querySelector('.message-start');
  const messageWin = document.querySelector('.message-win');
  const messageLose = document.querySelector('.message-lose');

  const hasAllCells =
    cells.length === BOARD_SIZE &&
    cells.every((row) => row.length === BOARD_SIZE);

  if (!hasAllCells) {
    // eslint-disable-next-line no-console
    console.error(
      `[2048] Expected a ${BOARD_SIZE}x${BOARD_SIZE} game field but found ` +
        `${cells.length} rows. Aborting UI wiring.`,
    );

    return null;
  }

  const missing = [];

  if (!score) {
    missing.push('.game-score');
  }

  if (!button) {
    missing.push('.button');
  }

  if (!messageStart) {
    missing.push('.message-start');
  }

  if (!messageWin) {
    missing.push('.message-win');
  }

  if (!messageLose) {
    missing.push('.message-lose');
  }

  if (missing.length > 0) {
    // eslint-disable-next-line no-console
    console.error(
      `[2048] Missing required DOM element(s): ${missing.join(', ')}. ` +
        'Aborting UI wiring.',
    );

    return null;
  }

  return {
    cells,
    score,
    button,
    messageStart,
    messageWin,
    messageLose,
  };
}

/**
 * Creates the UI_Controller: owns the single Game instance and the cached DOM
 * references, and exposes the entry points the later tasks fill in.
 *
 * Owns `render()` (task 8.2), the keyboard input layer (task 8.3), and the
 * Start/Restart button state machine (task 8.4), all kept in this closure.
 *
 * @param {Game} game The single game-logic instance to drive.
 * @param {ReturnType<typeof queryElements>} elements Cached DOM references.
 * @returns {{ init: () => void }}
 */
function createController(game, elements) {
  // Control_Button state machine position: 'start' (offers Start) or
  // 'restart' (offers Restart). Mirrors the initial `.button.start` markup.
  let buttonState = 'start';

  /**
   * Synchronizes the DOM with the current Game state.
   *
   * For every cell, writes the tile value (empty string for `0`) and rebuilds
   * its class list as the base `field-cell` plus an additional
   * `field-cell--{value}` class for non-zero tiles. Updates the score text and
   * toggles the start/win/lose messages via the `hidden` class based on the
   * current status:
   *
   * | status  | start | win  | lose |
   * |---------|-------|------|------|
   * | idle    | shown | hide | hide |
   * | playing | hide  | hide | hide |
   * | win     | hide  | shown| hide |
   * | lose    | hide  | hide | shown|
   *
   * @returns {void}
   */
  function render() {
    const state = game.getState();

    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const value = state[r][c];
        const cell = elements.cells[r][c];

        cell.textContent = value === 0 ? '' : String(value);
        // Reset to the base class, then layer the value modifier on top.
        cell.className = 'field-cell';

        if (value !== 0) {
          cell.classList.add(`field-cell--${value}`);
        }
      }
    }

    elements.score.textContent = String(game.getScore());

    const gameStatus = game.getStatus();

    elements.messageStart.classList.toggle('hidden', gameStatus !== 'idle');
    elements.messageWin.classList.toggle('hidden', gameStatus !== 'win');
    elements.messageLose.classList.toggle('hidden', gameStatus !== 'lose');
  }

  /**
   * Maps arrow-key presses to Game moves and re-renders.
   *
   * `ArrowLeft/Right/Up/Down` drive the matching `move*()` call and
   * `preventDefault()` is invoked to stop the page from scrolling. All other
   * keys are ignored. The `Game` itself guards moves while not `playing`, so a
   * no-op move simply re-renders the unchanged state.
   *
   * @param {KeyboardEvent} keyEvent
   * @returns {void}
   */
  function handleKeyDown(keyEvent) {
    switch (keyEvent.key) {
      case 'ArrowLeft':
        keyEvent.preventDefault();
        game.moveLeft();
        break;
      case 'ArrowRight':
        keyEvent.preventDefault();
        game.moveRight();
        break;
      case 'ArrowUp':
        keyEvent.preventDefault();
        game.moveUp();
        break;
      case 'ArrowDown':
        keyEvent.preventDefault();
        game.moveDown();
        break;
      default:
        return;
    }

    render();
  }

  /**
   * Drives the Control_Button Start/Restart state machine.
   *
   * In the `start` state a click starts the game, hides the start message, and
   * flips the button to `Restart`. In the `restart` state a click resets the
   * game, restores the start message, hides the win/lose messages, and flips
   * the button back to `Start`. Either transition ends with a `render()`.
   *
   * @returns {void}
   */
  function handleButtonClick() {
    if (buttonState === 'start') {
      game.start();
      elements.messageStart.classList.add('hidden');
      elements.button.classList.remove('start');
      elements.button.classList.add('restart');
      elements.button.textContent = 'Restart';
      buttonState = 'restart';
    } else {
      game.restart();
      elements.messageStart.classList.remove('hidden');
      elements.messageWin.classList.add('hidden');
      elements.messageLose.classList.add('hidden');
      elements.button.classList.remove('restart');
      elements.button.classList.add('start');
      elements.button.textContent = 'Start';
      buttonState = 'start';
    }

    render();
  }

  /**
   * Wires event listeners and performs the first render.
   *
   * @returns {void}
   */
  function init() {
    document.addEventListener('keydown', handleKeyDown);
    elements.button.addEventListener('click', handleButtonClick);
    render();
  }

  return {
    init,
    // Exposed so later tasks can reference them from one place.
    render,
    handleKeyDown,
    handleButtonClick,
  };
}

const domElements = queryElements();

if (domElements) {
  const game = new Game();
  const controller = createController(game, domElements);

  controller.init();
}
