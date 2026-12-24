import { expect, it } from 'vitest';
import { RELEASES } from '../src/changelog';

it('každé vydání má platné datum s časem a změny, nejnovější je první', () => {
  const times = RELEASES.map(({ date, changes }) => {
    const [, d, m, y, h, min] = date.match(/^(\d{1,2})\. (\d{1,2})\. (\d{4}) (\d{1,2}):(\d{2})$/)!.map(Number);
    expect(changes.length).toBeGreaterThan(0);
    return Date.UTC(y, m - 1, d, h, min);
  });
  expect(times.length).toBeGreaterThan(0);
  expect(times).toEqual([...times].sort((a, b) => b - a));
});
