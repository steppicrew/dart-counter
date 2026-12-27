// Electronic (soft-tip) boards, mapped onto the standard board. Pure.
//
// The rest of the app knows one geometry. An electronic board has the same segments, but
// thick plastic between the fields and a larger bull, so radii are stretched to match.

import { RADII } from './geometry.ts';

export type BoardKind = 'steel' | 'electronic';

/** Where the borders between the fields lie on one board, in mm, if its double ring ends at about 170. */
export type BoardRadii = Record<Exclude<keyof typeof RADII, 'board'>, number>;

/**
 * Where the borders lie on an electronic board, measured on a photo of a G-40C and scaled
 * so that its outer double edge is at 170: the middle of the plastic between two fields.
 */
export const ELECTRONIC_RADII = {
  innerBull: 9.5,
  outerBull: 21,
  trebleInner: 96,
  trebleOuter: 108.5,
  doubleInner: 159,
  doubleOuter: 170,
} as const satisfies BoardRadii;

const NAMES = ['innerBull', 'outerBull', 'trebleInner', 'trebleOuter', 'doubleInner', 'doubleOuter'] as const;

/**
 * Moves a point along its radius, so that `scoreAt` gives the field it is in on this board.
 * No two makes of steel board are alike either: `radii` are those that were measured.
 */
export function toStandard(kind: BoardKind, x: number, y: number, radii: BoardRadii = kind === 'steel' ? RADII : ELECTRONIC_RADII): { x: number; y: number } {
  const r = Math.hypot(x, y);
  if (r === 0) return { x, y };
  const k = standardRadius(r, radii) / r;
  return { x: x * k, y: y * k };
}

function standardRadius(r: number, radii: BoardRadii): number {
  let [from, to] = [0, 0];
  for (const name of NAMES) {
    const [own, standard] = [radii[name], RADII[name]];
    if (r < own) return to + ((r - from) / (own - from)) * (standard - to);
    [from, to] = [own, standard];
  }
  return to + r - from;
}
