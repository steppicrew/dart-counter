import { describe, expect, it } from 'vitest';
import {
  fieldCenter,
  polarToBoard,
  RADII,
  scoreAt,
  SEGMENT_ANGLE_DEG,
  SEGMENTS,
  segmentCenterDeg,
  type Ring,
} from './geometry.ts';

const at = (r: number, deg: number) => {
  const p = polarToBoard(r, deg);
  return scoreAt(p.x, p.y);
};

describe('axes', () => {
  // A mirrored x axis is the classic homography bug; these pin the orientation.
  it('has 20 at the top, 3 at the bottom, 6 on the right and 11 on the left', () => {
    expect(scoreAt(0, 50).segment).toBe(20);
    expect(scoreAt(0, -50).segment).toBe(3);
    expect(scoreAt(50, 0).segment).toBe(6);
    expect(scoreAt(-50, 0).segment).toBe(11);
  });

  it('runs clockwise: 1 is just right of 20, 5 just left', () => {
    expect(at(50, 18).segment).toBe(1);
    expect(at(50, -18).segment).toBe(5);
  });
});

describe('every field', () => {
  const rings = ['innerSingle', 'treble', 'outerSingle', 'double'] as const;
  const multiplier = { innerSingle: 1, treble: 3, outerSingle: 1, double: 2 } as const;

  for (const segment of SEGMENTS) {
    for (const ring of rings) {
      it(`${ring} ${segment}`, () => {
        const p = fieldCenter(segment, ring);
        expect(scoreAt(p.x, p.y)).toEqual({
          ring,
          segment,
          multiplier: multiplier[ring],
          score: segment * multiplier[ring],
        });
      });
    }
  }

  it('bulls and miss', () => {
    expect(scoreAt(0, 0)).toEqual({ ring: 'innerBull', segment: 25, multiplier: 2, score: 50 });
    expect(scoreAt(10, 5)).toEqual({ ring: 'outerBull', segment: 25, multiplier: 1, score: 25 });
    expect(scoreAt(0, 200)).toEqual({ ring: 'miss', segment: 0, multiplier: 0, score: 0 });
  });
});

describe('ring wires score the outer region', () => {
  const cases: [number, Ring, Ring][] = [
    [RADII.innerBull, 'innerBull', 'outerBull'],
    [RADII.outerBull, 'outerBull', 'innerSingle'],
    [RADII.trebleInner, 'innerSingle', 'treble'],
    [RADII.trebleOuter, 'treble', 'outerSingle'],
    [RADII.doubleInner, 'outerSingle', 'double'],
    [RADII.doubleOuter, 'double', 'miss'],
  ];

  // Off-axis angles too, so floating point from sin/cos is exercised.
  for (const deg of [0, 37, 90, 211.5]) {
    for (const [r, inside, outside] of cases) {
      it(`r=${r} at ${deg}°`, () => {
        expect(at(r, deg).ring).toBe(outside);
        expect(at(r - 0.01, deg).ring).toBe(inside);
      });
    }
  }
});

describe('radial wires score the segment clockwise of them', () => {
  for (let i = 0; i < SEGMENTS.length; i++) {
    const before = SEGMENTS[i];
    const after = SEGMENTS[(i + 1) % SEGMENTS.length];
    if (before === undefined || after === undefined) throw new Error('unreachable');
    const wireDeg = segmentCenterDeg(before) + SEGMENT_ANGLE_DEG / 2;

    it(`${before}/${after} wire → ${after}`, () => {
      expect(at(130, wireDeg).segment).toBe(after);
      expect(at(130, wireDeg - 0.01).segment).toBe(before);
    });
  }

  it('the 20/1 wire scores 1 and the 5/20 wire scores 20', () => {
    expect(at(130, 9).segment).toBe(1);
    expect(at(130, -9).segment).toBe(20);
  });
});
