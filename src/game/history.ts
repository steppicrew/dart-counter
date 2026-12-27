// Games played before, and the names of people who play often. Pure.
//
// A past game is kept as its config and darts, like the running one, and what the list
// shows is worked out by replaying them.

import { isX01, type GameConfig, type GameState } from './games.ts';
import { threeDartAverage, type Dart } from './x01.ts';

export interface PastGame {
  /** Milliseconds since 1970; also what identifies the game. */
  startedAt: number;
  endedAt: number;
  config: GameConfig;
  darts: Dart[];
}

/** Some months of playing. Older games are dropped. */
export const MAX_GAMES = 200;

/** Adds a game, or replaces it if it is there already. Newest first. */
export function putGame(games: readonly PastGame[], game: PastGame): PastGame[] {
  return [game, ...games.filter((g) => g.startedAt !== game.startedAt)]
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, MAX_GAMES);
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export const hasName = (names: readonly string[], name: string): boolean => names.some((n) => sameName(n, name));

/** Adds the names that are new, whatever their capitals, in alphabetical order. */
export function putNames(saved: readonly string[], names: readonly string[]): string[] {
  const all = [...saved];
  for (const name of names) {
    if (name.trim() && !hasName(all, name)) all.push(name.trim());
  }
  return all.sort((a, b) => a.localeCompare(b));
}

/**
 * Puts a saved player into the list for the next game, in the first empty place, or takes
 * them out again. The list never gets empty, nor longer than `max`.
 */
export function toggleName(players: readonly string[], name: string, max: number): string[] {
  if (hasName(players, name)) {
    const rest = players.filter((p) => !sameName(p, name));
    return rest.length > 0 ? rest : [''];
  }
  const empty = players.findIndex((p) => !p.trim());
  if (empty >= 0) return players.map((p, i) => (i === empty ? name : p));
  return players.length < max ? [...players, name] : [...players];
}

export interface Standing {
  name: string;
  won: boolean;
  /** What is left in X01, else what the player has (points, or targets in Around the Clock). */
  score: number;
  dartsThrown: number;
  /** X01 only. */
  average: number | null;
  bestTurn: number;
}

/** The winner first, then whoever was closest to winning. */
export function standings(game: GameState): Standing[] {
  const standing = (i: number, name: string, dartsThrown: number, score: number, average: number | null): Standing => ({
    name,
    won: game.winner === i,
    score,
    dartsThrown,
    average,
    bestTurn: Math.max(0, ...game.turns.filter((turn) => turn.player === i).map((turn) => turn.scored)),
  });
  if (isX01(game)) {
    return game.players
      .map((p, i) => standing(i, p.name, p.dartsThrown, p.remaining, threeDartAverage(p, game.config.startScore)))
      .sort((a, b) => Number(b.won) - Number(a.won) || a.score - b.score);
  }
  // In Cricket, marks decide between equal points.
  return game.players
    .map((p, i) => ({ marks: p.marks.reduce((sum, m) => sum + m, 0), result: standing(i, p.name, p.dartsThrown, p.score, null) }))
    .sort((a, b) => Number(b.result.won) - Number(a.result.won) || b.result.score - a.result.score || b.marks - a.marks)
    .map(({ result }) => result);
}
