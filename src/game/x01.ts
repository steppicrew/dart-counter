// X01 (301, 501, …) for one leg. Pure: no DOM, no clock, no randomness.
//
// The game is stored as the list of darts thrown, and the state is rebuilt by
// replaying them. Correcting a dart (tap-to-fix, or fusion changing its mind) is
// then just editing one entry and replaying; undo is dropping the last one.

import type { Hit } from '../board/geometry.ts';

export type InRule = 'straight' | 'double';
/** master = finish on a double or a treble. */
export type OutRule = 'straight' | 'double' | 'master';

export interface X01Config {
  startScore: number;
  players: readonly string[];
  inRule: InRule;
  outRule: OutRule;
}

/** What the game needs from a dart. A miss is segment 0, multiplier 0. */
export type Dart = Pick<Hit, 'segment' | 'multiplier'>;

export interface Turn {
  player: number;
  darts: Dart[];
  /** Points that counted this turn; 0 on a bust. */
  scored: number;
  bust: boolean;
  checkout: boolean;
  /** Remaining score of this player after the turn. */
  remaining: number;
}

export interface PlayerState {
  name: string;
  remaining: number;
  /** False until a double-in rule is satisfied. Always true for straight-in. */
  opened: boolean;
}

export interface X01State {
  config: X01Config;
  players: PlayerState[];
  /** Completed turns, then the turn in progress (if it has darts) last. */
  turns: Turn[];
  /** Player to throw the next dart. */
  current: number;
  /** Darts already thrown in the current turn (0–2 while the game runs). */
  dartsInTurn: number;
  winner: number | null;
}

export const DARTS_PER_TURN = 3;

export function dartScore(d: Dart): number {
  return d.segment * d.multiplier;
}

function isDouble(d: Dart): boolean {
  // The inner bull (segment 25, multiplier 2) is a double.
  return d.multiplier === 2;
}

function canFinishWith(d: Dart, outRule: OutRule): boolean {
  switch (outRule) {
    case 'straight':
      return true;
    case 'double':
      return isDouble(d);
    case 'master':
      return d.multiplier === 2 || d.multiplier === 3;
  }
}

/** Lowest remaining score the out rule can still finish from; below it is a bust. */
function minFinishable(outRule: OutRule): number {
  return outRule === 'straight' ? 1 : 2;
}

export function validateConfig(config: X01Config): void {
  if (!Number.isInteger(config.startScore) || config.startScore < 2) {
    throw new RangeError(`startScore must be an integer ≥ 2, got ${config.startScore}`);
  }
  if (config.players.length === 0) throw new RangeError('at least one player is required');
}

export function replay(config: X01Config, darts: readonly Dart[]): X01State {
  validateConfig(config);

  const players: PlayerState[] = config.players.map((name) => ({
    name,
    remaining: config.startScore,
    opened: config.inRule === 'straight',
  }));
  const turns: Turn[] = [];
  let current = 0;
  let winner: number | null = null;
  let turn: Turn | null = null;
  // Restored on a bust: the score and opened flag at the start of the turn.
  let turnStart = { remaining: config.startScore, opened: false };

  for (const [i, dart] of darts.entries()) {
    if (winner !== null) throw new RangeError(`dart ${i} thrown after the game was won`);
    const player = players[current];
    if (!player) throw new Error('unreachable: current player out of range');

    if (!turn) {
      turn = { player: current, darts: [], scored: 0, bust: false, checkout: false, remaining: player.remaining };
      turns.push(turn);
      turnStart = { remaining: player.remaining, opened: player.opened };
    }
    turn.darts.push(dart);

    if (!player.opened && isDouble(dart)) player.opened = true;
    if (player.opened) {
      const after = player.remaining - dartScore(dart);
      if (after === 0 && canFinishWith(dart, config.outRule)) {
        player.remaining = 0;
        turn.checkout = true;
        winner = current;
      } else if (after < minFinishable(config.outRule)) {
        // Below zero, exactly zero on a wrong dart, or a leftover the out rule can't finish.
        player.remaining = turnStart.remaining;
        player.opened = turnStart.opened;
        turn.bust = true;
      } else {
        player.remaining = after;
      }
    }

    turn.remaining = player.remaining;
    turn.scored = turnStart.remaining - player.remaining;

    if (turn.bust || turn.checkout || turn.darts.length === DARTS_PER_TURN) {
      turn = null;
      if (winner === null) current = (current + 1) % players.length;
    }
  }

  return {
    config,
    players,
    turns,
    current,
    dartsInTurn: turn?.darts.length ?? 0,
    winner,
  };
}
