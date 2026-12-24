import { expect, test } from 'vitest';
import { skyLight, sunAltitude } from '../src/daylight';

test('výška slunce v Českém Brodě odpovídá astronomickým hodnotám', () => {
  // poledne: 90° − 50,07° ± 23,44°
  expect(sunAltitude(new Date('2026-06-21T11:03:00Z'))).toBeCloseTo(63.4, 0);
  expect(sunAltitude(new Date('2026-12-21T10:59:00Z'))).toBeCloseTo(16.5, 0);
  // při rovnodennosti je v 6 h místního slunečního času na obzoru
  expect(Math.abs(sunAltitude(new Date('2026-03-20T05:08:00Z')))).toBeLessThan(1);
});

test('za okny je ve dne světlo a v noci tma', () => {
  expect(skyLight(new Date('2026-06-21T11:00:00Z'))).toEqual([1, 1, 1]);
  expect(Math.max(...skyLight(new Date('2026-12-24T23:00:00Z')))).toBeLessThan(0.02);
  const dusk = skyLight(new Date('2026-12-24T15:10:00Z'));
  expect(dusk[0]).toBeGreaterThan(0.05);
  expect(dusk[0]).toBeLessThan(0.7);
});

test('vybraná denní doba platí bez ohledu na čas', () => {
  const night = new Date('2026-12-24T23:00:00Z');
  expect(skyLight(night, 'day')).toEqual([1, 1, 1]);
  expect(skyLight(night, 'auto')).toEqual(skyLight(night, 'night'));
  expect(skyLight(night, 'dusk')[0]).toBeGreaterThan(0.1);
});
