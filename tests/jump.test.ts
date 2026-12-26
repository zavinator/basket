import { expect, it } from 'vitest';
import { describe as verdict, phaseOf, rushOf } from '../src/game';
import { BACKSPIN, DIFFICULTIES, SPOTS } from '../src/input';
import { APEX, beatZone, gauge, JUMP, jumpHeight, jumpPose, jumpShot, jumpVelocity, LANDING, LAST_HOLD, PUSH } from '../src/jump';
import { aimKick, KICK_FROM } from '../src/kick';
import { Simulation } from '../src/physics/simulation';

const { three } = SPOTS;
const levels = Object.values(DIFFICULTIES);
/** Kdy pustit, aby míč odešel na vrcholu. */
const BEST = APEX - PUSH;

function fly(from = three.release, launch = {}, power = 0, azimuth = 0): Simulation {
  const sim = new Simulation();
  sim.launch(from, { speed: three.nominal * (1 + power), elevation: three.elevation, azimuth, backspin: BACKSPIN, ...launch });
  while (sim.time < 4 && !sim.floorHits && !sim.scored) sim.step();
  return sim;
}
const swipe = (power = 0) => ({ speed: three.nominal * (1 + power), elevation: three.elevation, azimuth: 0, backspin: BACKSPIN });
function shoot(held: number, power = 0, d = DIFFICULTIES.medium) {
  const jump = jumpShot(swipe(power), held, d, three);
  return { jump, sim: fly(jump.from, jump.launch), rush: rushOf(jump, d, three) };
}

it('měřič 24 vteřin trefí jen přestřelená trojka a další hod začíná znovu', () => {
  expect(fly().touchedClock).toBe(false);
  const powers = Array.from({ length: 41 }, (_, i) => i / 200);
  const hits = powers.filter((p) => fly(undefined, {}, p).touchedClock);
  expect(hits.length).toBeGreaterThan(2);
  expect(Math.min(...hits)).toBeGreaterThan(three.bank[1]);
  const sim = fly(undefined, {}, hits[1]);
  expect([sim.touchedClock, sim.scored]).toEqual([true, false]);
  sim.resetShot();
  expect(sim.touchedClock).toBe(false);
});

it('zóny trojky odpovídají simulaci', () => {
  for (const azimuth of [-three.aim, 0, three.aim]) for (const p of [...three.power, 0]) expect(fly(undefined, {}, p, azimuth).scored, `${p} ${azimuth}`).toBe(true);
  for (const p of three.bank) expect(fly(undefined, {}, p).touchedBoard && fly(undefined, {}, p).scored, `deska ${p}`).toBe(true);
  expect(fly().clean).toBe(true);
  for (const p of [-0.03, 0.025, 0.08]) expect(fly(undefined, {}, p).scored, String(p)).toBe(false);
});

it('přesný tah na vrcholu výskoku padá na každé obtížnosti', () => {
  for (const d of levels) {
    const { sim, rush, jump } = shoot(BEST, 0, d);
    expect([sim.clean && sim.scored, rush]).toEqual([true, 0]);
    expect(jump.from.y).toBeCloseTo(three.release.y, 3);
  }
});

it('v zeleném úseku výskoku přesný tah padne, s obtížností se zužuje', () => {
  for (const d of levels) {
    const [low, high] = beatZone(d, three);
    // 1 je odraz, -1 dopad
    for (const beat of [low * 0.9, high * 0.9]) expect(shoot(BEST - beat * (APEX - JUMP.up), 0, d).sim.scored, `${d.label} ${beat}`).toBe(true);
  }
  const widths = levels.map((d) => beatZone(d, three)[1] - beatZone(d, three)[0]);
  expect(widths[0]).toBeGreaterThan(widths[1]);
  expect(widths[1]).toBeGreaterThan(widths[2]);
});

it('zelený tah v zeleném úseku výskoku padne vždycky, i na okrajích obou zón', () => {
  for (const d of levels) for (const edge of beatZone(d, three)) for (const power of three.power) for (const azimuth of [-three.aim, three.aim]) {
    const held = BEST - edge * 0.99 * (APEX - JUMP.up);
    const { from, launch } = jumpShot({ ...swipe(power), azimuth }, held, d, three);
    expect(fly(from, launch).scored, `${d.label} ${edge} ${power} ${azimuth}`).toBe(true);
  }
});

