import { expect, it } from 'vitest';
import { fromStandard, toStandard } from './electronic.ts';
import { RADII, scoreAt } from './geometry.ts';

const score = (y: number, kind: 'steel' | 'electronic') => {
  const p = toStandard(kind, 0, y);
  return scoreAt(p.x, p.y).score;
};

it('scores the wider fields of an electronic board', () => {
  expect([0, 9, 19, 60, 97, 107, 130, 160, 169, 171].map((y) => score(y, 'electronic'))).toEqual([50, 50, 25, 20, 60, 60, 20, 40, 40, 0]);
});

it('leaves a steel board alone', () => {
  expect(toStandard('steel', 12, 97)).toEqual({ x: 12, y: 97 });
});

it('scores a steel board by its own rings', () => {
  const radii = { ...RADII, outerBull: 17.5, doubleOuter: 171.2 };
  const at = (y: number) => {
    const p = toStandard('steel', 0, y, radii);
    return scoreAt(p.x, p.y).score;
  };
  expect([17, 18, 171, 172].map(at)).toEqual([25, 20, 40, 0]);
  expect(toStandard('steel', 0, 200, radii).y).toBeCloseTo(198.8);
});

it('maps back onto the board it came from', () => {
  for (const r of [0, 5, 15, 60, 100, 130, 165, 180]) {
    const there = toStandard('electronic', 0.6 * r, 0.8 * r);
    const back = fromStandard('electronic', there.x, there.y);
    expect(back.x).toBeCloseTo(0.6 * r, 6);
    expect(back.y).toBeCloseTo(0.8 * r, 6);
  }
  expect(fromStandard('steel', 12, 97)).toEqual({ x: 12, y: 97 });
});
