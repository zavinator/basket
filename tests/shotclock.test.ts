import { expect, it } from 'vitest';
import { ShotClock } from '../src/shotclock';

it('měřič odpočítá, ukáže 24, a když se klepne znovu, začne od začátku', () => {
  const shown: string[] = [];
  const clock = new ShotClock({ show: (text) => void shown.push(text) });
  const run = (seconds: number) => Array.from({ length: seconds * 60 }, () => clock.update(1 / 60)).filter(Boolean).length;
  expect(run(1)).toBe(0);
  clock.start();
  expect(run(4.5)).toBe(0);
  clock.start();
  expect(run(10)).toBe(1);
  expect(shown).toEqual(['3', '2', '1', '', '24', '3', '2', '1', '', '24', '']);
});
