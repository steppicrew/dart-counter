// Electronic (soft-tip) boards, mapped onto the standard board. Pure.
//
// The rest of the app knows one geometry. An electronic board has the same segments, but
// thick plastic between the fields and a larger bull, so radii are stretched to match.

import { RADII } from './geometry.ts';

export type BoardKind = 'steel' | 'electronic';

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
} as const;

const BORDERS = [
  [0, 0],
  [ELECTRONIC_RADII.innerBull, RADII.innerBull],
  [ELECTRONIC_RADII.outerBull, RADII.outerBull],
  [ELECTRONIC_RADII.trebleInner, RADII.trebleInner],
  [ELECTRONIC_RADII.trebleOuter, RADII.trebleOuter],
  [ELECTRONIC_RADII.doubleInner, RADII.doubleInner],
  [ELECTRONIC_RADII.doubleOuter, RADII.doubleOuter],
] as const;

/** Moves a point along its radius, so that `scoreAt` gives the field it is in on `kind`. */
export function toStandard(kind: BoardKind, x: number, y: number): { x: number; y: number } {
  const r = Math.hypot(x, y);
  if (kind === 'steel' || r === 0) return { x, y };
  const k = standardRadius(r) / r;
  return { x: x * k, y: y * k };
}

function standardRadius(r: number): number {
  let [from, to] = [0, 0];
  for (const [electronic, standard] of BORDERS) {
    if (r < electronic) return to + ((r - from) / (electronic - from)) * (standard - to);
    [from, to] = [electronic, standard];
  }
  return r;
}
