import { expect, it } from 'vitest';
import { defaultName, uniqueNames } from './device.ts';

it('names a device after its kind', () => {
  expect(defaultName('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)', 5)).toBe('iPhone');
  expect(defaultName('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe('iPad');
  expect(defaultName('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe('Computer');
  expect(defaultName('Mozilla/5.0 (Linux; Android 10; K)', 5)).toBe('Android');
});

it('tells devices of the same name apart', () => {
  expect(uniqueNames(['iPhone', 'iPhone', 'Android', 'iPhone'])).toEqual(['iPhone', 'iPhone 2', 'Android', 'iPhone 3']);
  expect(uniqueNames(['iPhone', 'iPhone 2', 'iPhone'])).toEqual(['iPhone', 'iPhone 2', 'iPhone 3']);
});
