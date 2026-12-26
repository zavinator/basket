import type { Level } from './input';
import { load, save } from './storage';

export type Tier = 'bronze' | 'silver' | 'gold';
export interface Medal {
  id: string;
  tier: Tier;
  /** Krátký znak do kotouče medaile. */
  mark: string;
  name: string;
  text: string;
  /** Nezávisí na obtížnosti. */
  anyLevel?: boolean;
}
/** Právě získaná medaile. */
export interface Award extends Medal {
  level: Level;
  /** Medaili už hráč měl, teď ji získal na vyšší obtížnost. */
  upgrade: boolean;
}

const RANK: Record<Level, number> = { easy: 0, medium: 1, hard: 2 };

const STREAKS: [number, Tier][] = [[3, 'bronze'], [5, 'silver'], [10, 'gold']];
/** `few` je tvar pro 2 až 4, `many` pro 5 a víc. */
const series = (id: string, name: string, few: string, many: string, steps: [number, Tier][]): Medal[] =>
  steps.map(([n, tier]) => ({ id: `${id}${n}`, tier, mark: String(n), name: `${name} ${n}`, text: `${n} ${n < 5 ? few : many}` }));

export const MEDALS: Medal[] = [
  { id: 'first', tier: 'bronze', mark: '1', name: 'První koš', text: 'Proměň první hod' },
  ...series('streak', 'Série', 'koše za sebou', 'košů za sebou', STREAKS),
  ...series('clean', 'Čistá práce', 'čisté koše za sebou', 'čistých košů za sebou', STREAKS),
  ...series('bank', 'O desku', 'koše o desku za sebou', 'košů o desku za sebou', [[2, 'bronze'], [3, 'silver'], [5, 'gold']]),
  { id: 'spin1', tier: 'bronze', mark: '1', name: 'Rotace', text: 'Koš s boční rotací míče' },
  ...series('spin', 'Rotace', 'koše s boční rotací za sebou', 'košů s boční rotací za sebou', [[3, 'silver'], [5, 'gold']]),
  ...series('total', 'Dříč', 'koše celkem', 'košů celkem', [[50, 'bronze'], [250, 'silver'], [1000, 'gold']]).map((m) => ({ ...m, anyLevel: true })),
  { id: 'kick', tier: 'bronze', mark: '⚡', name: 'Nervy', text: 'Nakopni míč, když se nedaří', anyLevel: true },
  { id: 'kickin', tier: 'silver', mark: '⚽', name: 'Fotbalista', text: 'Dej koš nohou, stačí slabší kop' },
  { id: 'dark', tier: 'bronze', mark: '☾', name: 'Kdo zhasnul?', text: 'Zažij, jak správce Papoušek zhasne', anyLevel: true },
  { id: 'light', tier: 'bronze', mark: '☀', name: 'Budiž světlo', text: 'Zavolej na Papouška, ať rozsvítí', anyLevel: true },
  { id: 'darkin', tier: 'silver', mark: '🦇', name: 'Netopýr', text: 'Dej koš potmě' },
  { id: 'airball', tier: 'bronze', mark: '💨', name: 'Airball', text: 'Netref ani desku, ani obruč', anyLevel: true },
  { id: 'corner', tier: 'bronze', mark: '◥', name: 'Na roh desky', text: 'Tref míčem roh desky', anyLevel: true },
  { id: 'beer', tier: 'bronze', mark: '🍺', name: 'Pivo', text: 'Najdi, čím se tu slaví výhra', anyLevel: true },
  { id: 'george', tier: 'bronze', mark: '4', name: 'George', text: 'Vzdej čest legendě', anyLevel: true },
  { id: 'board', tier: 'bronze', mark: '📌', name: 'Nástěnkář', text: 'Prohlédni si zblízka, co tu visí', anyLevel: true },
  { id: 'parrot', tier: 'bronze', mark: '🦜', name: 'Bába', text: 'Hudry, hudry', anyLevel: true },
  { id: 'single', tier: 'bronze', mark: '🤦', name: 'Trapáro jednoboďáro', text: 'Dej za celé kolo jediný koš', anyLevel: true },
  { id: 'perfect', tier: 'gold', mark: '10', name: 'Bez chyby', text: '10 z 10 v kole deseti hodů' },
  { id: 'hard', tier: 'gold', mark: '5', name: 'Mistr', text: '5 košů za sebou na těžkou obtížnost', anyLevel: true },
  { id: 'time', tier: 'silver', mark: '60', name: 'Rychlá ruka', text: '8 košů v režimu Na čas' },
  { id: 'survival', tier: 'silver', mark: '♥', name: 'Přeživší', text: '15 košů v režimu Tři životy' },
];

