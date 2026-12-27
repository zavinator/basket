import { expect, it } from 'vitest';
import { reach } from '../src/game';
import { DIFFICULTIES, RELEASE, swipeToLaunch } from '../src/input';
import { LINES, Mood, offRim, reaction, remark, type Line } from '../src/lines';
import { Simulation } from '../src/physics/simulation';
import { evenly, pick, use } from '../src/variety';

/** Hráč hlášku řekne nahlas. */
const say = (line: Line | null) => (line ? use(line).text : '');
/** Všechny hlášky, které po takovém hodu můžou zaznít; `length` je délka tahu vůči ideální. */
function said(length: number, side = 0): string[] {
  const aim = swipeToLaunch({ x: 0, y: 0 }, { x: Math.sin(side) * length * 340, y: -Math.cos(side) * length * 340 }, 1000, DIFFICULTIES.medium)!;
  const sim = new Simulation();
  sim.launch(RELEASE, aim);
  while (!sim.scored && !sim.floorHits) sim.step();
  const all = new Set<string>();
  for (let i = 0; i < 200; i++) all.add(say(remark(sim, reach(sim, aim))));
  return [...all].sort();
}

it('minutou obruč hráč okomentuje podle toho, jak hod dopadl', () => {
  // koš a hod do obruče nechá být
  expect(said(1)).toEqual(['']);
  expect(said(0.93)).toEqual(['']);
  // nedohodil
  expect(said(0.5)).toEqual(['Airball!', 'Das ist wenig!', 'Haluz!', 'Ježišmarja!', 'Málo!', 'To je málo!']);
  // přes desku a od desky rovnou na zem
  expect(said(3)).toEqual(['Airball!', 'Haluz!', 'Ježišmarja!', 'Moc!', 'To je moc!']);
  expect(said(2.3)).toEqual(['Cihla!', 'Haluz!', 'Ježišmarja!', 'Moc!', 'To je moc!']);
  // vedle, ale dost daleko
  expect(said(1.05, 0.5)).toEqual(['Airball!', 'Haluz!', 'Ježišmarja!']);
  // od desky rovnou na zem
  const board = { scored: false, touchedRim: false, touchedBoard: true, touchedCorner: false };
  const all = new Set<string>();
  let last: Line | null = null;
  // ozve se po každém takovém hodu, pokaždé jinak
  for (let i = 0; i < 200; i++) {
    const line: Line = use(remark(board, null)!);
    expect(line).not.toBe(last);
    all.add((last = line).text);
  }
  expect([...all].sort()).toEqual(['Cihla!', 'Haluz!', 'Ježišmarja!']);
});

it('jak často hráč promluví nebo udělá jen gesto, závisí na tom, jak silný zážitek to byl', () => {
  const shares = (text: string, bounced = false, scored = false) => {
    const line = LINES.find((l) => l.text === text)!;
    const all = Array.from({ length: 4000 }, () => reaction(line, bounced, scored));
    return ['aloud', 'gesture'].map((kind) => all.filter((r) => r === kind).length / all.length);
  };
  const expectShares = ([aloud, gesture]: number[], a: number, g: number) => {
    expect(Math.abs(aloud - a)).toBeLessThan(0.05);
    expect(Math.abs(gesture - g)).toBeLessThan(0.05);
  };
  for (const text of ['Do prdele, na roh desky!', 'To jsme si je dali!', 'Hotovej Michael Jordan!']) expect(shares(text)).toEqual([1, 0]);
  for (const text of ['Padá to tam samo!', 'Jó!', 'To je škoda!', 'Doprčic!', 'Né!']) expectShares(shares(text), 0.5, 0.35);
  for (const text of ['Airball!', 'Cihla!', 'Haluz!', 'Málo!', 'To je moc!']) expectShares(shares(text), 0.7, 0.25);
  for (const text of ['Já se na to…', 'To je tím míčem!', 'Tak jsem to chtěl!']) expectShares(shares(text), 0.5, 0.2);
  // „Haluz!“ po koši o desku zní stejně často jako ostatní
  expectShares(shares('Haluz!', false, true), 0.5, 0.2);
  for (const text of ['Málo!', 'Doprčic!']) expectShares(shares(text, true), 0.25, 0.15);
});

