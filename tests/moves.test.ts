import { expect, it } from 'vitest';
import { LINES } from '../src/lines';
import { moveAt, moveLength, type Move } from '../src/moves';

const MOVES: Move[] = ['fist', 'punch', 'arms', 'head', 'shrug', 'wave', 'scold', 'follow', 'slap', 'jordan', 'no', 'sixseven', 'give', 'sleep', 'hello'];

it('gesto plynule začne i skončí ve volném postoji', () => {
  for (const move of MOVES) {
    expect(moveAt(move, 0).weight).toBe(0);
    expect(moveAt(move, moveLength(move)).weight).toBeCloseTo(0);
    let last = 0;
    let top = 0;
    for (let time = 0; time <= moveLength(move); time += 1 / 60) {
      const { weight, t } = moveAt(move, time);
      expect(Math.abs(weight - last)).toBeLessThan(0.12);
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThanOrEqual(1);
      last = weight;
      top = Math.max(top, weight);
    }
    expect(top).toBeCloseTo(1);
    // nejkratší čas mezi minutým hodem a chycením míče jsou asi 2 s
    expect(moveLength(move)).toBeLessThan(1.8);
  }
});

it('ruka v gestu dosáhne tam, kam má', () => {
  for (const move of MOVES) {
    for (let time = 0; time < moveLength(move); time += 0.05) {
      const { from, to } = moveAt(move, time);
      for (const arm of [from.right, from.left, to.right, to.left]) if (arm && !arm.onHead) expect(arm.wrist.length()).toBeLessThan(1);
    }
  }
});

it('hlášky po hodu mají gesta, s míčem v ruce se jen mává na pozdrav', () => {
  const moves = (text: string) => LINES.find((line) => line.text === text)!.moves;
  expect(moves('Airball!')).toEqual(['head', 'no']);
  expect(moves('To může hrát koza s prasetem!')).toEqual(['arms']);
  expect(LINES.filter((line) => line.moves?.includes('hello')).map((line) => line.text)).toEqual(['Dobrý den, pane správče!']);
  expect(moves('Papoušku, rozsviť!')).toBeUndefined();
  expect(moves('Pane správče, jedno pivečko!')).toBeUndefined();
  expect(moves('Jdeme do béčka!')).toBeUndefined();
});

it('beze slov hráč dělá jen gesta, která dávají smysl i bez hlášky', () => {
  for (const { moves, quiet = moves } of LINES) expect(quiet ?? []).not.toContain('scold');
});
