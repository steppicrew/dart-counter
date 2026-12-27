import type { Point } from '../../vision/homography.ts';

/** The handle nearest to a point, if it is within reach. */
export function nearestHandle(points: readonly Point[], at: Point, reach: number): number | null {
  const distances = points.map((h) => Math.hypot(h.x - at.x, h.y - at.y));
  const nearest = Math.min(...distances);
  return nearest < reach ? distances.indexOf(nearest) : null;
}
