import { expect, it } from 'vitest';
import { isShort } from '../src/game';
import { DIFFICULTIES, RELEASE, swipeToLaunch } from '../src/input';
import { frontRim, LINES, Mood, remark, type Line } from '../src/lines';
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
  expect(said(0.5)).toEqual(['Airball!', 'Das ist wenig!', 'Haluz!', 'Ježišmarja!', 'To je málo!']);
  // vedle, ale dost daleko
  expect(said(1.05, 0.5)).toEqual(['Airball!', 'Haluz!', 'Ježišmarja!']);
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
  expect([...all].sort()).toEqual(['Cihla!', 'Haluz!', 'Ježišmarja!']);
});

it('krátký hod do přední obroučky hráč občas okomentuje, dlouhý ne', () => {
  const lines = (length: number) => {
    const aim = swipeToLaunch({ x: 0, y: 0 }, { x: 0, y: -length * 340 }, 1000, DIFFICULTIES.medium)!;
    const sim = new Simulation();
    sim.launch(RELEASE, aim);
    while (!sim.scored && !sim.floorHits) sim.step();
    return { front: sim.touchedFront, rim: sim.touchedRim, scored: sim.scored, said: Array.from({ length: 300 }, () => frontRim(sim)?.text ?? '') };
  };
  const short = lines(0.9);
  expect([short.front, short.scored]).toEqual([true, false]);
  expect([...new Set(short.said)].sort()).toEqual(['', 'Das ist wenig!', 'To je málo!']);
  const spoken = short.said.filter(Boolean).length / 300;
  expect(spoken).toBeGreaterThan(0.2);
  expect(spoken).toBeLessThan(0.5);
  for (const length of [1.14, 1.16, 1.2]) {
    const long = lines(length);
    expect([long.front, long.said.some(Boolean)]).toEqual([false, false]);
  }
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

const FED_UP = ['Já se na to…', 'To snad není možný!'];
const UNLUCKY = ['Ten koš je nějakej malej!', 'To je tím míčem!', 'Teď v tom brouzdám, teď v tom brouzdám!'];

it('smůlu hráč komentuje od třetího minutého hodu a první koš po ní ocení', () => {
  const mood = new Mood();
  const said = (scored: boolean, offered = false) => (mood.record(scored, offered), mood.speak()?.text);
  expect([said(false), said(false)]).toEqual([undefined, undefined]);
  // nabídl se kop
  expect(FED_UP).toContain(said(false, true));
  expect(said(false, true)).toBe(undefined);
  expect(UNLUCKY).toContain(said(false, true));
  expect([said(false, true), said(false, true)]).toEqual([undefined, undefined]);
  expect(UNLUCKY).toContain(said(false, true));
  expect(['Jó!', 'No konečně!']).toContain(said(true));
  expect([said(false), said(true)]).toEqual([undefined, undefined]);
});

it('stížnost, kterou předběhla jiná hláška, počká na další minutý hod', () => {
  const mood = new Mood();
  for (let i = 0; i < 5; i++) mood.record(false, false);
  mood.record(false, false);
  expect(UNLUCKY).toContain(mood.speak()?.text);
  // kop už si vybral, stěžovat si před ním je pozdě
  const other = new Mood();
  for (const offered of [false, false, true, false]) other.record(false, offered);
  expect(other.speak()).toBe(null);
});

it('sérii hráč oslaví třetím, pátým, desátým a pak každým pátým košem', () => {
  const mood = new Mood();
  const cheers = Array.from({ length: 20 }, () => (mood.record(true, false), mood.speak()?.text));
  expect(cheers.flatMap((text, i) => (text ? [i + 1] : []))).toEqual([3, 5, 10, 15, 20]);
  expect(['Jó, to je bomba!', 'Padá to tam samo!', 'Dneska mi to lepí!']).toContain(cheers[2]);
  expect(['To může hrát koza s prasetem!', 'To bych dal i po pěti pivech!']).toContain(cheers[4]);
  for (const i of [9, 14, 19]) expect(cheers[i]).toContain('Michael Jordan');
  // střídají se
  expect(cheers[14]).not.toBe(cheers[9]);
});

it('úseky nahrávek se nepřekrývají', () => {
  const takes = LINES.map((line) => line.take).sort((a, b) => a[0] - b[0]);
  takes.slice(1).forEach(([start], i) => expect(start).toBeGreaterThanOrEqual(takes[i][0] + takes[i][1]));
});