it('zpoždění telefonu zelený hod nezkazí ani nezachrání pozdní', () => {
  for (const d of levels) for (const late of [0.02, 0.05]) {
    for (const edge of beatZone(d, three)) {
      const held = BEST - edge * 0.99 * (APEX - JUMP.up);
      const { from, launch, timing } = jumpShot(swipe(), held, d, three, held + late);
      expect(fly(from, launch).scored, `${d.label} ${edge} ${late}`).toBe(true);
      expect(timing).toBe(jumpShot(swipe(), held, d, three).timing);
      expect(from.y - three.release.y).toBeCloseTo(jumpHeight(held + late + PUSH) - jumpHeight(APEX), 6);
    }
    const { from, launch } = jumpShot(swipe(), LAST_HOLD - late, d, three, LAST_HOLD);
    expect(fly(from, launch).scored).toBe(false);
  }
});

it('uspěchaný hod přeletí, předržený nedoletí a rada to řekne', () => {
  for (const d of levels) {
    const early = shoot(0.1, 0, d);
    const late = shoot(LAST_HOLD, 0, d);
    expect([early.sim.scored, early.rush > 0, early.jump.power > three.power[1]]).toEqual([false, true, true]);
    expect([late.sim.scored, late.rush < 0, late.jump.power < three.power[0]]).toEqual([false, true, true]);
    expect(verdict(early.sim, swipe(), false, three, early.rush)[0]).toBe('Moc brzy');
    expect(verdict(late.sim, swipe(), false, three, late.rush)[0]).toBe('Moc pozdě');
    // tah uťatý dopadem začal pozdě, nebyl pomalý
    expect(verdict(late.sim, swipe(-0.05), true, three, late.rush)[0]).toBe('Moc pozdě');
    // o půlku kratší tah je horší chyba než drobné zpoždění
    const [message, advice] = verdict(late.sim, swipe(-0.1), false, three, rushOf({ timing: beatZone(d, three)[0] - 0.05 }, d, three));
    expect([message, advice]).toEqual(['Krátké', 'Prodluž tah a hoď dřív, na vrcholu výskoku']);
  }
});

it('trojka se dá trefit i z odrazu a z pádu, jen je potřeba jiná délka tahu', () => {
  for (const d of levels) for (const [held, phase] of [[0.1, 'rise'], [LAST_HOLD - 0.05, 'fade']] as const) {
    const hits = Array.from({ length: 41 }, (_, i) => shoot(held, (i - 20) / 500, d)).filter(({ sim }) => sim.scored);
    expect(hits.length, `${d.label} ${phase}`).toBeGreaterThan(1);
    expect(phaseOf(hits[0].jump.timing, !hits[0].rush)).toBe(phase);
  }
  expect([phaseOf(0.03, true), phaseOf(0.15, true)]).toEqual(['peak', 'apex']);
});

it('výskok je fyzikální: vrchol, dopad, žádné trhnutí boků', () => {
  expect(jumpHeight(APEX)).toBeGreaterThan(0.3);
  expect(jumpHeight(APEX)).toBeLessThan(0.4);
  expect(jumpVelocity(APEX)).toBeCloseTo(0);
  expect([jumpHeight(JUMP.up - 0.01), jumpHeight(LANDING + 0.01)]).toEqual([0, 0]);
  expect(LAST_HOLD + PUSH).toBeLessThan(LANDING);
  // boky vůči zemi: výška skoku, výpon a pokrčení nohou; kotník je zhruba 14 cm za špičkou
  const hips = (t: number) => jumpHeight(t) + 0.14 * Math.sin(jumpPose(t, 'heel')) - jumpPose(t, 'crouch');
  for (let t = 0.01; t < JUMP.end; t += 0.005) {
    const [before, after] = [hips(t) - hips(t - 0.005), hips(t + 0.005) - hips(t)];
    expect(Math.abs(after - before) / 0.005, t.toFixed(3)).toBeLessThan(0.6);
  }
});

it('ukazatel výskoku má vrchol v polovině a jde pořád dopředu', () => {
  expect(gauge(0)).toBe(0);
  expect(gauge(BEST)).toBeCloseTo(Math.PI, 5);
  for (let t = 0; t < LAST_HOLD - 0.01; t += 0.01) expect(gauge(t + 0.01)).toBeGreaterThan(gauge(t));
});

it('i z trojky jde dát koš nohou', () => {
  const from = KICK_FROM.clone().setZ(KICK_FROM.z + three.depth);
  let scored = 0;
  // kolem třetiny síly
  for (let i = -5; i <= 5; i++) {
    const sim = new Simulation();
    sim.launch(from, aimKick(0.333 + i / 100, 0, DIFFICULTIES.easy, three));
    while (!sim.scored && !sim.floorHits) sim.step();
    if (sim.scored) scored++;
  }
  expect(scored).toBeGreaterThan(5);
});
