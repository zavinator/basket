import { expect, it } from 'vitest';
import { BALL, GALLERY, HALL } from '../src/physics/constants';
import { Simulation } from '../src/physics/simulation';
import { chargePower, KICK_DROP, KICK_FROM, KICK_HIT, kickBall, kickLaunch, KickOffer, kickPose } from '../src/kick';

function kick(power: number, wobble: number): Simulation {
  const sim = new Simulation();
  sim.launch(KICK_FROM, kickLaunch(power, wobble));
  const low = sim.ball.pos.clone();
  const high = sim.ball.pos.clone();
  let nearWall = 0;
  for (let i = 0; i < 5000; i++) {
    sim.step();
    low.min(sim.ball.pos);
    high.max(sim.ball.pos);
    if (sim.ball.pos.z < HALL.backZ + 0.4) nearWall = Math.max(nearWall, sim.ball.pos.y);
  }
  expect(low.x).toBeGreaterThan(HALL.left);
  expect(high.x).toBeLessThan(HALL.right);
  expect(low.y).toBeGreaterThan(0);
  expect(high.y).toBeLessThan(HALL.height - 1);
  // u čelní zdi zůstane pod parapetem galerie
  expect(nearWall).toBeLessThan(GALLERY.sill - BALL.radius);
  expect(low.z).toBeGreaterThan(HALL.backZ);
  expect(high.z).toBeLessThan(HALL.frontZ);
  return sim;
}

const POWERS = Array.from({ length: 50 }, (_, i) => (i + 1) / 50);

it.each([-1, -0.5, 0, 0.5, 1])('nakopnutý míč zůstane dole v hale a od čtvrtiny síly trefí desku (odchylka %s)', (wobble) => {
  for (const power of POWERS) {
    const { touchedBoard } = kick(power, wobble);
    if (power > 0.25) expect(touchedBoard, String(power)).toBe(true);
  }
});

it('kop skončí v koši jen občas, kolem čtvrtiny síly a odrazem od desky', () => {
  const kicks = [];
  for (let power = 0.15; power < 0.6; power += 0.01) for (const wobble of [-0.6, -0.2, 0, 0.2, 0.6]) kicks.push({ power, sim: kick(power, wobble) });
  const scored = kicks.filter(({ sim }) => sim.scored);
  expect(scored.length).toBeGreaterThan(3);
  expect(scored.length).toBeLessThan(kicks.length / 10);
  for (const { power, sim } of scored) {
    expect(sim.touchedBoard).toBe(true);
    expect(Math.abs(power - 0.25)).toBeLessThan(0.04);
  }
});

it('síla roste s délkou držení nejvýš do jedné', () => {
  expect([0, 0.8, 1.6, 5].map(chargePower)).toEqual([0, 0.5, 1, 1]);
});

it('nárt potká padající míč a stojící noha neklouže', () => {
  expect(kickBall(KICK_HIT).distanceTo(KICK_FROM)).toBeLessThan(0.001);
  const plant = kickPose(KICK_HIT, 'left');
  for (let t = 0.74; t < 2.2; t += 0.02) expect(kickPose(t, 'left').distanceTo(plant)).toBeLessThan(1e-9);
  expect(kickBall(KICK_DROP + 0.01).y).toBeLessThan(1);
});

it('kop se nabídne po třech minutých hodech za sebou a počítá se znovu od nuly', () => {
  const offer = new KickOffer();
  const after = (...shots: boolean[]) => shots.map((scored) => (offer.record(scored), offer.open));
  expect(after(false, false, true, false, false, false)).toEqual([false, false, false, false, false, true]);
  expect(after(false, false, false, true)).toEqual([false, false, true, false]);
});
