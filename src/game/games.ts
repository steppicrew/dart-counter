// All games behind one interface. What the screens, the cameras and the displays need is
// the same in every game: whose turn it is, the darts of each turn, and who has won.

import { replayMini, type MiniConfig, type MiniState } from './minigames.ts';
import { correctableTurn, replay as replayX01, type Dart, type X01Config, type X01State } from './x01.ts';

/** A config without `game` is X01: saved before there were other games. */
export type GameConfig = X01Config | MiniConfig;
export type GameState = X01State | MiniState;

export function isX01(state: GameState): state is X01State {
  return isX01Config(state.config);
}

export function isX01Config(config: GameConfig): config is X01Config {
  return config.game === undefined || config.game === 'x01';
}

export function replay(config: GameConfig, darts: readonly Dart[]): GameState {
  return isX01Config(config) ? replayX01(config, darts) : replayMini(config, darts);
}

/**
 * Replaces one dart of the correctable turn and returns the new dart list.
 *
 * A correction can end the turn earlier than before: if the new dart busts or wins,
 * the darts after it in that turn were never thrown in this version of events
 * and are dropped. (Without this they would silently become the next player's darts.)
 */
export function correctDart<D extends Dart>(config: GameConfig, darts: readonly D[], index: number, dart: D): D[] {
  const turn = correctableTurn(replay(config, darts));
  if (!turn || index < turn.firstDart || index >= darts.length) {
    throw new RangeError(`dart ${index} is not in the last turn`);
  }
  let corrected = [...darts.slice(0, index), dart];
  for (const later of [null, ...darts.slice(index + 1)]) {
    if (later) corrected = [...corrected, later];
    const ended = replay(config, corrected).turns.at(-1);
    if (ended && (ended.bust || ended.checkout)) break;
  }
  return corrected;
}
