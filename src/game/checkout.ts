// Checkout suggestions: a dart route that finishes exactly, under the out rule.
// Pure and exhaustive (62 possible darts, at most three of them), so no lookup table
// to get wrong. Ties are broken by the routes players actually learn.

import type { SegmentNumber } from '../board/geometry.ts';
import type { Dart, OutRule } from './x01.ts';

const SEGMENTS_BY_VALUE = Array.from({ length: 20 }, (_, i) => (20 - i) as SegmentNumber);

const ALL_DARTS: Dart[] = [
  ...SEGMENTS_BY_VALUE.map((segment): Dart => ({ segment, multiplier: 3 })),
  { segment: 25, multiplier: 2 },
  { segment: 25, multiplier: 1 },
  ...SEGMENTS_BY_VALUE.map((segment): Dart => ({ segment, multiplier: 1 })),
  ...SEGMENTS_BY_VALUE.map((segment): Dart => ({ segment, multiplier: 2 })),
];

/** Doubles players aim for, best first: they split into further doubles on a miss. */
const PREFERRED_DOUBLES = [20, 16, 8, 18, 12, 10, 25, 4, 14, 6, 2];

const value = (d: Dart) => d.segment * d.multiplier;

function finishes(d: Dart, outRule: OutRule): boolean {
  if (outRule === 'straight') return d.multiplier > 0;
  if (outRule === 'master') return d.multiplier === 2 || d.multiplier === 3;
  return d.multiplier === 2;
}

/** Lower is better. Prefer common doubles to finish, and big trebles to set up. */
function cost(route: Dart[]): number {
  const last = route.at(-1);
  const finish = last ? PREFERRED_DOUBLES.indexOf(last.segment) : -1;
  let c = (finish === -1 ? 30 : finish) * 1000;
  for (const d of route.slice(0, -1)) c += ALL_DARTS.findIndex((a) => a.segment === d.segment && a.multiplier === d.multiplier);
  return c;
}

/**
 * Best route to finish `remaining` with at most `dartsLeft` darts, or null if there is
 * none (more than 170, a bogey number like 169, or too few darts left).
 */
export function suggestCheckout(remaining: number, dartsLeft: number, outRule: OutRule): Dart[] | null {
  if (remaining <= 0 || dartsLeft <= 0) return null;
  const finishers = ALL_DARTS.filter((d) => finishes(d, outRule));

  for (let n = 1; n <= Math.min(dartsLeft, 3); n++) {
    const candidates: Dart[][] = [];
    const consider = (route: Dart[]) => candidates.push(route);
    for (const last of finishers) {
      const rest = remaining - value(last);
      if (n === 1) {
        if (rest === 0) consider([last]);
      } else if (n === 2) {
        for (const a of ALL_DARTS) if (value(a) === rest) consider([a, last]);
      } else {
        for (const a of ALL_DARTS) {
          for (const b of ALL_DARTS) if (value(a) + value(b) === rest) consider([a, b, last]);
        }
      }
    }
    const best = candidates.sort((a, b) => cost(a) - cost(b))[0];
    if (best) return best;
  }
  return null;
}
