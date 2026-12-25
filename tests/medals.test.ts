import { expect, it, vi } from 'vitest';
import { Medals, type ShotResult } from '../src/medals';

const shot = (o: Partial<ShotResult> = {}): ShotResult => ({ scored: true, clean: false, bank: false, spin: false, ...o });
const ids = (m: { id: string }[]) => m.map((x) => x.id);

it('série se počítají za sebou a každá medaile se dá získat jen jednou', () => {
  const medals = new Medals();
  medals.startRound();
  expect(ids(medals.record(shot(), 'easy'))).toEqual(['first']);
  expect(medals.record(shot({ bank: true }), 'easy')).toEqual([]);
  expect(ids(medals.record(shot({ bank: true }), 'easy'))).toEqual(['streak3', 'bank2']);
  medals.record(shot({ scored: false }), 'easy');
  for (let i = 0; i < 3; i++) expect(medals.record(shot(), 'easy')).toEqual([]);
  expect(medals.total).toBe(6);
});

it('medaile za celé kolo a těžkou obtížnost', () => {
  const medals = new Medals();
  medals.startRound();
  for (let i = 0; i < 4; i++) medals.record(shot(), 'hard');
  expect(ids(medals.record(shot(), 'hard'))).toContain('hard');
  expect(medals.finish('10', 9, 10, 'hard')).toEqual([]);
  expect(ids(medals.finish('10', 10, 10, 'hard'))).toEqual(['perfect']);
});

it('stejná medaile na vyšší obtížnosti se vylepší, na nižší už ne', () => {
  const medals = new Medals();
  medals.startRound();
  expect(medals.record(shot(), 'medium')[0]).toMatchObject({ id: 'first', level: 'medium', upgrade: false });
  expect(medals.record(shot(), 'easy')).toEqual([]);
  expect(medals.record(shot({ scored: false }), 'hard')).toEqual([]);
  expect(medals.record(shot(), 'hard')).toMatchObject([{ id: 'first', level: 'hard', upgrade: true }]);
  expect(medals.earned.get('first')).toBe('hard');
});

it('medaile za zrušený režim se z uloženého postupu nepočítá', () => {
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ earned: { first: 'hard', called: 'easy' }, total: 7 }) });
  const medals = new Medals();
  vi.unstubAllGlobals();
  expect([...medals.earned]).toEqual([['first', 'hard']]);
  expect(medals.total).toBe(7);
});
