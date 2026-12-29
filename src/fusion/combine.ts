// Combines what several cameras say about one dart. Pure, for any number of cameras.

import { isNearWire } from '../board/nearWire.ts';
import type { Tip } from '../vision/detector.ts';

export interface FusedDart {
  xMm: number;
  yMm: number;
  /** The score may be wrong; ask the player to check. */
  unsure: boolean;
}

/**
 * Typical error of one camera, in mm. A camera knows the line the dart lies on well,
 * but may see the point end too early (grey steel on a grey wire) or too late (shadow).
 */
const ACROSS_MM = 0.8;
const ALONG_MM = 4;
/** Further off than this, in units of the errors above, a camera is mistaken. */
const OUTLIER = 3.5;
/**
 * When one of two cameras saw only the far part of a dart, the other one's tip may be this far
 * from where their lines cross. In a real game it was up to 17 mm.
 */
const CROSSING_MM = 20;

/**
 * Least squares over all cameras: in effect the point where the dart lines cross.
 * With three or more, a camera that contradicts the others is dropped. Two that
 * contradict each other are never averaged: that would be a spot nobody saw.
 */
export function combine(tips: readonly Tip[]): FusedDart {
  const [a, b] = tips;
  if (tips.length === 2 && a && b) return combineTwo(a, b);
  let used = [...tips];
  let at = solvePoint(used);
  let worst = findWorst(used, at);
  while (used.length > 2 && worst.error > OUTLIER) {
    // Which one is wrong isn't always the one furthest off: try leaving out each.
    const options = used.map((_, i) => {
      const rest = used.filter((__, j) => j !== i);
      const point = solvePoint(rest);
      return { rest, point, worst: findWorst(rest, point) };
    });
    const best = options.reduce((a, b) => (b.worst.error < a.worst.error ? b : a));
    used = best.rest;
    at = best.point;
    worst = best.worst;
  }
  const [only] = used;
  const unsure =
    used.length === 1
      ? (only?.confidence ?? 0) < 0.5 || isNearWire(at.x, at.y, 2)
      : worst.error > OUTLIER || isNearWire(at.x, at.y, 1);
  return { xMm: at.x, yMm: at.y, unsure };
}

function combineTwo(a: Tip, b: Tip): FusedDart {
  const at = solvePoint([a, b]);
  if (findWorst([a, b], at).error <= OUTLIER) return { xMm: at.x, yMm: at.y, unsure: isNearWire(at.x, at.y, 2) };
  // Both know the dart's line even if one of them took the wrong end or lost the front
  // part. So if the lines cross close to one of the tips, the dart is there.
  const cross = crossing(a, b);
  if (cross) {
    const off = Math.min(...[a, b].map((t) => Math.hypot(cross.x - t.xMm, cross.y - t.yMm)));
    if (off <= CROSSING_MM) return { xMm: cross.x, yMm: cross.y, unsure: true };
  }
  // Otherwise one of them saw something else. Believe the one that saw a dart more clearly.
  const best = b.confidence > a.confidence ? b : a;
  return { xMm: best.xMm, yMm: best.yMm, unsure: true };
}

/** Where two dart lines cross; null if they are so close to parallel that it means little. */
function crossing(a: Tip, b: Tip): { x: number; y: number } | null {
  const sin = a.axisX * b.axisY - a.axisY * b.axisX;
  if (Math.abs(sin) < 0.25) return null;
  const t = ((b.xMm - a.xMm) * b.axisY - (b.yMm - a.yMm) * b.axisX) / sin;
  return { x: a.xMm + a.axisX * t, y: a.yMm + a.axisY * t };
}

function solvePoint(tips: readonly Tip[]): { x: number; y: number } {
  let [xx, xy, yy, bx, by] = [0, 0, 0, 0, 0];
  for (const t of tips) {
    const weight = Math.max(0.1, t.confidence);
    const along = weight / ALONG_MM ** 2;
    const across = weight / ACROSS_MM ** 2;
    const { axisX: dx, axisY: dy } = t;
    const a = along * dx * dx + across * dy * dy;
    const b = (along - across) * dx * dy;
    const c = along * dy * dy + across * dx * dx;
    xx += a;
    xy += b;
    yy += c;
    bx += a * t.xMm + b * t.yMm;
    by += b * t.xMm + c * t.yMm;
  }
  const det = xx * yy - xy * xy;
  return { x: (yy * bx - xy * by) / det, y: (xx * by - xy * bx) / det };
}

function findWorst(tips: readonly Tip[], at: { x: number; y: number }): { error: number } {
  let error = 0;
  for (const t of tips) {
    const ex = at.x - t.xMm;
    const ey = at.y - t.yMm;
    const along = (ex * t.axisX + ey * t.axisY) / ALONG_MM;
    const across = (ey * t.axisX - ex * t.axisY) / ACROSS_MM;
    error = Math.max(error, Math.hypot(along, across));
  }
  return { error };
}
