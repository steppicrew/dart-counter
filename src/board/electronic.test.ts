import { expect, it } from 'vitest';
import { toStandard } from './electronic.ts';
import { scoreAt } from './geometry.ts';

const score = (y: number, kind: 'steel' | 'electronic') => {
  const p = toStandard(kind, 0, y);
  return scoreAt(p.x, p.y).score;
};

it('scores the wider fields of an electronic board', () => {
  expect([0, 9, 14, 60, 97, 109, 130, 160, 169, 171].map((y) => score(y, 'electronic'))).toEqual([50, 50, 25, 20, 60, 60, 20, 40, 40, 0]);
});

it('leaves a steel board alone', () => {
  expect(toStandard('steel', 12, 97)).toEqual({ x: 12, y: 97 });
});