export interface ShotResult {
  scored: boolean;
  /** Rovnou dovnitř, obruč nanejvýš líznul. */
  clean: boolean;
  bank: boolean;
  /** Míč trefil roh desky a koš nepadl. */
  corner: boolean;
  /** Míč minul celý koš i s deskou. */
  airball: boolean;
  /** Hod s výraznou boční rotací. */
  spin: boolean;
  /** V hale bylo zhasnuto. */
  dark: boolean;
}

const KEY = 'basket.medals';

/** Získané medaile a celkový počet košů; ukládají se mezi hrami. */
export class Medals {
  /** Medaile a nejvyšší obtížnost, na které ji hráč získal. */
  readonly earned: Map<string, Level>;
  total = 0;
  private readonly runs = { streak: 0, clean: 0, bank: 0, spin: 0 };

  constructor() {
    const stored = JSON.parse(load(KEY) ?? '{}') as { earned?: string[] | Record<string, Level>; total?: number };
    // starší záznam obtížnost neznal
    const earned: [string, Level][] = Array.isArray(stored.earned) ? stored.earned.map((id) => [id, 'easy']) : Object.entries(stored.earned ?? {});
    // medaile za zrušené režimy se nepočítají
    this.earned = new Map(earned.filter(([id]) => MEDALS.some((m) => m.id === id)));
    this.total = stored.total ?? 0;
  }

  /** Nové kolo: série začínají od nuly. */
  startRound(): void {
    Object.assign(this.runs, { streak: 0, clean: 0, bank: 0, spin: 0 });
  }

  /** Započítá hod a vrátí nově získané medaile. */
  record(shot: ShotResult, level: Level): Award[] {
    const { runs } = this;
    runs.streak = shot.scored ? runs.streak + 1 : 0;
    for (const kind of ['clean', 'bank', 'spin'] as const) runs[kind] = shot.scored && shot[kind] ? runs[kind] + 1 : 0;
    if (shot.scored) this.total++;
    const reached = [
      ...(shot.scored ? ['first'] : []),
      ...(shot.scored && shot.dark ? ['darkin'] : []),
      ...(shot.corner ? ['corner'] : []),
      ...(shot.airball ? ['airball'] : []),
      ...(level === 'hard' && runs.streak >= 5 ? ['hard'] : []),
      ...MEDALS.filter(({ id }) => {
        const [, kind, count] = /^(streak|clean|bank|spin|total)(\d+)$/.exec(id) ?? [];
        return kind && (kind === 'total' ? this.total : runs[kind as keyof typeof runs]) >= Number(count);
      }).map((m) => m.id),
    ];
    return this.award(reached, level);
  }

  /** Medaile za nakopnutí míče a za koš, který z něj padl. */
  kick(scored: boolean, level: Level): Award[] {
    return this.award([scored ? 'kickin' : 'kick'], level);
  }

  /** Medaile za to, že Papoušek zhasl nebo na zavolání rozsvítil. */
  lights(on: boolean, level: Level): Award[] {
    return this.award([on ? 'light' : 'dark'], level);
  }

  /** Medaile za objevené překvapení v hale. */
  found(id: 'beer' | 'george' | 'board' | 'parrot', level: Level): Award[] {
    return this.award([id], level);
  }

  /** Medaile za výsledek celého kola. */
  finish(mode: string, ok: number, shots: number, level: Level): Award[] {
    return this.award([
      ...(mode !== 'unlimited' && ok === 1 ? ['single'] : []),
      ...(mode === '10' && ok === 10 && shots === 10 ? ['perfect'] : []),
      ...(mode === 'time' && ok >= 8 ? ['time'] : []),
      ...(mode === 'survival' && ok >= 15 ? ['survival'] : []),
    ], level);
  }

  private award(ids: string[], level: Level): Award[] {
    const fresh = MEDALS.filter((m) => {
      const before = this.earned.get(m.id);
      return ids.includes(m.id) && (!before || (!m.anyLevel && RANK[level] > RANK[before]));
    }).map((m) => ({ ...m, level, upgrade: this.earned.has(m.id) }));
    for (const m of fresh) this.earned.set(m.id, level);
    save(KEY, JSON.stringify({ earned: Object.fromEntries(this.earned), total: this.total }));
    return fresh;
  }
}
