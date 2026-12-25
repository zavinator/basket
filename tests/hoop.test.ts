import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { describe as verdict } from '../src/game';
import { AIM_ZONE, BACKSPIN, BANK_ZONE, ELEVATION, NOMINAL_SPEED, POWER_ZONE, RELEASE } from '../src/input';
import { BALL, BOARD_Z, RIM } from '../src/physics/constants';
import { Simulation, type Launch } from '../src/physics/simulation';

const nominal: Launch = { speed: NOMINAL_SPEED, elevation: ELEVATION, azimuth: 0, backspin: BACKSPIN };

function shoot(change: Partial<Launch> = {}, seconds = 4): Simulation {
  const sim = new Simulation();
  sim.launch(RELEASE, { ...nominal, ...change });
  while (sim.time < seconds && sim.floorHits === 0) sim.step();
  return sim;
}

describe('koš', () => {
  it('jmenovitý hod propadne čistě', () => {
    const sim = shoot();
    expect(sim.scored).toBe(true);
    expect(sim.touchedHoop).toBe(false);
  });

  it('krátký, dlouhý a stranou mířený hod mine', () => {
    expect(shoot({ speed: NOMINAL_SPEED * 0.92 }).scored).toBe(false);
    expect(shoot({ speed: NOMINAL_SPEED * 1.15 }).scored).toBe(false);
    expect(shoot({ azimuth: 0.1 }).scored).toBe(false);
  });

  it('odrazem od desky lze dát koš', () => {
    let banked = 0;
    for (let s = 1.04; s < 1.12; s += 0.005) {
      const sim = new Simulation();
      sim.launch(RELEASE, { ...nominal, speed: NOMINAL_SPEED * s });
      let board = false;
      while (sim.time < 4 && sim.floorHits === 0 && !sim.scored) {
        sim.step();
        if (sim.ball.pos.z < BOARD_Z + BALL.radius + 0.002) board = true;
      }
      if (board && sim.scored) banked++;
    }
    expect(banked).toBeGreaterThan(0);
  });

  it('míč, který přišel zdola, se nepočítá', () => {
    const sim = new Simulation();
    sim.ball.pos.set(0, 2.2, 0);
    sim.ball.vel.set(0, 7, 0);
    let above = false;
    while (sim.time < 3 && sim.floorHits === 0) {
      sim.step();
      above ||= sim.ball.pos.y > RIM.y;
    }
    expect(above).toBe(true);
    expect(sim.scored).toBe(false);
  });

  it('síťka se po hodu vyboulí, míč přibrzdí a zase se uklidní', () => {
    const sim = new Simulation();
    const free = new Simulation();
    for (let i = 0; i < 1500; i++) sim.step(); // usazení síťky
    sim.ball.pos.set(0, 3.3, 0);
    sim.ball.vel.set(0, -4, 0);
    free.ball.pos.set(3, 3.3, 3);
    free.ball.vel.set(0, -4, 0);
    sim.resetShot();
    for (let i = 0; i < 220; i++) {
      sim.step();
      free.step();
    }
    expect(sim.ball.vel.y).toBeGreaterThan(free.ball.vel.y + 0.1);
    for (let i = 0; i < 4000; i++) sim.step();
    expect(sim.scored).toBe(true);
    const speed = Math.max(...sim.net.vel.map((v) => v.length()));
    expect(speed).toBeLessThan(0.3);
    for (const l of sim.net.links) {
      expect(sim.net.pos[l.a].distanceTo(sim.net.pos[l.b])).toBeLessThan(l.rest * 1.1);
    }
  });

  it('dotyk s volnou částí síťky zachovává hybnost', () => {
    const sim = new Simulation();
    const { net, ball } = sim;
    ball.pos.set(0, net.pos[80].y - BALL.radius + 0.01, 0.1);
    ball.vel.set(0, 0, 0);
    const before = net.vel.reduce((p, v) => p.addScaledVector(v, net.nodeMass), new Vector3()).addScaledVector(ball.vel, BALL.mass);
    net.step(ball, sim.rim);
    const after = net.vel.reduce((p, v) => p.addScaledVector(v, net.nodeMass), new Vector3()).addScaledVector(ball.vel, BALL.mass);
    // vodorovně nepůsobí tíha a závěs se za jeden krok neprojeví
    expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThan(0.005);
  });

  it('obruč se pod míčem prohne, zapruží a uklidní', () => {
    const sim = new Simulation();
    sim.ball.pos.set(0, 3.6, RIM.radius);
    sim.ball.vel.set(0, -4, 0);
    let low = 0;
    let high = 0;
    for (let i = 0; i < 400; i++) {
      sim.step();
      low = Math.max(low, sim.rim.angle);
      high = Math.min(high, sim.rim.angle);
    }
    const front = low * (RIM.radius - BOARD_Z);
    expect(front).toBeGreaterThan(0.008);
    expect(front).toBeLessThan(0.05);
    expect(high).toBeLessThan(-low * 0.4);
    sim.ball.pos.set(5, 1, 5);
    for (let i = 0; i < 3000; i++) sim.step();
    expect(sim.rim.still).toBe(true);
  });

  it('čistý je i koš, při kterém míč obruč jen lízne, odraz od ní nebo od desky ne', () => {
    const verdictAt = (power: number) => {
      const aim = { ...nominal, speed: NOMINAL_SPEED * (1 + power) };
      return verdict(shoot(aim), aim)[0];
    };
    for (const p of [-0.004, 0, 0.004, 0.007]) expect(verdictAt(p), String(p)).toBe('Čistý koš!');
    for (const p of [-0.006, 0.013]) expect(verdictAt(p), String(p)).toBe('Koš!');
    expect(verdictAt(0.07)).toBe('Koš o desku!');
  });

  it('zóny ukazatele odpovídají simulaci', () => {
    for (const azimuth of [-AIM_ZONE, 0, AIM_ZONE]) {
      for (const p of [...POWER_ZONE, 0]) expect(shoot({ speed: NOMINAL_SPEED * (1 + p), azimuth }).scored, `${p} ${azimuth}`).toBe(true);
    }
    for (let p = BANK_ZONE[0]; p <= BANK_ZONE[1]; p += 0.005) {
      expect(shoot({ speed: NOMINAL_SPEED * (1 + p) }).scored, `deska ${p}`).toBe(true);
    }
  });

  it('rada po minutém hodu odpovídá tahu', () => {
    const say = (power: number, azimuth = 0, tooSlow = false) => {
      const aim = { ...nominal, speed: NOMINAL_SPEED * (1 + power), azimuth };
      const sim = shoot(aim);
      expect(sim.scored, `${power} ${azimuth}`).toBe(false);
      return verdict(sim, aim, tooSlow).join(': ');
    };
    expect(say(-0.08)).toBe('Krátké: Prodluž tah');
    expect(say(0.15)).toBe('Dlouhé: Zkrať tah');
    expect(say(0, 0.1)).toBe('Vpravo: Miř víc doleva');
    expect(say(0, -0.1)).toBe('Vlevo: Miř víc doprava');
    // těsně pod značkou odrazu od desky se má tah prodloužit
    expect(say(0.042)).toBe('Krátké na desku: Prodluž tah');
    // dvě chyby najednou, větší první
    expect(say(0.15, 0.05)).toBe('Dlouhé: Zkrať tah a miř víc doleva');
    expect(say(-0.02, -0.12)).toBe('Vlevo: Miř víc doprava a prodluž tah');
    // pomalost vadí, jen když tah nestihl dojet ke značce
    expect(say(-0.08, 0, true)).toBe('Moc pomalu: Táhni rychleji');
    expect(say(0.15, 0, true)).toBe('Dlouhé: Zkrať tah');
  });
});