it('odraz od obruče ven má hlášku podle toho, jestli byl krátký, nebo dlouhý', () => {
  const lines = (length: number) => {
    const aim = swipeToLaunch({ x: 0, y: 0 }, { x: 0, y: -length * 340 }, 1000, DIFFICULTIES.medium)!;
    const sim = new Simulation();
    sim.launch(RELEASE, aim);
    while (!sim.scored && !sim.floorHits) sim.step();
    return { front: sim.touchedFront, rim: sim.touchedRim, scored: sim.scored, said: Array.from({ length: 300 }, () => say(offRim(sim, reach(sim, aim), false))) };
  };
  const short = lines(0.9);
  expect([short.front, short.scored]).toEqual([true, false]);
  expect([...new Set(short.said)].sort()).toEqual(['Das ist wenig!', 'Málo!', 'To je málo!']);
  expect(lines(1).said.some(Boolean)).toBe(false);
  for (const length of [1.14, 1.16, 1.2]) {
    const long = lines(length);
    expect([long.front, long.rim, long.scored]).toEqual([false, true, false]);
    expect([...new Set(long.said)].sort()).toEqual(['Doprčic!', 'Moc!', 'Né!', 'To je moc!', 'To snad není pravda!']);
  }
});

it('míč, který na obruči zatancoval a vypadl, hráč okomentuje pokaždé jinak', () => {
  const sim = { scored: false, touchedRim: true, touchedFront: true };
  const all = new Set<string>();
  let last: Line | null = null;
  for (let i = 0; i < 12; i++) {
    const line: Line = use(offRim(sim, 'short', true)!);
    expect(line).not.toBe(last);
    all.add((last = line).text);
  }
  expect([...all].sort()).toEqual(['Ale próč, co blbneš?!', 'Doprčic!', 'Né!', 'To je škoda!', 'To snad není pravda!', 'Týý voéé!']);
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
    const line = remark(sim, null)!;
    expect(line.text).toBe('Do prdele, na roh desky!');
    // ozve se vždy, i podruhé za sebou a když se míč pak dotkl obruče, jen ne po koši
    expect(remark({ ...sim, touchedRim: true }, null)).toBe(line);
    expect(remark({ ...sim, scored: true }, null)).toBe(null);
  }
  // horní hrana uprostřed ani boční hrana v půli výšky roh není
  expect(hit(0.4, 3.9).touchedCorner).toBe(false);
  expect(hit(0.85, 3.45).touchedCorner).toBe(false);
  // ani místo mezi malým čtvercem a rohem desky
  for (const [x, y] of [[0.3, 3.5], [0.65, 3.7], [-0.7, 3.15]]) expect(hit(x, y).touchedCorner, `${x} ${y}`).toBe(false);
});

it('stejnou hlášku nezopakuje hned, ani když přijde z jiné příležitosti nebo se mezitím jen chystal něco říct', () => {
  const rim = { scored: false, touchedRim: true, touchedFront: false };
  const wide = { scored: false, touchedRim: false, touchedBoard: false, touchedCorner: false };
  let last: Line | null = null;
  for (let i = 0; i < 600; i++) {
    const line: Line = [() => offRim(rim, null, false), () => offRim(rim, 'long', false), () => offRim(rim, null, true), () => remark(wide, 'long')][Math.floor(Math.random() * 4)]()!;
    // jen část hlášek opravdu zazní
    if (Math.random() < 0.6) continue;
    expect(line).not.toBe(last);
    last = use(line);
  }
});

it('výběr se dostane na všechny možnosti a každou nechá odpočinout', () => {
  const options = ['a', 'b', 'c', 'd', 'e', 'f'];
  const order = Array.from({ length: 600 }, () => use(pick(options)));
  order.forEach((item, i) => expect(order.slice(Math.max(0, i - 4), i)).not.toContain(item));
  for (const item of options) expect(order.filter((o) => o === item).length).toBeGreaterThan(70);
  // poloviční šance nevyjde víc než dvakrát za sebou stejně
  const roll = evenly();
  expect(Array.from({ length: 300 }, () => (roll() < 0.5 ? 'A' : 'N')).join('')).not.toMatch(/AAA|NNN/);
});

