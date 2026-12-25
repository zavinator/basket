import { expect, it } from 'vitest';
import { BALL, GALLERY, HALL } from '../src/physics/constants';
import { Simulation, type Launch } from '../src/physics/simulation';
import { DIFFICULTIES } from '../src/input';
import { aimKick, chargePower, KICK_DROP, KICK_FROM, KICK_HIT, kickBall, kickLaunch, KickOffer, kickPose } from '../src/kick';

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

/** Jen let do prvního dopadu na zem; o koši už je pak rozhodnuto. */
function flight(launch: Launch): Simulation {
  const sim = new Simulation();
  sim.launch(KICK_FROM, launch);
  while (!sim.scored && !sim.floorHits) sim.step();
  return sim;
}

const POWERS = Array.from({ length: 25 }, (_, i) => (i + 1) / 25);

it.each([-1, -0.5, 0, 0.5, 1])('nakopnutý míč zůstane dole v hale a od čtvrtiny síly trefí desku (odchylka %s)', (wobble) => {
  for (const power of POWERS) {
    const { touchedBoard } = kick(power, wobble);
    if (power > 0.25) expect(touchedBoard, String(power)).toBe(true);
  }
});

it('kop skončí v koši jen občas, kolem čtvrtiny síly a odrazem od desky', () => {
  const kicks = [];
  for (let power = 0.15; power < 0.6; power += 0.01) for (const wobble of [-0.6, -0.2, 0, 0.2, 0.6]) kicks.push({ power, sim: flight(kickLaunch(power, wobble)) });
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

it('kop se nabízí od třetího minutého hodu za sebou, dokud ho hráč nevyužije nebo nedá koš', () => {
  const offer = new KickOffer();
  const after = (...shots: boolean[]) => shots.map((scored) => (offer.record(scored), offer.open));
  expect(after(false, false, true, false, false, false)).toEqual([false, false, false, false, false, true]);
  expect(after(false, false, true)).toEqual([true, true, false]);
  expect(after(false, false, false, false)).toEqual([false, false, true, true]);
  offer.use();
  expect(offer.open).toBe(false);
  expect(after(false, false, false)).toEqual([false, false, true]);
});

it('koš nohou je tím snazší, čím lehčí je obtížnost', () => {
  const chance = (level: keyof typeof DIFFICULTIES) => {
    let scored = 0;
    // hráč držel tlačítko přibližně správně dlouho; odchylka do strany je náhodná jako ve hře
    for (let i = 0; i < 13; i++) for (const wobble of [-0.7, -0.35, -0.1, 0.1, 0.35, 0.7]) {
      if (flight(aimKick(0.19 + i / 100, wobble, DIFFICULTIES[level])).scored) scored++;
    }
    return scored / 78;
  };
  const [easy, medium, hard] = [chance('easy'), chance('medium'), chance('hard')];
  expect(easy).toBeGreaterThan(0.6);
  expect(easy).toBeLessThan(0.8);
  expect(medium).toBeGreaterThan(0.15);
  expect(medium).toBeLessThan(0.35);
  expect(hard).toBeLessThan(0.2);
  expect(hard).toBeGreaterThan(0);
});
