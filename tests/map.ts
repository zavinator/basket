import { mkdirSync, writeFileSync } from 'node:fs';
import { expect } from 'vitest';
import { BACKSPIN, ELEVATION, NOMINAL_SPEED, RELEASE } from '../src/input';
import { Simulation } from '../src/physics/simulation';

/** Část mapy úspěšnosti rychlost × směr; soubory map-*.test.ts ji počítají souběžně. */
export function checkMap(from: number, to: number, minMakes: number): void {
  const rows: string[] = [];
  let makes = 0;
  for (let a = from; a <= to; a += 0.5) {
    let row = `${a.toFixed(1).padStart(5)}° `;
    for (let s = -8; s <= 12; s += 0.5) {
      const sim = new Simulation();
      sim.launch(RELEASE, {
        speed: NOMINAL_SPEED * (1 + s / 100), elevation: ELEVATION, azimuth: (a * Math.PI) / 180, backspin: BACKSPIN,
      });
      while (sim.time < 4 && sim.floorHits === 0 && !sim.scored) sim.step();
      if (sim.scored) makes++;
      row += sim.scored ? (sim.touchedHoop ? 'o' : '#') : '.';
      if (Math.abs(a) <= 0.5 && Math.abs(s) <= 0.5) expect(sim.scored, `${a}° ${s} %`).toBe(true);
    }
    rows.push(row);
  }
  mkdirSync('shots', { recursive: true });
  writeFileSync(`shots/map${from}.txt`, `v0 = ${NOMINAL_SPEED.toFixed(3)} m/s, sloupce -8..+12 % po 0,5 %  (# čistý, o s dotykem)\n${rows.join('\n')}\n`);
  expect(makes).toBeGreaterThan(minMakes);
}
