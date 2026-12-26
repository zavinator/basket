import { expect, it } from 'vitest';
import { DIFFICULTIES, idealLength, lengthFor, NOMINAL_SPEED, POWER_ZONE, SPOTS, swipeToLaunch } from '../src/input';

const levels = Object.values(DIFFICULTIES);
const swipe = (length: number, height: number, angle = 0, d = DIFFICULTIES.medium) =>
  swipeToLaunch({ x: 200, y: 700 }, { x: 200 + Math.sin(angle) * length, y: 700 - Math.cos(angle) * length }, height, d);

it('tah ke značce dá jmenovitý hod na každém displeji', () => {
  for (const height of [390, 844, 1080]) {
    const l = swipe(idealLength(height), height)!;
    expect(l.speed).toBeCloseTo(NOMINAL_SPEED, 6);
    expect(l.azimuth).toBeCloseTo(0, 6);
  }
});

it('délka určuje sílu a odpovídá zónám ukazatele', () => {
  for (const d of levels) for (const power of [-0.03, 0.01, 0.07]) {
    expect(swipe(lengthFor(power, 844, d), 844, 0, d)!.speed / NOMINAL_SPEED - 1).toBeCloseTo(power, 6);
  }
});

it('směr tahu se přenáší do směru hodu', () => {
  expect(swipe(280, 844, 0.2)!.azimuth).toBeGreaterThan(0.02);
  expect(swipe(280, 844, -0.2)!.azimuth).toBeLessThan(-0.02);
});

it('ťuknutí a tah dolů nejsou hod', () => {
  expect(swipe(4, 844)).toBeNull();
  expect(swipe(300, 844, Math.PI)).toBeNull();
});

it('u trojky dá tah ke značce také jmenovitý hod, jen na větší dálku', () => {
  const l = swipeToLaunch({ x: 0, y: 700 }, { x: 0, y: 700 - idealLength(844) }, 844, DIFFICULTIES.medium, SPOTS.three)!;
  expect(l.speed).toBeCloseTo(SPOTS.three.nominal, 6);
  expect(l.speed).toBeGreaterThan(NOMINAL_SPEED * 1.15);
});

it('vyšší obtížnost žádá přesnější a rychlejší tah', () => {
  const band = levels.map((d) => lengthFor(POWER_ZONE[1], 844, d) - lengthFor(POWER_ZONE[0], 844, d));
  expect(band[0]).toBeGreaterThan(band[1]);
  expect(band[1]).toBeGreaterThan(band[2]);
  expect(levels[1].aimGain).toBeGreaterThan(levels[0].aimGain * 1.5);
  expect(levels[2].aimGain).toBeGreaterThan(levels[1].aimGain * 1.5);
  expect(levels[0].limit).toBeGreaterThan(levels[1].limit);
  expect(levels[1].limit).toBeGreaterThan(levels[2].limit);
});
