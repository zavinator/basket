import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { applyLight, buildHall } from '../src/hall';

test('předpočítané světlo odpovídá geometrii haly', () => {
  const { parts } = buildHall();
  const file = readFileSync('src/hall_light.bin');
  const totals = applyLight(parts, file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
  for (const [name, g] of parts) {
    const lamps = g.getAttribute('lamps');
    const shares = Array.from({ length: lamps.count }, (_, i) => lamps.getW(i));
    expect(shares.every((v) => v > 0 && v < 1), name).toBe(true);
  }
  // podlaha pod řadami zářivek je osvětlená, ne černá ani přepálená
  expect(totals.lamps + totals.windows).toBeGreaterThan(1);
  expect(totals.lamps + totals.windows).toBeLessThan(6);
  // po zhasnutí okruhu je pod košem šero, ne tma
  expect(totals.share).toBeGreaterThan(0.05);
  expect(totals.share).toBeLessThan(0.4);
});
