// The games besides X01: Around the Clock, Cricket, Shanghai and High Score. Pure, and
// built like X01: the state is always replayed from the list of darts, so that undo and
// correcting a dart work the same way in every game. Any number of players, also one.

import { dartScore, DARTS_PER_TURN, type Dart, type Turn } from './x01.ts';

export const MINI_GAMES = ['clock', 'cricket', 'shanghai', 'highscore'] as const;
export type MiniGame = (typeof MINI_GAMES)[number];

export interface MiniConfig {
  game: MiniGame;
  players: readonly string[];
}

/** Around the Clock: 1 to 20 in turn, then the bull. */
export const CLOCK_TARGETS = 21;
/** The numbers that count in Cricket, as segments. Three marks close one. */
export const CRICKET_NUMBERS = [20, 19, 18, 17, 16, 15, 25] as const;
export const MARKS_TO_CLOSE = 3;

/** Rounds until the winner is decided. If several lead then, they go on until one is ahead. */
const ROUNDS = { shanghai: 7, highscore: 8 } as const;

export interface MiniPlayer {
  name: string;
  /** Points; in Around the Clock, how many of the targets are done. */
  score: number;
  /** Cricket: marks per number, at most three, in the order of CRICKET_NUMBERS. Else empty. */
  marks: number[];
  dartsThrown: number;
}

export interface MiniState {
  config: MiniConfig;
  players: MiniPlayer[];
  /** Completed turns, then the turn in progress (if it has darts) last. */
  turns: Turn[];
  current: number;
  dartsInTurn: number;
  /** With one player: that player, once the game is over. */
  winner: number | null;
  /** Counted from 1. */
  round: number;
  /** Null if the game goes on until somebody is done. */
  rounds: number | null;
  /** Who plays on because they shared the lead after the last round. Empty before that. */
  tied: number[];
}

/** The segment to hit now, or null if several count. 25 is the bull. */
export function targetOf(state: MiniState, player = state.current): number | null {
  switch (state.config.game) {
    case 'clock':
      return clockTarget(state.players[player]?.score ?? 0);
    case 'shanghai':
      return shanghaiTarget(state.round);
    case 'cricket':
    case 'highscore':
      return null;
  }
}

/** After the last target it stays the bull. */
const clockTarget = (done: number) => (done < 20 ? done + 1 : 25);
/** Tied players just go on to the next number, and from 20 to the bull. */
const shanghaiTarget = (round: number) => (round <= 20 ? round : 25);

export function replayMini(config: MiniConfig, darts: readonly Dart[]): MiniState {
  if (config.players.length === 0) throw new RangeError('at least one player is required');
  const players: MiniPlayer[] = config.players.map((name) => ({
    name,
    score: 0,
    marks: config.game === 'cricket' ? CRICKET_NUMBERS.map(() => 0) : [],
    dartsThrown: 0,
  }));
  const rounds = config.game === 'shanghai' || config.game === 'highscore' ? ROUNDS[config.game] : null;
  const turns: Turn[] = [];
  let playing = players.map((_, i) => i);
  let tied: number[] = [];
  let current = 0;
  let round = 1;
  let winner: number | null = null;
  let turn: Turn | null = null;

  for (const [i, dart] of darts.entries()) {
    if (winner !== null) throw new RangeError(`dart ${i} thrown after the game was won`);
    const player = players[current];
    if (!player) throw new Error('unreachable: current player out of range');
    if (!turn) {
      turn = { player: current, firstDart: i, darts: [], scored: 0, bust: false, checkout: false };
      turns.push(turn);
    }
    turn.darts.push(dart);
    player.dartsThrown += 1;

    const before = player.score;
    let won = false;
    switch (config.game) {
      case 'clock':
        if (dart.segment === clockTarget(player.score)) player.score += 1;
        won = player.score === CLOCK_TARGETS;
        break;
      case 'cricket':
        won = throwCricket(players, player, dart);
        break;
      case 'shanghai': {
        const target = shanghaiTarget(round);
        if (dart.segment === target) player.score += dartScore(dart);
        won = isShanghai(turn.darts, target);
        break;
      }
      case 'highscore':
        player.score += dartScore(dart);
        break;
    }
    turn.scored += player.score - before;

    if (won) {
      turn.checkout = true;
      winner = current;
      turn = null;
    } else if (turn.darts.length === DARTS_PER_TURN) {
      turn = null;
      const next = playing[playing.indexOf(current) + 1];
      if (next !== undefined) {
        current = next;
        continue;
      }
      // Everybody has thrown.
      if (rounds !== null && round >= rounds) {
        const best = Math.max(...playing.map((p) => players[p]?.score ?? 0));
        const leaders = playing.filter((p) => players[p]?.score === best);
        if (leaders.length === 1) {
          winner = leaders[0] ?? null;
          current = winner ?? current;
          continue;
        }
        playing = tied = leaders;
      }
      round += 1;
      current = playing[0] ?? 0;
    }
  }

  return { config, players, turns, current, dartsInTurn: turn?.darts.length ?? 0, winner, round, rounds, tied };
}

/** Single, double and treble of the same number in one turn. */
function isShanghai(darts: readonly Dart[], target: number): boolean {
  return [1, 2, 3].every((m) => darts.some((d) => d.segment === target && d.multiplier === m));
}

/** Enters the dart; true if the player has closed everything and nobody has more points. */
function throwCricket(players: readonly MiniPlayer[], player: MiniPlayer, dart: Dart): boolean {
  const n = CRICKET_NUMBERS.findIndex((segment) => segment === dart.segment);
  if (n >= 0) {
    const marks = (player.marks[n] ?? 0) + dart.multiplier;
    player.marks[n] = Math.min(marks, MARKS_TO_CLOSE);
    // What goes beyond three marks scores while an opponent still has the number open.
    const open = players.some((p) => p !== player && (p.marks[n] ?? 0) < MARKS_TO_CLOSE);
    if (open) player.score += Math.max(0, marks - MARKS_TO_CLOSE) * dart.segment;
  }
  return player.marks.every((m) => m === MARKS_TO_CLOSE) && players.every((p) => p.score <= player.score);
}
