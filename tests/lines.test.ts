import { expect, it } from 'vitest';
import { isShort } from '../src/game';
import { DIFFICULTIES, RELEASE, swipeToLaunch } from '../src/input';
import { LINES, remark, type Line } from '../src/lines';
import { Simulation } from '../src/physics/simulation';

/** Všechny hlášky, které po takovém hodu můžou zaznít; `length` je délka tahu vůči ideální. */
function said(length: number, side = 0, last: Line | null = null): string[] {
  const aim = swipeToLaunch({ x: 0, y: 0 }, { x: Math.sin(side) * length * 340, y: -Math.cos(side) * length * 340 }, 1000, DIFFICULTIES.medium)!;
  const sim = new Simulation();
  sim.launch(RELEASE, aim);
  while (!sim.scored && !sim.floorHits) sim.step();
  const all = new Set<string>();
  for (let i = 0; i < 200; i++) all.add(remark(sim, isShort(aim), last)?.text ?? '');
  return [...all].sort();
}

it('minutou obruč hráč okomentuje podle toho, jak hod dopadl', () => {
  // koš a hod do obruče nechá být
  expect(said(1)).toEqual(['']);
  expect(said(0.93)).toEqual(['']);
  // nedohodil
  expect(said(0.5)).toEqual(['Airball!', 'Das ist wenig!', 'Haluz!', 'Ježišmarja!', 'To je málo!', 'To snad ne!']);
  // vedle, ale dost daleko
  expect(said(1.05, 0.5)).toEqual(['Airball!', 'Haluz!', 'Ježišmarja!', 'To snad ne!']);
  // od desky rovnou na zem
  const board = { scored: false, touchedRim: false, touchedBoard: true, touchedCorner: false };
  const all = new Set<string>();
  let last: Line | null = null;
  // ozve se po každém takovém hodu, pokaždé jinak
  for (let i = 0; i < 200; i++) {
    const line: Line = remark(board, false, last)!;
    expect(line).not.toBe(last);
    all.add((last = line).text);
  }
  expect([...all].sort()).toEqual(['Cihla!', 'Haluz!', 'Ježišmarja!', 'To snad ne!']);
});

it('zásah do rohu desky nebo těsně vedle něj má vlastní hlášku', () => {
  const hit = (x: number, y: number) => {
    const sim = new Simulation();
    sim.ball.pos.set(x, y, 0.2);
    sim.ball.vel.set(0, 0, -6);
    while (!sim.floorHits) sim.step();
    return sim;
  };
  for (const [x, y] of [[0.85, 3.9], [-0.95, 4], [0.8, 3], [-0.85, 2.95]]) {
    const sim = hit(x, y);
    expect(sim.touchedBoard).toBe(true);
    const line = remark(sim, false, null)!;
    expect(line.text).toBe('Do prdele, na roh desky!');
    // ozve se vždy, i podruhé za sebou a když se míč pak dotkl obruče, jen ne po koši
    expect(remark({ ...sim, touchedRim: true }, false, line)).toBe(line);
    expect(remark({ ...sim, scored: true }, false, null)).toBe(null);
  }
  // horní hrana uprostřed ani boční hrana v půli výšky roh není
  expect(hit(0.4, 3.9).touchedCorner).toBe(false);
  expect(hit(0.85, 3.45).touchedCorner).toBe(false);
});

it('stejnou hlášku dvakrát po sobě neřekne', () => {
  const fluke = LINES.find((line) => line.text === 'Haluz!')!;
  expect(said(0.5, 0, fluke)).not.toContain('Haluz!');
});

it('úseky nahrávek se nepřekrývají', () => {
  const takes = LINES.map((line) => line.take).sort((a, b) => a[0] - b[0]);
  takes.slice(1).forEach(([start], i) => expect(start).toBeGreaterThanOrEqual(takes[i][0] + takes[i][1]));
});
