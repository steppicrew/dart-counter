// Standard steel-tip board geometry (WDF dimensions), in millimetres.
//
// Board coordinates, as seen from the front: origin at the bull, +y towards 20 (up),
// +x towards 6 (right). Pixels never appear here.

/** Ring radii from the centre, in mm. Each value is the boundary between two regions. */
export const RADII = {
  innerBull: 6.35, // 12.7 mm diameter
  outerBull: 15.9, // 31.8 mm diameter
  trebleInner: 99,
  trebleOuter: 107,
  doubleInner: 162,
  doubleOuter: 170,
  /** Overall board face, for drawing. The scoring area ends at doubleOuter. */
  board: 225.5,
} as const;

/** Segment numbers clockwise starting at the top. */
export const SEGMENTS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5] as const;

export type SegmentNumber = (typeof SEGMENTS)[number];

export const SEGMENT_ANGLE_DEG = 360 / SEGMENTS.length; // 18

export type Ring = 'innerBull' | 'outerBull' | 'innerSingle' | 'treble' | 'outerSingle' | 'double' | 'miss';

export interface Hit {
  ring: Ring;
  /** 1–20, 25 for either bull, 0 for a miss. */
  segment: SegmentNumber | 25 | 0;
  multiplier: 0 | 1 | 2 | 3;
  score: number;
}

// Coordinates that land exactly on a wire are computed with floating point and may
// come out a hair short of the boundary. The nudge puts them on the side the
// tie-break rule names, and is far below anything a camera can resolve.
const EPS = 1e-9;

/**
 * Score of a dart tip at (x, y) mm.
 *
 * Exact-wire tie-break: a point on a ring wire scores the outer region, and a point
 * on a radial wire scores the segment clockwise of it (20/1 wire → 1).
 */
export function scoreAt(x: number, y: number): Hit {
  const r = Math.hypot(x, y) + EPS;

  if (r < RADII.innerBull) return { ring: 'innerBull', segment: 25, multiplier: 2, score: 50 };
  if (r < RADII.outerBull) return { ring: 'outerBull', segment: 25, multiplier: 1, score: 25 };
  if (r >= RADII.doubleOuter) return { ring: 'miss', segment: 0, multiplier: 0, score: 0 };

  const segment = segmentAt(x, y);
  const [ring, multiplier] = ringAt(r);
  return { ring, segment, multiplier, score: segment * multiplier };
}

function ringAt(r: number): [Ring, 1 | 2 | 3] {
  if (r < RADII.trebleInner) return ['innerSingle', 1];
  if (r < RADII.trebleOuter) return ['treble', 3];
  if (r < RADII.doubleInner) return ['outerSingle', 1];
  return ['double', 2];
}

/** Segment number at (x, y), ignoring the radius. */
export function segmentAt(x: number, y: number): SegmentNumber {
  // atan2(x, y) measures clockwise from +y, which is the board's 20.
  const deg = (Math.atan2(x, y) * 180) / Math.PI;
  const fromWire = (deg + SEGMENT_ANGLE_DEG / 2 + 360) % 360; // 0 at the 5/20 wire
  const index = Math.floor(fromWire / SEGMENT_ANGLE_DEG + EPS) % SEGMENTS.length;
  return SEGMENTS[index] ?? SEGMENTS[0];
}

/** Angle of a segment's centre line in degrees, clockwise from the top. */
export function segmentCenterDeg(segment: SegmentNumber): number {
  return SEGMENTS.indexOf(segment) * SEGMENT_ANGLE_DEG;
}

/** Board point at a radius and a clockwise angle from the top. */
export function polarToBoard(rMm: number, deg: number): { x: number; y: number } {
  const rad = (deg * Math.PI) / 180;
  return { x: rMm * Math.sin(rad), y: rMm * Math.cos(rad) };
}

const RING_MID_RADIUS: Record<Exclude<Ring, 'innerBull' | 'outerBull' | 'miss'>, number> = {
  innerSingle: (RADII.outerBull + RADII.trebleInner) / 2,
  treble: (RADII.trebleInner + RADII.trebleOuter) / 2,
  outerSingle: (RADII.trebleOuter + RADII.doubleInner) / 2,
  double: (RADII.doubleInner + RADII.doubleOuter) / 2,
};

/** Middle of a scoring field: where to aim, and a safe point for tap entry and test fixtures. */
export function fieldCenter(segment: SegmentNumber, ring: keyof typeof RING_MID_RADIUS): { x: number; y: number } {
  return polarToBoard(RING_MID_RADIUS[ring], segmentCenterDeg(segment));
}
