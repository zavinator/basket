import { expect, it } from 'vitest';
import { Texture, Vector3 } from 'three';
import { GREETINGS } from '../src/lines';
import { Parrot, REPLIES, SAYINGS } from '../src/parrot';
import { GALLERY, HALL } from '../src/physics/constants';

const player = new Vector3(0, 1, 4);
/** Ve tmě za dveřmi nebo dole na schodech. */
const hidden = ({ y, z }: Vector3) => (z < HALL.backZ && y < 2) || (z < HALL.backZ - GALLERY.depth && y < GALLERY.sill);

it('papoušek občas přiletí dveřmi, posedí na ochozu a zase odletí', () => {
  const parrot = new Parrot(new Texture(), new Texture());
  let said = 0;
  parrot.onTalk = () => said++;
  let left = 0;
  parrot.onLeft = () => left++;
  const exits = new Set<number>();
  let [visits, seen, flying, last] = [0, 0, 0, false];
  const minutes = 60;
  for (let t = 0; t < minutes * 60; t += 1 / 30) {
    parrot.update(1 / 30, player, true);
    if (t % 3 < 1 / 30) parrot.tease();
    const { position } = parrot.root;
    if (parrot.here !== last) {
      if (parrot.here) visits++;
      // objeví se i zmizí jedině ve tmě za dveřmi nebo dole na schodech
      expect(hidden(position), `${position.toArray()}`).toBe(true);
      // hráč ho pak volá tam, kudy odletěl
      if (!parrot.here) {
        expect(parrot.whereabouts.distanceTo(position)).toBeLessThan(2);
        exits.add(Math.sign(position.x));
      }
    }
    last = parrot.here;
    expect(parrot.root.visible).toBe(parrot.here);
    if (!parrot.here) continue;
    seen++;
    expect(position.y).toBeLessThan(HALL.height - 1);
    if (Math.abs(position.y - GALLERY.sill) > 0.3) flying++;
  }
  expect(exits.size).toBe(2);
  expect(visits / minutes).toBeGreaterThan(0.3);
  expect(visits / minutes).toBeLessThan(0.8);
  expect(seen / (minutes * 60 * 30)).toBeLessThan(0.35);
  expect(flying).toBeLessThan(seen / 2);
  // za každou návštěvu právě jednou; poslední může ještě trvat
  expect(visits - said).toBeGreaterThanOrEqual(0);
  expect(visits - said).toBeLessThanOrEqual(1);
  expect(left).toBe(parrot.here ? visits - 1 : visits);
});

it('hráče popíchne jednou za návštěvu, hned po jeho hodu v druhé půlce návštěvy; bez hodu mlčí a po čase odletí', () => {
  const parrot = new Parrot(new Texture(), new Texture());
  let said: number[] = [];
  let sitting = 0;
  parrot.onTalk = () => said.push(sitting);
  // rozestup hodů; bez hodů nakonec odletí mlčky
  for (const every of [4, 9, Infinity]) for (let visit = 0; visit < 15; visit++) {
    while (!parrot.here) parrot.update(1 / 20, player, true);
    [said, sitting] = [[], 0];
    let thrown = 0;
    for (const last = new Vector3(); parrot.here;) {
      last.copy(parrot.root.position);
      parrot.update(1 / 20, player, true);
      if (last.equals(parrot.root.position)) sitting += 1 / 20;
      if ((thrown += 1 / 20) < every) continue;
      thrown = 0;
      const before = said.length;
      parrot.tease();
      // ozve se přesně v okamžiku hodu
      expect(parrot.talking || said.length === before).toBe(true);
    }
    expect(said.length).toBe(every === Infinity ? 0 : 1);
    if (said.length) expect(said[0]).toBeGreaterThan(6.5);
    expect(sitting).toBeLessThan(50);
  }
});

it('bez hry nepřiletí; na kliknutí mluví, ale neskáče si do řeči', () => {
  const parrot = new Parrot(new Texture(), new Texture());
  let said = 0;
  parrot.onTalk = () => said++;
  const wait = (seconds: number, invited: boolean) => {
    for (let t = 0; t < seconds; t += 1 / 30) parrot.update(1 / 30, player, invited);
  };
  wait(300, false);
  parrot.talk();
  expect([parrot.here, said]).toEqual([false, 0]);
  while (!parrot.here) wait(0.1, true);
  parrot.talk();
  parrot.talk();
  expect(said).toBe(1);
  wait(2, true);
  parrot.talk();
  expect(said).toBe(2);
});

