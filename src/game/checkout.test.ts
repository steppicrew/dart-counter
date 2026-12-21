import { describe, expect, it } from 'vitest';
import { suggestCheckout } from './checkout.ts';
import type { Dart } from './x01.ts';

const label = (route: Dart[] | null) =>
  route?.map((d) => (d.multiplier === 0 ? 'M' : d.segment === 25 ? (d.multiplier === 2 ? 'Bull' : '25') : `${['', 'S', 'D', 'T'][d.multiplier]}${d.segment}`)).join(' ') ?? null;

const route = (remaining: number, dartsLeft = 3, out: 'double' | 'straight' | 'master' = 'double') =>
  label(suggestCheckout(remaining, dartsLeft, out));

describe('double out', () => {
  it('finds the classic routes', () => {
    expect(route(170)).toBe('T20 T20 Bull');
    expect(route(100)).toBe('T20 D20');
    expect(route(40)).toBe('D20');
    expect(route(32)).toBe('D16');
    expect(route(50)).toBe('Bull');
    expect(route(3)).toBe('S1 D1');
  });

  it('has no route for bogey numbers, more than 170, or 1', () => {
    for (const n of [169, 168, 166, 165, 163, 162, 159, 171, 1]) expect(route(n)).toBeNull();
  });

  it('respects the darts left', () => {
    expect(route(100, 1)).toBeNull();
    expect(route(170, 2)).toBeNull();
    expect(route(110, 2)).toBe('T20 Bull');
  });

  it('every route really finishes on a double', () => {
    for (let n = 2; n <= 170; n++) {
      const r = suggestCheckout(n, 3, 'double');
      if (!r) continue;
      expect(r.reduce((s, d) => s + d.segment * d.multiplier, 0)).toBe(n);
      expect(r.at(-1)?.multiplier).toBe(2);
    }
  });
});

describe('other out rules', () => {
  it('straight out finishes on anything', () => {
    expect(route(20, 1, 'straight')).toBe('S20');
    expect(route(1, 1, 'straight')).toBe('S1');
  });

  it('master out allows a treble finish', () => {
    expect(route(60, 1, 'master')).toBe('T20');
    expect(route(180, 3, 'master')).toBe('T20 T20 T20');
  });
});
