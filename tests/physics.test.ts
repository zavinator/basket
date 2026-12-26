import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { BACKSPIN, ELEVATION, NOMINAL_SPEED, RELEASE } from '../src/input';
import { BALL, BALL_INERTIA, DT, GRAVITY, POSTS } from '../src/physics/constants';
import { acceleration, launchVelocity, Simulation, type Launch } from '../src/physics/simulation';

const nominal: Launch = { speed: NOMINAL_SPEED, elevation: ELEVATION, azimuth: 0, backspin: BACKSPIN };

function energy(sim: Simulation): number {
  const { pos, vel, omega } = sim.ball;
  return BALL.mass * (GRAVITY * pos.y + vel.lengthSq() / 2) + (BALL_INERTIA * omega.lengthSq()) / 2 + sim.rim.energy;
}

describe('let', () => {
  it('odpor působí proti pohybu a zpětná rotace zvedá', () => {
    const v = new Vector3(0, 0, -9);
    const a = acceleration(v, new Vector3(BACKSPIN, 0, 0), new Vector3());
    expect(a.z).toBeGreaterThan(0.5);
    expect(a.y).toBeGreaterThan(-GRAVITY);
    expect(a.y).toBeLessThan(-GRAVITY * 0.8);
  });

  it('téměř bez odporu odpovídá parabole', () => {
    // při malé rychlosti je odpor zanedbatelný: 0,3 s volného pádu
    const sim = new Simulation();
    sim.ball.pos.set(3, 3, 5);
    for (let i = 0; i < 300; i++) sim.step();
    expect(sim.ball.pos.y).toBeCloseTo(3 - 0.5 * GRAVITY * 0.09, 2);
  });

  it('krok je dost jemný (srovnání s krokem 20x menším)', () => {
    const fly = (dt: number) => {
      const p = RELEASE.clone();
      const v = launchVelocity(nominal);
      const w = new Vector3(BACKSPIN, 0, 0);
      const a = new Vector3();
      for (let i = 0; i < Math.round(0.9 / dt); i++) {
        acceleration(v, w, a);
        p.addScaledVector(v, dt).addScaledVector(a, dt * dt * 0.5);
        v.addScaledVector(a, dt);
      }
      return p;
    };
    expect(fly(DT).distanceTo(fly(DT / 20))).toBeLessThan(0.002);
  });
});

describe('odrazy', () => {
  it('pád z 1,8 m se odrazí do 1,035–1,085 m', () => {
    const sim = new Simulation();
    sim.ball.pos.set(3, 1.8 + BALL.radius, 5);
    while (sim.floorHits === 0) sim.step();
    let top = 0;
    while (sim.floorHits === 1) {
      sim.step();
      top = Math.max(top, sim.ball.pos.y - BALL.radius);
    }
    expect(top).toBeGreaterThan(1.035);
    expect(top).toBeLessThan(1.085);
  });

  it('zpětná rotace brzdí míč po dopadu na zem a sráží ho dolů od desky', () => {
    const bounce = (backspin: number) => {
      const sim = new Simulation();
      sim.launch(new Vector3(3, 1, 5), { speed: 4, elevation: -0.8, azimuth: 0, backspin });
      while (sim.floorHits === 0) sim.step();
      return sim.ball.vel.z;
    };
    expect(bounce(30)).toBeGreaterThan(bounce(0) + 0.3);
    const board = (backspin: number) => {
      const sim = new Simulation();
      sim.launch(new Vector3(0.5, 3.6, 0.5), { speed: 6, elevation: 0, azimuth: 0, backspin });
      while (!sim.touchedHoop) sim.step();
      return sim.ball.vel.y;
    };
    expect(board(20)).toBeLessThan(board(0) - 0.2);
  });

  it('míč neproletí trubkami měřiče nad deskou', () => {
    const [y0, z0] = POSTS.low;
    const [y1, z1] = POSTS.high;
    for (const y of [4.05, 4.1, 4.15]) {
      const sim = new Simulation();
      sim.ball.pos.set(POSTS.x, y + 0.1, 1);
      sim.ball.vel.set(0, 0.9, -9);
      let closest = Infinity;
      for (let i = 0; i < 400; i++) {
        sim.step();
        const { pos } = sim.ball;
        const t = Math.min(1, Math.max(0, ((pos.y - y0) * (y1 - y0) + (pos.z - z0) * (z1 - z0)) / ((y1 - y0) ** 2 + (z1 - z0) ** 2)));
        closest = Math.min(closest, Math.hypot(pos.x - POSTS.x, pos.y - y0 - t * (y1 - y0), pos.z - z0 - t * (z1 - z0)));
      }
      expect(closest).toBeGreaterThan(BALL.radius);
      expect(closest).toBeLessThan(BALL.radius + POSTS.radius + 0.03);
    }
  });

  it('energie míče a obruče při kontaktech neroste', () => {
    for (let k = 0; k < 20; k++) {
      const sim = shootSetup(k);
      let last = energy(sim);
      let worst = 0;
      while (sim.time < 2) {
        sim.step();
        const e = energy(sim);
        // tolerance pokrývá integrační chybu a pružnost síťky
        worst = Math.max(worst, e - last);
        last = e;
      }
      expect(worst).toBeLessThan(0.02);
    }
  });
});

function shootSetup(k: number): Simulation {
  const sim = new Simulation();
  sim.launch(RELEASE, { ...nominal, speed: NOMINAL_SPEED * (0.94 + (k % 4) * 0.034), azimuth: (Math.floor(k / 4) - 2) * 0.015 });
  return sim;
}
