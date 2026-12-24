import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { applyLight, buildHall } from '../src/hall';

test('předpočítané světlo odpovídá geometrii haly', () => {
  const { parts } = buildHall();
  const file = readFileSync('public/assets/hall_light.bin');
  applyLight(parts, file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
  for (const [name, g] of parts) {
    const light = g.getAttribute('light').array;
    expect(light.every((v) => Number.isFinite(v) && v >= 0), name).toBe(true);
  }
  // podlaha pod řadami zářivek je osvětlená, ne černá ani přepálená
  const floor = Array.from(parts.find(([name]) => name === 'floor')![1].getAttribute('light').array);
  const mean = floor.reduce((a, b) => a + b, 0) / floor.length;
  expect(mean).toBeGreaterThan(1);
  expect(mean).toBeLessThan(6);
});