const FED_UP = ['Já se na to…', 'To snad není možný!'];
const UNLUCKY = ['Ten koš je nějakej malej!', 'To je tím míčem!', 'Teď v tom brouzdám, teď v tom brouzdám!', 'Týý voéé!'];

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
  expect(['Jó!', 'No konečně!', 'Slává!']).toContain(said(true));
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
  const cheers = Array.from({ length: 20 }, () => (mood.record(true, false), say(mood.speak())));
  expect(cheers.flatMap((text, i) => (text ? [i + 1] : []))).toEqual([3, 5, 7, 10, 15, 20]);
  expect(['Jó, to je bomba!', 'Padá to tam samo!', 'Dneska mi to lepí!', 'Krása střídá nádheru!', 'Dej, dej!']).toContain(cheers[2]);
  expect(['To může hrát koza s prasetem!', 'To bych dal i po pěti pivech!', 'To jsme si je dali!', 'Čistá hra!']).toContain(cheers[4]);
  for (const i of [9, 14, 19]) expect(cheers[i]).toContain('Michael Jordan');
  // uspává se jen po trojkách
  const night = (threes: boolean) => Array.from({ length: 60 }, () => {
    const fresh = new Mood(threes);
    return [1, 2, 3, 4, 5].map(() => (fresh.record(true, false), fresh.speak()?.text)).indexOf('Dobrou noc!') + 1;
  });
  expect(night(false).some(Boolean)).toBe(false);
  expect([...new Set(night(true))].sort()).toEqual([0, 3, 5]);
  // od desáté trojky v řadě se střídá s Michaelem Jordanem a zazní vždycky
  const threes = new Mood(true);
  const late = Array.from({ length: 25 }, () => (threes.record(true, false), { text: say(threes.speak()), triumph: threes.triumph }));
  expect(late.flatMap(({ triumph }, i) => (triumph ? [i + 1] : []))).toEqual([10, 15, 20, 25]);
  expect([9, 14, 19].filter((i) => late[i].text === 'Dobrou noc!')).toHaveLength(1);
  // střídají se
  expect(cheers[14]).not.toBe(cheers[9]);
});

it('sedmý koš v kole i sedmý v řadě je „Six seven!“, má přednost a ruka při něm nezůstane nahoře', () => {
  /** Kolikátým hodem v řadě hodů (1 koš, 0 vedle) hlášku řekne. */
  const heard = (shots: string) => {
    const mood = new Mood();
    return [...shots].flatMap((shot, i) => {
      const { proud } = mood;
      mood.record(shot === '1', false);
      const { urgent } = mood;
      const line = mood.speak();
      expect(urgent).toBe(line?.text === 'Six seven!');
      if (line?.text !== 'Six seven!') return [];
      expect(proud).toBe(false);
      expect(line.moves).toEqual(['sixseven']);
      expect(reaction(line, false)).toBe('aloud');
      return [i + 1];
    });
  };
  expect(heard('1111111')).toEqual([7]);
  // sedmý koš je třetí v řadě, pátý v řadě a první po smůle
  expect(heard('11110111')).toEqual([8]);
  expect(heard('11011111')).toEqual([8]);
  expect(heard('1111110001')).toEqual([10]);
  // sedm v řadě krátce po sedmém koši v kole se už neslaví, nejdřív sedmý hod po něm
  expect(heard('10' + '1'.repeat(20))).toEqual([8]);
  expect(heard('111110' + '1'.repeat(20))).toEqual([8]);
  expect(heard('1111110' + '1'.repeat(20))).toEqual([8]);
  expect(heard('11111110' + '1'.repeat(20))).toEqual([7, 15]);
  expect(heard('1'.repeat(7) + '0' + '1'.repeat(7))).toEqual([7, 15]);
});

it('konec série aspoň tří košů hráče naštve, ale jen hned', () => {
  const mood = new Mood();
  const said = (scored: boolean) => (mood.record(scored, false), mood.speak()?.text);
  expect([said(true), said(true), said(false)]).toEqual([undefined, undefined, undefined]);
  for (let i = 0; i < 3; i++) said(true);
  expect(['Ale próč, co blbneš?!', 'Doprčic!', 'To je škoda!', 'To snad není pravda!', 'Týý voéé!']).toContain(said(false));
  expect(said(false)).toBe(undefined);
  // předběhla-li ji jiná hláška, už se k ní nevrátí
  for (let i = 0; i < 4; i++) said(true);
  mood.record(false, false);
  expect(said(false)).toBe(undefined);
});

it('úseky nahrávek se nepřekrývají', () => {
  const takes = LINES.map((line) => line.take).sort((a, b) => a[0] - b[0]);
  takes.slice(1).forEach(([start], i) => expect(start).toBeGreaterThanOrEqual(takes[i][0] + takes[i][1]));
});

it('ruku nechá hráč po hodu nahoře jen před koši, u kterých ji pak gesto podrží', () => {
  const mood = new Mood();
  for (let made = 0; made < 40; made++) {
    const { proud } = mood;
    mood.record(true, false);
    if (mood.speak()?.moves?.includes('follow')) expect(proud).toBe(true);
  }
  expect(LINES.filter((line) => line.moves?.includes('follow')).map((line) => line.text)).toEqual(['Dneska mi to lepí!', 'Krása střídá nádheru!', 'Čistá hra!', 'Říkejte mi Michael Jordan!']);
});
