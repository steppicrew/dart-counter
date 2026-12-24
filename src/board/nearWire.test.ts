import { expect, it } from 'vitest';
import { fieldCenter } from './geometry.ts';
import { isNearWire } from './nearWire.ts';

it('flags tips close to a wire only', () => {
  const single = fieldCenter(20, 'outerSingle');
  expect(isNearWire(single.x, single.y, 2)).toBe(false);
  expect(isNearWire(0, 98, 2)).toBe(true); // just below the treble 20
  expect(isNearWire(0, 300, 2)).toBe(false); // a clear miss
});
