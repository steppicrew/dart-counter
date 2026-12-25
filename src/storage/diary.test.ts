import { describe, expect, it } from 'vitest';
import { parseMessage } from '../protocol/messages.ts';
import { compact, formatLine } from './diary.ts';

describe('diary', () => {
  it('writes one line per entry, whatever is in it', () => {
    const at = new Date(2026, 11, 5, 9, 4, 3, 7);
    expect(formatLine(at, 'camera-1', 'saw', 'a\nb\r\nc')).toBe('2026-12-05 09:04:03.007 camera-1 saw a b c');
    expect(formatLine(at, 'host', 'lost', '')).toBe('2026-12-05 09:04:03.007 host lost');
  });

  it('shortens numbers', () => {
    expect(compact({ x: 12.3456789, n: 3, t: 'a' })).toBe('{"x":12.3457,"n":3,"t":"a"}');
  });
});

describe('log messages', () => {
  const log = (what: unknown, data: unknown) => JSON.stringify({ v: 1, type: 'log', what, data });

  it('accepts a line and refuses what is no line or far too long', () => {
    expect(parseMessage(log('saw', '{}'))).toEqual({ v: 1, type: 'log', what: 'saw', data: '{}' });
    expect(parseMessage(log('saw', 5))).toBeNull();
    expect(parseMessage(log('x'.repeat(41), '{}'))).toBeNull();
    expect(parseMessage(log('saw', 'x'.repeat(1001)))).toBeNull();
  });
});
