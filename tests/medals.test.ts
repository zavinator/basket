import { expect, it, vi } from 'vitest';
import { MEDAL_GROUPS, Medals, type ShotResult } from '../src/medals';

const shot = (o: Partial<ShotResult> = {}): ShotResult => ({ scored: true, clean: false, bank: false, corner: false, airball: false, spin: false, dark: false, three: null, night: false, ...o });
const ids = (m: { id: string }[]) => m.map((x) => x.id);

it('série se počítají za sebou a každá medaile se dá získat jen jednou', () => {
  const medals = new Medals();
  medals.startRound();
  expect(ids(medals.record(shot(), 'easy'))).toEqual(['first']);
  expect(medals.record(shot(), 'easy')).toEqual([]);
  expect(ids(medals.record(shot(), 'easy'))).toEqual(['streak3']);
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
  expect(ids(medals.finish('10', 10, 10, 'hard'))).toEqual(['perfect', 'karbanik']);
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

it('kop má medaili sám o sobě, koš z něj další a ta jde na vyšší obtížnosti vylepšit', () => {
  const medals = new Medals();
  expect(ids(medals.kick(true, 'easy'))).toEqual(['kickin']);
  expect(ids(medals.kick(false, 'easy'))).toEqual(['kick']);
  expect(medals.kick(false, 'hard')).toEqual([]);
  expect(medals.kick(true, 'medium')).toMatchObject([{ id: 'kickin', upgrade: true }]);
  expect(medals.total).toBe(0);
});

it('zhasnutí a rozsvícení mají každé svou medaili, jen jednou a bez ohledu na obtížnost', () => {
  const medals = new Medals();
  expect(ids(medals.lights(false, 'easy'))).toEqual(['dark']);
  expect(ids(medals.lights(true, 'easy'))).toEqual(['light']);
  expect([...medals.lights(false, 'hard'), ...medals.lights(true, 'hard')]).toEqual([]);
});

it('koš potmě má medaili, minutý hod ne', () => {
  const medals = new Medals();
  expect(ids(medals.record(shot({ scored: false, dark: true }), 'easy'))).toEqual([]);
  expect(ids(medals.record(shot({ dark: true }), 'easy'))).toEqual(['first', 'darkin']);
  expect(medals.record(shot({ dark: true }), 'easy')).toEqual([]);
});

it('trojky mají vlastní medaile, šestka je nedá', () => {
  const medals = new Medals();
  for (let i = 0; i < 3; i++) medals.record(shot(), 'easy');
  expect([...medals.earned.keys()].filter((id) => /three|apex|peak|rise|fade|phases/.test(id))).toEqual([]);
  medals.startRound();
  expect(ids(medals.record(shot({ three: 'apex' }), 'easy'))).toEqual(['three1']);
  medals.record(shot({ three: 'apex' }), 'easy');
  expect(ids(medals.record(shot({ three: 'apex' }), 'easy'))).toEqual(['three3', 'apex3']);
  expect(medals.record(shot({ scored: false, three: 'fade' }), 'easy')).toEqual([]);
  expect(ids(medals.record(shot({ three: 'fade' }), 'easy'))).toEqual(['fade']);
  expect([medals.threes, medals.total]).toEqual([4, 7]);
  expect(ids(medals.finish('10', 10, 10, 'easy', true))).toEqual(['perfect3', 'karbanik']);
});

it('série šestek a trojek se nemíchají, výkony napříč hrou platí u obojího', () => {
  const medals = new Medals();
  for (let i = 0; i < 5; i++) medals.record(shot({ three: 'other', clean: true, bank: true, spin: true }), 'hard');
  expect([...medals.earned.keys()].sort()).toEqual(['hard', 'three1', 'three3', 'three5']);
  const all = MEDAL_GROUPS.flatMap((g) => g.medals.map((m) => m.id));
  expect(new Set(all).size).toBe(all.length);
});

it('načasování výskoku má medaile: přesně na vrcholu, z odrazu, z pádu a všechno v jednom kole', () => {
  const medals = new Medals();
  medals.record(shot({ three: 'peak' }), 'easy');
  expect(medals.earned.has('peak')).toBe(false);
  expect(ids(medals.record(shot({ three: 'peak', clean: true }), 'easy'))).toEqual(['peak']);
  expect(ids(medals.record(shot({ three: 'rise' }), 'easy'))).toContain('rise');
  medals.startRound();
  expect(ids(medals.record(shot({ three: 'fade' }), 'easy'))).toEqual(['fade']);
  expect(medals.record(shot({ three: 'rise', scored: false }), 'easy')).toEqual([]);
  expect(medals.record(shot({ three: 'apex' }), 'easy')).toEqual([]);
  expect(ids(medals.record(shot({ three: 'rise' }), 'easy'))).toContain('phases');
});

it('za roh desky je medaile, i když koš nepadl', () => {
  const medals = new Medals();
  expect(ids(medals.record(shot({ scored: false, corner: true }), 'easy'))).toEqual(['corner']);
  expect(medals.record(shot({ scored: false, corner: true }), 'hard')).toEqual([]);
});

it('airball má medaili', () => {
  expect(ids(new Medals().record(shot({ scored: false, airball: true }), 'easy'))).toEqual(['airball']);
});

it('jediný koš za dohrané kolo má medaili, ve volné hře ne', () => {
  const medals = new Medals();
  expect(medals.finish('unlimited', 1, 8, 'easy')).toEqual([]);
  expect(medals.finish('10', 2, 10, 'easy')).toEqual([]);
  expect(ids(medals.finish('survival', 1, 4, 'easy'))).toEqual(['single']);
});

it('každé překvapení v hale má svou medaili, jen jednou', () => {
  const medals = new Medals();
  for (const id of ['beer', 'mytinka', 'sablik', 'veleba', 'george', 'board', 'parrot', 'clock', 'prcinek', 'jordan', 'karl', 'curry', 'cepa', 'stanley', 'tejdy', 'fik'] as const) {
    expect(ids(medals.found(id, 'easy'))).toEqual([id]);
    expect(medals.found(id, 'hard')).toEqual([]);
  }
});

it('noční směna chce koš', () => {
  const medals = new Medals();
  expect(medals.record(shot({ scored: false, night: true }), 'easy')).toEqual([]);
  expect(ids(medals.record(shot({ night: true }), 'easy'))).toEqual(['first', 'night']);
});

it('kolo bez koše a dohraný souboj mají medaili', () => {
  const medals = new Medals();
  expect(medals.finish('20', 0, 20, 'easy')).toEqual([]);
  expect(ids(medals.finish('10', 0, 10, 'easy'))).toEqual(['unlucky']);
  expect(ids(medals.finish('duel', 1, 20, 'easy'))).toEqual(['duel']);
});

it('karbaník promění všechny hody v kole nebo v souboji, jinde ne', () => {
  for (const mode of ['10', '20', 'duel']) {
    expect(ids(new Medals().finish(mode, 9, 10, 'easy'))).not.toContain('karbanik');
    expect(ids(new Medals().finish(mode, 10, 10, 'easy'))).toContain('karbanik');
  }
  for (const mode of ['time', 'unlimited']) expect(ids(new Medals().finish(mode, 5, 5, 'easy'))).not.toContain('karbanik');
});

it('medaile za zrušený režim se z uloženého postupu nepočítá', () => {
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ earned: { first: 'hard', called: 'easy' }, total: 7 }) });
  const medals = new Medals();
  vi.unstubAllGlobals();
  expect([...medals.earned]).toEqual([['first', 'hard']]);
  expect(medals.total).toBe(7);
});
