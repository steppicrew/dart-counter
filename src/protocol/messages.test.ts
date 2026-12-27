import { describe, expect, it } from 'vitest';
import { parseMessage } from './messages.ts';

const message = (config: object, darts: object[] = []) =>
  JSON.stringify({ v: 1, type: 'game', game: { config, darts, waiting: false, watched: true, blind: [] } });
const x01 = { startScore: 501, players: ['A', 'B'], inRule: 'straight', outRule: 'double' };

describe('the game for a display', () => {
  it('passes on every game', () => {
    for (const config of [x01, { game: 'clock', players: ['A'] }, { game: 'cricket', players: ['A', 'B'] }]) {
      const parsed = parseMessage(message(config, [{ segment: 1, multiplier: 1 }]));
      expect(parsed).toMatchObject({ type: 'game', game: { config } });
    }
  });
  it('refuses games it does not know, and configs that are no game', () => {
    for (const config of [{ ...x01, game: 'golf' }, { game: 'clock' }, { game: 'clock', players: [] }, { ...x01, inRule: 'any' }]) {
      expect(parseMessage(message(config))).toBeNull();
    }
  });
});
