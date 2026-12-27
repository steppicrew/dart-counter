import { describe, expect, it } from 'vitest';
import { GRACE_MS, parsePeriod, readRemembered, stillActive, yearlySaving, type Plan } from './entitlement.ts';

const NOW = 1_800_000_000_000;

describe('stillActive', () => {
  it('trusts the last answer for the grace period', () => {
    expect(stillActive({ active: true, atMs: NOW }, NOW)).toBe(true);
    expect(stillActive({ active: true, atMs: NOW - GRACE_MS }, NOW)).toBe(true);
    expect(stillActive({ active: true, atMs: NOW - GRACE_MS - 1 }, NOW)).toBe(false);
  });

  it('is false without a subscription', () => {
    expect(stillActive(null, NOW)).toBe(false);
    expect(stillActive({ active: false, atMs: NOW }, NOW)).toBe(false);
  });

  it('is not extended by setting the clock back', () => {
    expect(stillActive({ active: true, atMs: NOW }, NOW - 3600 * 1000)).toBe(true);
    expect(stillActive({ active: true, atMs: NOW }, NOW - 48 * 3600 * 1000)).toBe(false);
  });
});

describe('readRemembered', () => {
  it('reads what was stored and nothing else', () => {
    expect(readRemembered(JSON.stringify({ active: true, atMs: 5 }))).toEqual({ active: true, atMs: 5 });
    for (const bad of [null, '', '1', 'null', '{}', '{"active":"yes","atMs":5}']) expect(readRemembered(bad)).toBeNull();
  });
});

describe('parsePeriod', () => {
  it('reads the periods Play uses', () => {
    expect(parsePeriod('P14D')).toEqual({ count: 14, unit: 'day' });
    expect(parsePeriod('P2W')).toEqual({ count: 2, unit: 'week' });
    expect(parsePeriod('P1M')).toEqual({ count: 1, unit: 'month' });
    expect(parsePeriod('P1Y')).toEqual({ count: 1, unit: 'year' });
  });

  it('refuses the rest', () => {
    for (const bad of ['', 'P0D', 'P1M2D', 'PT1H', '14D']) expect(parsePeriod(bad)).toBeNull();
  });
});

describe('yearlySaving', () => {
  const plan = (period: string, euros: number): Plan => ({ id: period, period, price: '', priceMicros: euros * 1e6, trial: null });

  it('rounds down, so that it never promises too much', () => {
    expect(yearlySaving([plan('P1M', 3.99), plan('P1Y', 24.99)])).toBe(47);
  });

  it('is null when a year is not cheaper, or a plan is missing', () => {
    expect(yearlySaving([plan('P1M', 1), plan('P1Y', 12)])).toBeNull();
    expect(yearlySaving([plan('P1Y', 12)])).toBeNull();
  });
});
