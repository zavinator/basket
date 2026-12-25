import { expect, it, vi } from 'vitest';

vi.stubGlobal('matchMedia', () => ({ matches: false }));
const { shuffled } = await import('../src/music');

it('hudba hraje v náhodném pořadí, každá skladba jednou a nikdy dvakrát po sobě', () => {
  let last: string | null = null;
  const orders = new Set<string>();
  for (let i = 0; i < 200; i++) {
    const order = shuffled(last);
    expect(new Set(order).size).toBe(4);
    expect(order[0]).not.toBe(last);
    last = order[3];
    orders.add(order.join());
  }
  expect(orders.size).toBeGreaterThan(12);
});
