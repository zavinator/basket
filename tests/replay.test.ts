import { Vector3 } from 'three';
import { expect, test, vi } from 'vitest';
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

test('komplikovaný koš je jen ten, který po obruči tancoval nebo se dokodrcal od desky', () => {
  const messy = (hits: number[], board: boolean, scored = true) => {
    const replay = new Replay();
    const sim = new Simulation();
    if (board) replay.impact('board', 1);
    for (const time of hits) replay.impact('rim', time);
    Object.assign(sim, { scored, touchedBoard: board, time: 1.5 });
    replay.record(sim, []);
    return replay.messy(sim);
  };
  expect(messy([], false)).toBe(false);
  expect(messy([], true)).toBe(false);
  expect(messy([1.1, 1.3], false)).toBe(false);
  expect(messy([1.1], true)).toBe(false);
  expect(messy([1.1, 1.3], true)).toBe(true);
  expect(messy([1.1, 1.2, 1.3], false)).toBe(true);
  // dlouho se rozmýšlel
  expect(messy([0.7], false)).toBe(true);
  expect(messy([1.1, 1.2, 1.3], false, false)).toBe(false);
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
  expect(shown.filter(Boolean).length).toBe(3);
  expect(Array.from({ length: 10 }, () => play(new Replay(), 0)).some(Boolean)).toBe(false);
  const plain = new Replay();
  expect(Array.from({ length: 12 }, () => play(plain, 0)).filter(Boolean).length).toBe(1);

  while (!play(replay));
  let steps = 0;
  while (replay.playing && steps++ < 2000) replay.advance(1 / 60);
  expect(replay.playing).toBeNull();
  expect(steps).toBeLessThan(600);

  replay.enabled = false;
  expect(Array.from({ length: 12 }, () => play(replay)).some(Boolean)).toBe(false);
});

test('nakopnutí se přehraje od nápřahu po náraz do desky: koš vždy, jinak jen někdy', () => {
  const kick = (scored: boolean, luck: number, touch = true) => {
    const replay = new Replay();
    const sim = new Simulation();
    replay.reset();
    for (let time = -0.5; time < 1.5; time += 1 / 60) {
      sim.time = Math.max(0, time);
      if (touch && Math.abs(time - 0.5) < 0.01) replay.impact('board', sim.time);
      sim.scored = scored && time > 0.8;
      replay.record(sim, [new Vector3()], time);
    }
    vi.spyOn(Math, 'random').mockReturnValue(luck);
    const started = replay.startKick();
    vi.restoreAllMocks();
    const times: number[] = [];
    while (replay.playing && times.length < 2000) {
      times.push(replay.playing.time);
      replay.advance(1 / 60);
    }
    return started ? [times[0], times[times.length - 1]] : null;
  };
  const [from, to] = kick(false, 0.1)!;
  expect(from).toBeCloseTo(-0.3);
  expect(to).toBeCloseTo(0.85, 1);
  expect(kick(false, 0.9)).toBeNull();
  expect(kick(true, 0.9)![1]).toBeCloseTo(1.15, 1);
  expect(kick(true, 0.9, false)![1]).toBeCloseTo(1.15, 1);
  expect(kick(false, 0.1, false)).toBeNull();
});
