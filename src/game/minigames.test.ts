import { describe, expect, it } from 'vitest';
import type { SegmentNumber } from '../board/geometry.ts';
import { completedTurns, missesOnTakeout } from './autoScore.ts';
import { correctDart, isX01Config, replay } from './games.ts';
import { replayMini, targetOf, type MiniConfig, type MiniGame } from './minigames.ts';
import type { Dart } from './x01.ts';

const S = (segment: SegmentNumber): Dart => ({ segment, multiplier: 1 });
const D = (segment: SegmentNumber): Dart => ({ segment, multiplier: 2 });
const T = (segment: SegmentNumber): Dart => ({ segment, multiplier: 3 });
const BULL: Dart = { segment: 25, multiplier: 2 };
const OUTER: Dart = { segment: 25, multiplier: 1 };
const MISS: Dart = { segment: 0, multiplier: 0 };
const NOTHING = [MISS, MISS, MISS];

const config = (game: MiniGame, players = 2): MiniConfig => ({ game, players: ['A', 'B', 'C', 'D'].slice(0, players) });
const times = (n: number, darts: Dart[]) => Array.from({ length: n }, () => darts).flat();
const scores = (c: MiniConfig, darts: Dart[]) => replayMini(c, darts).players.map((p) => p.score);

describe('Around the Clock', () => {
  const clock = config('clock');
  it('counts only the next number, in any part of it', () => {
    const s = replayMini(clock, [S(1), S(3), T(2)]);
    expect(s.players[0]?.score).toBe(2);
    expect(s.turns[0]).toMatchObject({ scored: 2, checkout: false });
    expect(targetOf(s, 0)).toBe(3);
    expect(s.current).toBe(1);
    expect(targetOf(s)).toBe(1);
  });
  it('ends with either bull, before the turn is used up', () => {
    const numbers = Array.from({ length: 20 }, (_, i) => S((i + 1) as SegmentNumber));
    const before = replayMini(config('clock', 1), numbers);
    expect(targetOf(before)).toBe(25);
    expect(before.winner).toBeNull();
    for (const bull of [BULL, OUTER]) {
      const s = replayMini(config('clock', 1), [...numbers, bull]);
      expect(s).toMatchObject({ winner: 0, dartsInTurn: 0 });
      expect(s.turns.at(-1)?.checkout).toBe(true);
      expect(() => replayMini(config('clock', 1), [...numbers, bull, bull])).toThrow(RangeError);
    }
  });
});

describe('Cricket', () => {
  const cricket = config('cricket');
  it('closes a number with three marks and scores the rest', () => {
    const s = replayMini(cricket, [T(20), D(20), S(14)]);
    expect(s.players[0]).toMatchObject({ score: 40, marks: [3, 0, 0, 0, 0, 0, 0] });
    expect(replayMini(cricket, [D(20), T(20)]).players[0]?.score).toBe(40);
  });
  it('gives no points for a number everybody has closed', () => {
    expect(scores(cricket, [T(20), MISS, MISS, T(20), T(20), MISS])).toEqual([0, 0]);
  });
  it('gives points while one of several opponents still has it open', () => {
    expect(scores(config('cricket', 3), [T(20), MISS, MISS, T(20), T(20), MISS])).toEqual([0, 60, 0]);
  });
  it('counts the inner bull as two marks of 25', () => {
    expect(scores(cricket, [BULL, BULL])).toEqual([25, 0]);
  });
  const closing = [T(20), T(19), T(18), ...NOTHING, T(17), T(16), T(15), ...NOTHING, BULL, OUTER];
  it('is won by closing everything', () => {
    const s = replayMini(cricket, closing);
    expect(s.winner).toBe(0);
    expect(s.turns.at(-1)).toMatchObject({ checkout: true });
  });
  it('goes on while the one who closed everything is behind on points', () => {
    const behind = [MISS, MISS, MISS, T(20), T(20), MISS, ...closing];
    const s = replayMini(cricket, behind);
    expect(s.winner).toBeNull();
    // 60 points behind, and the numbers the other has open still score: 25 + 19 is not enough, 25 + 38 is.
    expect(replayMini(cricket, [...behind, OUTER, ...NOTHING, S(19)]).winner).toBeNull();
    expect(replayMini(cricket, [...behind, OUTER, ...NOTHING, D(19)]).winner).toBe(0);
  });
  it('can be played alone, without points', () => {
    const s = replayMini(config('cricket', 1), [T(20), T(20), T(19), T(18), T(17), T(16), T(15), BULL, BULL]);
    expect(s).toMatchObject({ winner: 0 });
    expect(s.players[0]?.score).toBe(0);
  });
});

