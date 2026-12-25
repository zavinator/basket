import { expect, it } from 'vitest';
import { Vector3 } from 'three';
import { BACKSPIN, DIFFICULTIES, ELEVATION, isSpun, NOMINAL_SPEED, RELEASE, swipeSpin } from '../src/input';
import { bend, Simulation } from '../src/physics/simulation';

const nominal = { speed: NOMINAL_SPEED, elevation: ELEVATION, azimuth: 0, backspin: BACKSPIN };
/** Tah nahoru prohnutý o `bow` (podíl délky, kladný doprava). */
const arc = (bow: number) => Array.from({ length: 21 }, (_, i) => ({ x: 200 + Math.sin((i / 20) * Math.PI) * bow * 300, y: 700 - i * 15 }));

it('rovný tah rotaci nedá, oblouk ano a na správnou stranu', () => {
  for (const d of Object.values(DIFFICULTIES)) {
    expect(swipeSpin(arc(0), d)).toBe(0);
    expect(swipeSpin(arc(0.01), d)).toBeCloseTo(0);
    expect(swipeSpin(arc(0.2), d)).toBeGreaterThan(3);
    expect(swipeSpin(arc(-0.2), d)).toBeCloseTo(-swipeSpin(arc(0.2), d));
  }
});

it('jako točený se počítá jen hod s výrazným obloukem, ne běžné prohnutí tahu', () => {
  for (const d of Object.values(DIFFICULTIES)) {
    const spun = (bow: number) => isSpun({ ...nominal, sidespin: swipeSpin(arc(bow), d) });
    expect([0, 0.05, 0.1, 0.13].map(spun)).toEqual([false, false, false, false]);
    expect([0.17, 0.25, -0.17].map(spun)).toEqual([true, true, true]);
  }
});

it('hod s boční rotací letí obloukem na stranu tahu a padne do koše', () => {
  for (const sidespin of [-37, -15, 15, 37]) {
    const sim = new Simulation();
    sim.launch(RELEASE, bend(RELEASE, { ...nominal, sidespin }));
    let widest = 0;
    while (sim.time < 3 && !sim.scored) {
      sim.step();
      if (Math.abs(sim.ball.pos.x) > Math.abs(widest)) widest = sim.ball.pos.x;
    }
    expect(sim.scored, `${sidespin}`).toBe(true);
    expect(Math.sign(widest)).toBe(Math.sign(sidespin));
    expect(Math.abs(widest)).toBeGreaterThan(Math.abs(sidespin) * 0.002);
  }
});

it('přihrávka doletí přesně do rukou odkudkoli', () => {
  const hands = new Vector3(-0.13, 1.13, 4.13);
  for (const from of [[0, 0.12, 0.5], [5, 0.12, -2], [-7, 0.12, 9], [9, 1.6, 3]]) {
    const sim = new Simulation();
    sim.ball.pos.set(from[0], from[1], from[2]);
    sim.ball.omega.set(20, 5, 3);
    sim.pass(hands);
    while (sim.passLeft > 0) sim.step();
    expect(sim.ball.pos.distanceTo(hands)).toBeLessThan(0.02);
  }
});
