// SVG path helpers for drawing the board. Pure: shared by the app's board view and
// scripts/brand.ts. SVG's y axis points down, board y points up: svgY = cy − boardY.

import { SEGMENT_ANGLE_DEG, SEGMENTS } from './geometry.ts';

const f = (n: number) => Number(n.toFixed(3));

/** Point at radius r and clockwise angle deg from the top, as "x y" in SVG coordinates. */
export function svgPoint(cx: number, cy: number, r: number, deg: number): string {
  const rad = (deg * Math.PI) / 180;
  return `${f(cx + r * Math.sin(rad))} ${f(cy - r * Math.cos(rad))}`;
}

/** Ring sector between radii ri < ro, from angle a0 clockwise to a1. */
export function sectorPath(cx: number, cy: number, ri: number, ro: number, a0: number, a1: number): string {
  return (
    `M${svgPoint(cx, cy, ro, a0)} A${f(ro)} ${f(ro)} 0 0 1 ${svgPoint(cx, cy, ro, a1)} ` +
    `L${svgPoint(cx, cy, ri, a1)} A${f(ri)} ${f(ri)} 0 0 0 ${svgPoint(cx, cy, ri, a0)} Z`
  );
}

/** The 20 sectors of one ring, in board order starting at the 20 (index 0). */
export function ringSectors(cx: number, cy: number, ri: number, ro: number): string[] {
  return SEGMENTS.map((_, i) => {
    const mid = i * SEGMENT_ANGLE_DEG;
    return sectorPath(cx, cy, ri, ro, mid - SEGMENT_ANGLE_DEG / 2, mid + SEGMENT_ANGLE_DEG / 2);
  });
}
