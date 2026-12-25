import { expect, it } from 'vitest';
import { LINES } from '../src/lines';
import { moveAt, moveLength, type Move } from '../src/moves';

const MOVES: Move[] = ['fist', 'punch', 'arms', 'head', 'shrug', 'wave'];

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

it('hlášky po hodu mají gesto, volání a pozdravy s míčem v ruce ne', () => {
  const move = (text: string) => LINES.find((line) => line.text === text)!.move;
  expect(move('Airball!')).toBe('head');
  expect(move('To může hrát koza s prasetem!')).toBe('arms');
  expect(move('Papoušku, rozsviť!')).toBeUndefined();
  expect(move('Pane správče, jedno pivečko!')).toBeUndefined();
  expect(move('Jdeme do béčka!')).toBeUndefined();
});
