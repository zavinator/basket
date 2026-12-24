import { expect, it } from 'vitest';
import { BACKSPIN, ELEVATION, NOMINAL_SPEED, RELEASE } from '../src/input';
import { Simulation } from '../src/physics/simulation';

const BELOW_NET = 2.4;

function fallTime(sim: Simulation): number {
  const start = sim.time;
  while (sim.ball.pos.y > BELOW_NET && sim.time < start + 2) sim.step();
  return sim.time - start;
}

it('míč po koši vždy rychle propadne síťkou', () => {
  let makes = 0;
  for (let s = -1.5; s <= 9; s += 0.75) {
    for (const azimuth of [0, 0.007, 0.015]) {
      const sim = new Simulation();
      sim.launch(RELEASE, { speed: NOMINAL_SPEED * (1 + s / 100), elevation: ELEVATION, azimuth, backspin: BACKSPIN });
      while (sim.time < 4 && !sim.floorHits && !sim.scored) sim.step();
      if (!sim.scored) continue;
      makes++;
      expect(fallTime(sim), `${s} % ${azimuth}`).toBeLessThan(0.4);
    }
  }
  expect(makes).toBeGreaterThan(15);
}, 30000);

it('neuvízne ani míč položený do síťky bez rychlosti', () => {
  for (const y of [2.95, 2.85, 2.75, 2.65]) {
    for (const x of [0, 0.03]) {
      const sim = new Simulation();
      sim.ball.pos.set(x, y, 0);
      expect(fallTime(sim), `y ${y} x ${x}`).toBeLessThan(0.8);
    }
  }
}, 30000);

it('průchod síťkou se ohlásí právě jednou, míjející hod vůbec', () => {
  for (let s = -8; s <= 10; s += 0.5) {
    const sim = new Simulation();
    let count = 0;
    sim.onNet = () => count++;
    sim.launch(RELEASE, { speed: NOMINAL_SPEED * (1 + s / 100), elevation: ELEVATION, azimuth: 0, backspin: BACKSPIN });
    while (sim.time < 3.5) sim.step();
    expect(count, `${s} %`).toBe(sim.scored ? 1 : 0);
  }
}, 30000);
