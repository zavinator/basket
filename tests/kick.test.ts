import { expect, it } from 'vitest';
import { BALL, GALLERY, HALL } from '../src/physics/constants';
import { Simulation } from '../src/physics/simulation';
import { chargePower, KICK_DROP, KICK_FROM, KICK_HIT, kickBall, kickLaunch, KickOffer, kickPose } from '../src/kick';

function kick(power: number, wobble: number): boolean {
  const sim = new Simulation();
  sim.launch(KICK_FROM, kickLaunch(power, wobble));
  const low = sim.ball.pos.clone();
  const high = sim.ball.pos.clone();
  for (let i = 0; i < 5000; i++) {
    sim.step();
    low.min(sim.ball.pos);
    high.max(sim.ball.pos);
  }
  expect(low.x).toBeGreaterThan(HALL.left);
  expect(high.x).toBeLessThan(HALL.right);
  expect(low.y).toBeGreaterThan(0);
  // výš než pod parapet galerie se míč nedostane
  expect(high.y).toBeLessThan(GALLERY.sill - BALL.radius);
  expect(low.z).toBeGreaterThan(HALL.backZ);
  expect(high.z).toBeLessThan(HALL.frontZ);
  return sim.scored;
}

it.each([-1, -0.5, 0, 0.5, 1])('nakopnutý míč zůstane dole v hale a kolem čtvrtiny síly občas padne do koše (odchylka %s)', (wobble) => {
  const scored = Array.from({ length: 100 }, (_, i) => (i + 1) / 100).filter((power) => kick(power, wobble));
  expect(scored.length).toBeGreaterThan(1);
  expect(scored.length).toBeLessThan(10);
  expect(Math.min(...scored)).toBeGreaterThan(0.18);
  expect(Math.max(...scored)).toBeLessThan(0.34);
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
