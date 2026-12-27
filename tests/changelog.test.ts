import { expect, it } from 'vitest';
import { RELEASES } from '../src/changelog';

it('každé vydání má platné datum a změny, nejnovější má i čas a je první', () => {
  const times = RELEASES.map(({ date, changes }) => {
    const [, d, m, y, h, min] = date.match(/^(\d{1,2})\. (\d{1,2})\. (\d{4})(?: (\d{1,2}):(\d{2}))?$/)!.map((part) => Number(part ?? 0));
    expect(changes.length).toBeGreaterThan(0);
    return Date.UTC(y, m - 1, d, h, min);
  });
  expect(RELEASES[0].date).toMatch(/ \d{1,2}:\d{2}$/);
  expect(times).toEqual([...times].sort((a, b) => b - a));
});
