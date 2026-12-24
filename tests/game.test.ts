import { expect, it } from 'vitest';
import { longestStreak } from '../src/game';

it('nejdelší série košů', () => {
  expect(longestStreak([])).toBe(0);
  expect(longestStreak([false, false])).toBe(0);
  expect(longestStreak([true, true, false, true])).toBe(2);
  expect(longestStreak([true, false, true, true, true])).toBe(3);
});