it('na kliknutí říká pořád totéž, sám od sebe střídá ostatní hlášky', () => {
  const parrot = new Parrot(new Texture(), new Texture());
  const said: number[] = [];
  parrot.onTalk = (take) => said.push(take);
  for (let visit = 0; visit < 8; visit++) {
    while (!parrot.seated) parrot.update(1 / 20, player, true);
    parrot.talk();
    while (parrot.here) {
      parrot.update(1 / 20, player, true);
      if (!parrot.talking) parrot.tease();
    }
  }
  expect(said.filter((_, i) => i % 2 === 0)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
  const own = said.filter((_, i) => i % 2);
  expect([...own.slice(0, 3)].sort()).toEqual([1, 2, 3]);
  expect(own.slice(3)).toEqual(own.slice(0, -3));
  for (const { length, words } of SAYINGS) expect(words.flat().at(-1)).toBeLessThanOrEqual(length);
});

it('na každý pozdrav má odpověď, na „Dobrý den“ i zamává a křídlo zase složí', () => {
  expect(GREETINGS.map(({ text }, i) => [text, REPLIES[i].text])).toEqual([
    ['Dobrý den, pane správče!', 'Dobrej!'], ['Pane správče, dal bych si uzenku!', 'Pivo, né?'], ['Pane správče, jedno pivečko!', 'Jelita si tady dali sraz!'],
  ]);
  const parrot = new Parrot(new Texture(), new Texture());
  const medals: unknown[] = [];
  parrot.onTalk = (_, medal) => medals.push(medal);
  while (!parrot.seated) parrot.update(1 / 20, player, true);
  for (const reply of REPLIES) {
    parrot.talk(reply);
    expect(parrot['waved'] !== null).toBe(reply === REPLIES[0]);
    for (let t = 0; t < 3; t += 1 / 20) parrot.update(1 / 20, player, true);
    expect(parrot['waved']).toBe(null);
  }
  expect(medals).toEqual([undefined, undefined, 'mytinka']);
});

it('po vypnutí v menu hned zmizí a nezhasne', () => {
  const parrot = new Parrot(new Texture(), new Texture());
  let left = 0;
  parrot.onLeft = () => left++;
  while (!parrot.here) parrot.update(0.1, player, true);
  parrot.dismiss();
  for (let t = 0; t < 600; t += 0.1) parrot.update(0.1, player, false);
  expect([parrot.here, parrot.root.visible, left]).toEqual([false, false, 0]);
});

it('sedá na různá místa ochozu, ale jen tam, kde je vidět', () => {
  const parrot = new Parrot(new Texture(), new Texture());
  parrot.inView = ({ x }) => x > -3 && x < 0;
  const seats = new Set<number>();
  for (let visit = 0; visit < 60; visit++) {
    while (!parrot.here) parrot.update(1 / 20, player, true);
    for (let last = new Vector3(NaN); !last.equals(parrot.root.position);) {
      last.copy(parrot.root.position);
      parrot.update(1 / 20, player, true);
    }
    seats.add(Number(parrot.root.position.x.toFixed(2)));
    while (parrot.here) parrot.update(1 / 20, player, true);
  }
  expect([...seats].sort((a, b) => a - b)).toEqual([-2.6, -1.8, -1.1, -0.7]);
});

it('hlášku dořekne stejně rychle i ve zpomaleném záběru a když mezitím odletí', () => {
  const parrot = new Parrot(new Texture(), new Texture());
  const fly = () => parrot.update(1 / 20, player, true);
  const duration = (step: () => void) => {
    parrot.talk();
    let time = 0;
    for (; parrot.talking && time < 5; time += 1 / 20) step();
    return time;
  };
  while (!parrot.seated) fly();
  const usual = duration(fly);
  expect(duration(() => parrot.update(0.3 / 20, player, false, 1 / 20))).toBeCloseTo(usual);
  // promluví až na poslední chvíli, než zmizí
  for (let last = false; parrot.here;) {
    fly();
    if (!parrot.seated && !last && hidden(parrot.root.position)) {
      parrot.talk();
      last = true;
    }
  }
  expect(parrot.talking).toBe(true);
  for (let t = 0; t < 2; t += 1 / 20) fly();
  expect(parrot.talking).toBe(false);
});
