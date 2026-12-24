import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { Simulation } from '../src/physics/simulation';
import { isSpecial, Replay } from '../src/replay';

test('zajímavý koš se pozná podle průběhu', () => {
  const plain = { rimHits: 0, board: false, spin: false, hang: 0 };
  expect(isSpecial(plain)).toBe(false);
  expect(isSpecial({ ...plain, rimHits: 1, hang: 0.2 })).toBe(false);
  expect(isSpecial({ ...plain, spin: true })).toBe(true);
  expect(isSpecial({ ...plain, rimHits: 1, board: true, hang: 0.3 })).toBe(true);
  expect(isSpecial({ ...plain, rimHits: 5, hang: 0.8 })).toBe(true);
});

/** Odehraje koš, který `hits`krát ťukl do obruče. */
function play(replay: Replay, hits = 5): boolean {
  const sim = new Simulation();
  replay.reset();
  for (let i = 0; i <= 60; i++) {
    sim.time = i / 30;
    if (i >= 30 && i < 30 + 3 * hits && i % 3 === 0) replay.impact('rim', sim.time);
    sim.scored = i > 45;
    replay.record(sim, [new Vector3(0, i, 0)]);
  }
  return replay.start(sim, false);
}

test('záznam se přehraje do konce, neopakuje se hned, obyčejný koš přijde později a jde vypnout', () => {
  const replay = new Replay();
  const shown = Array.from({ length: 12 }, () => play(replay));
  expect(shown.filter(Boolean).length).toBe(6);
  expect(Array.from({ length: 10 }, () => play(new Replay(), 0)).some(Boolean)).toBe(false);
  const plain = new Replay();
  expect(Array.from({ length: 10 }, () => play(plain, 0)).filter(Boolean).length).toBe(2);

  while (!play(replay));
  let steps = 0;
  while (replay.playing && steps++ < 2000) replay.advance(1 / 60);
  expect(replay.playing).toBeNull();
  expect(steps).toBeLessThan(600);

  replay.enabled = false;
  expect(Array.from({ length: 12 }, () => play(replay)).some(Boolean)).toBe(false);
});
