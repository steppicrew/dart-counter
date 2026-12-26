import { describe, expect, it } from 'vitest';
import { completedTurns, leftNothing, missesOnTakeout, waitingForTakeout } from './autoScore.ts';
import { replay, type Dart } from './x01.ts';

const config = { startScore: 101, players: ['A', 'B'], inRule: 'straight', outRule: 'double' } as const;
const T20: Dart = { segment: 20, multiplier: 3 };
const S1: Dart = { segment: 1, multiplier: 1 };

describe('autoScore', () => {
  it('waits for the takeout after three darts', () => {
    expect(waitingForTakeout(replay(config, [S1, S1]), 0)).toBe(false);
    const done = replay(config, [S1, S1, S1]);
    expect(waitingForTakeout(done, 0)).toBe(true);
    expect(missesOnTakeout(done, 0, 3)).toBe(0);
    expect(waitingForTakeout(done, completedTurns(done))).toBe(false);
  });

  it('waits after a bust, so the third dart does not go to the next player', () => {
    expect(waitingForTakeout(replay(config, [T20, T20]), 0)).toBe(true);
  });

  it('adds no misses after a bust or a checkout, however few darts it took', () => {
    const bust = replay({ ...config, startScore: 32 }, [T20]);
    expect(waitingForTakeout(bust, 0)).toBe(true);
    expect(missesOnTakeout(bust, 0, 3)).toBe(0);
    const won = replay({ ...config, startScore: 32 }, [{ segment: 16, multiplier: 2 }]);
    expect(missesOnTakeout(won, 0, 3)).toBe(0);
  });

  it('fills up a short turn with misses', () => {
    expect(missesOnTakeout(replay(config, [S1]), 0, 3)).toBe(2);
    expect(missesOnTakeout(replay(config, []), 0, 3)).toBe(0);
  });

  it('does not fill up a turn entered by hand before the board was cleared', () => {
    expect(missesOnTakeout(replay(config, [S1, S1, S1, S1]), 0, 3)).toBe(0);
  });

  it('knows when there is nothing to pull out', () => {
    expect(leftNothing([{}, {}, {}])).toBe(true);
    expect(leftNothing([{}, { xMm: 3 }])).toBe(false);
  });
});
