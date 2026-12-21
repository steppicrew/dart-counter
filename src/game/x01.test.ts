import { describe, expect, it } from 'vitest';
import type { SegmentNumber } from '../board/geometry.ts';
import { replay, type Dart, type X01Config } from './x01.ts';

const S = (n: SegmentNumber): Dart => ({ segment: n, multiplier: 1 });
const D = (n: SegmentNumber): Dart => ({ segment: n, multiplier: 2 });
const T = (n: SegmentNumber): Dart => ({ segment: n, multiplier: 3 });
const BULL: Dart = { segment: 25, multiplier: 2 };
const OUTER_BULL: Dart = { segment: 25, multiplier: 1 };
const MISS: Dart = { segment: 0, multiplier: 0 };

const config = (overrides: Partial<X01Config> = {}): X01Config => ({
  startScore: 501,
  players: ['A', 'B'],
  inRule: 'straight',
  outRule: 'double',
  ...overrides,
});

describe('turn flow', () => {
  it('starts with the first player and full scores', () => {
    const s = replay(config(), []);
    expect(s.current).toBe(0);
    expect(s.dartsInTurn).toBe(0);
    expect(s.players.map((p) => p.remaining)).toEqual([501, 501]);
    expect(s.winner).toBeNull();
  });

  it('subtracts each dart and passes the turn after three', () => {
    const s = replay(config(), [T(20), T(20), T(20), S(1)]);
    expect(s.players[0]?.remaining).toBe(321);
    expect(s.players[1]?.remaining).toBe(500);
    expect(s.current).toBe(1);
    expect(s.dartsInTurn).toBe(1);
    expect(s.turns[0]).toMatchObject({ player: 0, scored: 180, bust: false, remaining: 321 });
  });

  it('counts misses as darts', () => {
    const s = replay(config(), [MISS, MISS, MISS]);
    expect(s.current).toBe(1);
    expect(s.players[0]?.remaining).toBe(501);
  });

  it('wraps around to the first player', () => {
    const s = replay(config(), Array<Dart>(6).fill(S(1)));
    expect(s.current).toBe(0);
    expect(s.turns).toHaveLength(2);
  });
});

describe('double out', () => {
  const at = (remaining: number) => config({ startScore: remaining, players: ['A'] });

  it('wins on a double that hits exactly zero', () => {
    const s = replay(at(40), [D(20)]);
    expect(s.winner).toBe(0);
    expect(s.turns[0]).toMatchObject({ checkout: true, scored: 40, remaining: 0 });
  });

  it('accepts the inner bull as a double', () => {
    expect(replay(at(50), [BULL]).winner).toBe(0);
  });

  it('busts on zero with a single, the outer bull or a treble', () => {
    for (const dart of [S(20), OUTER_BULL, T(10)]) {
      const remaining = dart.segment * dart.multiplier;
      const s = replay(at(remaining), [dart]);
      expect(s.winner).toBeNull();
      expect(s.turns[0]?.bust).toBe(true);
      expect(s.players[0]?.remaining).toBe(remaining);
    }
  });

  it('busts when one is left', () => {
    const s = replay(at(41), [D(20)]);
    expect(s.turns[0]?.bust).toBe(true);
    expect(s.players[0]?.remaining).toBe(41);
  });

  it('restores the score from the start of the turn, not just the last dart', () => {
    const s = replay(config({ startScore: 60, players: ['A', 'B'] }), [S(20), S(20), T(20)]);
    expect(s.players[0]?.remaining).toBe(60);
    expect(s.turns[0]).toMatchObject({ bust: true, scored: 0 });
  });

  it('ends the turn on a bust even with darts left', () => {
    const s = replay(config({ startScore: 10 }), [S(20)]);
    expect(s.current).toBe(1);
    expect(s.dartsInTurn).toBe(0);
  });

  it('rejects darts after the game is won', () => {
    expect(() => replay(at(40), [D(20), S(1)])).toThrow(RangeError);
  });

  it('keeps the winner as the current player', () => {
    const s = replay(config({ startScore: 40 }), [S(1), S(1), S(1), D(20)]);
    expect(s.winner).toBe(1);
    expect(s.current).toBe(1);
  });
});

describe('straight out', () => {
  const cfg = config({ startScore: 20, players: ['A'], outRule: 'straight' });

  it('wins on any dart hitting zero', () => {
    expect(replay(cfg, [S(20)]).winner).toBe(0);
  });

  it('allows leaving one', () => {
    const s = replay(cfg, [S(19)]);
    expect(s.turns[0]?.bust).toBe(false);
    expect(s.players[0]?.remaining).toBe(1);
  });
});

describe('master out', () => {
  const cfg = (startScore: number) => config({ startScore, players: ['A'], outRule: 'master' });

  it('wins on a treble or a double', () => {
    expect(replay(cfg(60), [T(20)]).winner).toBe(0);
    expect(replay(cfg(40), [D(20)]).winner).toBe(0);
  });

  it('busts on a single to zero and on one left', () => {
    expect(replay(cfg(20), [S(20)]).turns[0]?.bust).toBe(true);
    expect(replay(cfg(21), [S(20)]).turns[0]?.bust).toBe(true);
  });
});

describe('double in', () => {
  const cfg = config({ startScore: 501, players: ['A'], inRule: 'double' });

  it('ignores darts until a double, and counts the opening double', () => {
    const s = replay(cfg, [T(20), D(10), S(5)]);
    expect(s.players[0]?.remaining).toBe(501 - 20 - 5);
    expect(s.players[0]?.opened).toBe(true);
  });

  it('stays closed for a whole turn without a double', () => {
    const s = replay(cfg, [T(20), T(20), T(20)]);
    expect(s.players[0]?.remaining).toBe(501);
    expect(s.players[0]?.opened).toBe(false);
  });

  it('accepts the inner bull as an opening double', () => {
    expect(replay(cfg, [BULL]).players[0]?.remaining).toBe(451);
  });

  it('a bust in the opening turn closes the player again', () => {
    const s = replay(config({ startScore: 30, players: ['A'], inRule: 'double' }), [D(20)]);
    expect(s.turns[0]?.bust).toBe(true);
    expect(s.players[0]).toMatchObject({ remaining: 30, opened: false });
  });
});

describe('config', () => {
  it('rejects an empty player list and bad start scores', () => {
    expect(() => replay(config({ players: [] }), [])).toThrow(RangeError);
    expect(() => replay(config({ startScore: 1 }), [])).toThrow(RangeError);
    expect(() => replay(config({ startScore: 300.5 }), [])).toThrow(RangeError);
  });
});

describe('a full 501 leg', () => {
  it('nine-darter: 180, 180, T20 T19 D12', () => {
    const s = replay(config({ players: ['A'] }), [T(20), T(20), T(20), T(20), T(20), T(20), T(20), T(19), D(12)]);
    expect(s.winner).toBe(0);
    expect(s.turns.map((t) => t.scored)).toEqual([180, 180, 141]);
  });
});
