import { expect, it } from 'vitest';
import { duelOver, duelScore, longestStreak } from '../src/game';

it('nejdelší série košů', () => {
  expect(longestStreak([])).toBe(0);
  expect(longestStreak([false, false])).toBe(0);
  expect(longestStreak([true, true, false, true])).toBe(2);
  expect(longestStreak([true, false, true, true, true])).toBe(3);
});

it('souboj počítá koše střídavě a při shodě pokračuje rozstřelem', () => {
  expect(duelScore([true, false, true, true])).toEqual([2, 1]);
  expect(duelOver([true, false, true], 4)).toBe(false);
  expect(duelOver([true, false, true, true], 4)).toBe(true);
  // shoda po předepsaných hodech; rozhodne až celá dvojice hodů navíc
  const tie = [true, true, false, false];
  expect(duelOver(tie, 4)).toBe(false);
  expect(duelOver([...tie, true], 4)).toBe(false);
  expect(duelOver([...tie, true, true], 4)).toBe(false);
  expect(duelOver([...tie, true, false], 4)).toBe(true);
});
