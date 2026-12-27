import { describe, expect, it } from 'vitest';
import { hasName, MAX_GAMES, putGame, putNames, standings, toggleName, type PastGame } from './history.ts';
import { replay as replayAny } from './games.ts';
import { replay, type Dart, type X01Config } from './x01.ts';

const config: X01Config = { players: ['Anna', 'Ben', 'Cem'], startScore: 101, inRule: 'straight', outRule: 'double' };
const past = (startedAt: number, darts: Dart[] = []): PastGame => ({ startedAt, endedAt: startedAt + 1, config, darts });
const T20: Dart = { segment: 20, multiplier: 3 };
const S1: Dart = { segment: 1, multiplier: 1 };
const S5: Dart = { segment: 5, multiplier: 1 };

describe('putGame', () => {
  it('keeps the newest first and replaces a game that is there already', () => {
    const games = putGame(putGame(putGame([], past(1)), past(3)), past(2));
    expect(games.map((g) => g.startedAt)).toEqual([3, 2, 1]);
    const again = putGame(games, past(2, [T20]));
    expect(again.map((g) => g.darts.length)).toEqual([0, 1, 0]);
  });

  it('drops the oldest when there are too many', () => {
    let games: PastGame[] = [];
    for (let i = 1; i <= MAX_GAMES + 1; i++) games = putGame(games, past(i));
    expect(games).toHaveLength(MAX_GAMES);
    expect(games.at(-1)?.startedAt).toBe(2);
  });
});

describe('names', () => {
  it('saves each name once and no empty ones', () => {
    expect(putNames(['Ben'], [' anna ', '', 'BEN', 'Anna'])).toEqual(['anna', 'Ben']);
    expect(hasName(['Ben'], ' ben')).toBe(true);
  });

  it('fills empty places first, then adds', () => {
    expect(toggleName(['', ''], 'Anna', 3)).toEqual(['Anna', '']);
    expect(toggleName(['Anna', 'Ben'], 'Cem', 3)).toEqual(['Anna', 'Ben', 'Cem']);
    expect(toggleName(['Anna', 'Ben', 'Cem'], 'Dora', 3)).toEqual(['Anna', 'Ben', 'Cem']);
  });

  it('takes a player out again, but leaves one place', () => {
    expect(toggleName(['anna ', 'Ben'], 'Anna', 3)).toEqual(['Ben']);
    expect(toggleName(['Anna'], 'Anna', 3)).toEqual(['']);
  });
});

describe('standings', () => {
  it('puts the winner first, then whoever has the least left', () => {
    const D20: Dart = { segment: 20, multiplier: 2 };
    const result = standings(replay(config, [T20, S1, D20]));
    expect(result.map((s) => [s.name, s.won, s.score])).toEqual([['Anna', true, 0], ['Ben', false, 101], ['Cem', false, 101]]);
    expect(result[0]).toMatchObject({ dartsThrown: 3, average: 101, bestTurn: 101 });
    expect(result[1]).toMatchObject({ dartsThrown: 0, average: null, bestTurn: 0 });
  });

  it('puts the most points first in the other games, then the most marks', () => {
    const miss: Dart = { segment: 0, multiplier: 0 };
    const D20: Dart = { segment: 20, multiplier: 2 };
    const highscore = standings(replayAny({ game: 'highscore', players: ['Anna', 'Ben'] }, [S1, S1, S1, T20]));
    expect(highscore.map((s) => [s.name, s.score, s.average, s.bestTurn])).toEqual([['Ben', 60, null, 60], ['Anna', 3, null, 3]]);
    const cricket = standings(replayAny({ game: 'cricket', players: ['Anna', 'Ben'] }, [miss, miss, miss, D20]));
    expect(cricket.map((s) => [s.name, s.score])).toEqual([['Ben', 0], ['Anna', 0]]);
  });

  it('works for a game nobody finished', () => {
    const result = standings(replay(config, [S1, S1, S1, T20, S1, S5]));
    expect(result.map((s) => s.name)).toEqual(['Ben', 'Anna', 'Cem']);
    expect(result.some((s) => s.won)).toBe(false);
  });
});