describe('Shanghai', () => {
  const shanghai = config('shanghai');
  it('counts only the number of the round', () => {
    expect(scores(shanghai, [T(1), S(2), S(1), S(1), MISS, MISS, T(2), S(1), MISS])).toEqual([10, 1]);
  });
  it('is won at once by single, double and treble in one turn', () => {
    const s = replayMini(shanghai, [...NOTHING, D(1), S(1), T(1)]);
    expect(s.winner).toBe(1);
    expect(s.turns.at(-1)?.checkout).toBe(true);
    expect(replayMini(shanghai, [D(1), S(1), D(1)]).winner).toBeNull();
  });
  it('goes on with the next number after a tie', () => {
    const s = replayMini(shanghai, times(14, NOTHING));
    expect(s).toMatchObject({ winner: null, round: 8, tied: [0, 1] });
    expect(targetOf(s)).toBe(8);
    expect(replayMini(shanghai, [...times(14, NOTHING), S(8), MISS, MISS, ...NOTHING]).winner).toBe(0);
  });
  it('stays on the bull after 20, however long nobody hits', () => {
    expect(targetOf(replayMini(shanghai, times(44, NOTHING)))).toBe(25);
  });
});

describe('High Score', () => {
  it('adds up everything for eight rounds', () => {
    const c = config('highscore');
    const darts = times(8, [T(20), S(5), BULL, S(1), S(1), S(1)]);
    expect(replayMini(c, darts.slice(0, -1))).toMatchObject({ winner: null, round: 8, dartsInTurn: 2 });
    const s = replayMini(c, darts);
    expect(s.winner).toBe(0);
    expect(s.players.map((p) => p.score)).toEqual([920, 24]);
    // Nothing cut short, so no special mention.
    expect(s.turns.at(-1)?.checkout).toBe(false);
  });
  it('lets only those who share the lead play on', () => {
    const c = config('highscore', 3);
    const tie = times(8, [S(20), S(20), S(20), S(1), S(1), S(1), S(20), S(20), S(20)]);
    const s = replayMini(c, tie);
    expect(s).toMatchObject({ winner: null, tied: [0, 2], current: 0 });
    expect(replayMini(c, [...tie, ...NOTHING]).current).toBe(2);
    expect(replayMini(c, [...tie, ...NOTHING, ...NOTHING])).toMatchObject({ winner: null, current: 0, round: 10 });
    expect(replayMini(c, [...tie, ...NOTHING, S(1), MISS, MISS]).winner).toBe(2);
  });
  it('ends after the rounds when played alone', () => {
    expect(replayMini(config('highscore', 1), times(8, NOTHING)).winner).toBe(0);
  });
});

describe('all games together', () => {
  it('takes a config without a game for X01', () => {
    expect(isX01Config({ startScore: 501, players: ['A'], inRule: 'straight', outRule: 'double' })).toBe(true);
    expect(isX01Config(config('clock'))).toBe(false);
  });
  it('corrects a dart, which can take back a win', () => {
    const c = config('shanghai');
    const won = [S(1), D(1), T(1)];
    const fixed = correctDart(c, won, 2, S(1));
    expect(replay(c, fixed).winner).toBeNull();
    expect(replay(c, correctDart(c, fixed, 2, T(1))).winner).toBe(0);
  });
  it('drops the darts after one that wins because an earlier one was corrected', () => {
    const c = config('clock', 1);
    const start = Array.from({ length: 18 }, (_, i) => S((i + 1) as SegmentNumber));
    // Next in turn would be 19, 20 and bull.
    const darts = [...start, MISS, S(20), OUTER];
    expect(replay(c, correctDart(c, darts, 18, S(19))).winner).toBe(0);
    const x01 = { startScore: 60, players: ['A', 'B'], inRule: 'straight', outRule: 'double' } as const;
    // 20 left after the correction: D10 wins, and the third dart was never thrown.
    expect(correctDart(x01, [S(1), D(10), S(5)], 0, D(20))).toEqual([D(20), D(10)]);
  });
  it('fills up a turn when the darts are pulled out', () => {
    const s = replayMini(config('clock'), [S(1)]);
    expect(missesOnTakeout(s, completedTurns(s), 3)).toBe(2);
  });
});
