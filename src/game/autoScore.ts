// Fits what a camera sees on the board to the turns of the game. Pure.

import type { GameState } from './games.ts';

/** Turns that are over: three darts, a bust or a checkout. */
export function completedTurns(game: GameState): number {
  return game.turns.length - (game.dartsInTurn > 0 ? 1 : 0);
}

/**
 * True while the darts of a finished turn are still in the board. Darts seen then
 * don't count, for example the third dart thrown after a bust.
 * `clearedAt` is the number of completed turns when the board was last empty.
 */
export function waitingForTakeout(game: GameState, clearedAt: number): boolean {
  return completedTurns(game) > clearedAt;
}

/**
 * How many misses to enter when the darts are pulled out. A turn is three darts, so
 * the ones the camera never saw bounced out or missed the board. (If it overlooked
 * one, the player can still correct it: it is in the last turn.)
 */
export function missesOnTakeout(game: GameState, clearedAt: number, dartsPerTurn: number): number {
  if (game.winner !== null || game.dartsInTurn === 0 || waitingForTakeout(game, clearedAt)) return 0;
  return dartsPerTurn - game.dartsInTurn;
}

/** Darts that no camera placed anywhere, and that nobody tapped, left nothing to pull out. */
export function leftNothing(darts: readonly { xMm?: number | undefined }[]): boolean {
  return darts.every((d) => d.xMm === undefined);
}
