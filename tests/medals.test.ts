import { expect, it } from 'vitest';
import { Medals, type ShotResult } from '../src/medals';

const shot = (o: Partial<ShotResult> = {}): ShotResult => ({ ok: true, scored: true, clean: false, bank: false, spin: false, ...o });
const ids = (m: { id: string }[]) => m.map((x) => x.id);

it('série se počítají za sebou a každá medaile se dá získat jen jednou', () => {
  const medals = new Medals();
  medals.startRound();
  expect(ids(medals.record(shot(), 'easy'))).toEqual(['first']);
  expect(medals.record(shot({ bank: true }), 'easy')).toEqual([]);
  expect(ids(medals.record(shot({ bank: true }), 'easy'))).toEqual(['streak3', 'bank2']);
  medals.record(shot({ scored: false, ok: false }), 'easy');
  for (let i = 0; i < 3; i++) expect(medals.record(shot(), 'easy')).toEqual([]);
  expect(medals.total).toBe(6);
});

it('medaile za celé kolo a těžkou obtížnost', () => {
  const medals = new Medals();
  medals.startRound();
  for (let i = 0; i < 4; i++) medals.record(shot(), 'hard');
  expect(ids(medals.record(shot(), 'hard'))).toContain('hard');
  expect(medals.finish('10', 9, 10)).toEqual([]);
  expect(ids(medals.finish('10', 10, 10))).toEqual(['perfect']);
});
