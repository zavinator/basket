import type { Level } from './input';
import { LOOKS, type LookName } from './looks';
import { load, save } from './storage';

export type Tier = 'bronze' | 'silver' | 'gold';
export interface Medal {
  id: string;
  tier: Tier;
  /** Krátký znak nebo kresba SVG do kotouče medaile. */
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
  steps.map(([n, tier]) => ({ id: `${id}${n}`, tier, mark: String(n), name: `${name} ${n}`, text: `Dej ${n} ${n < 5 ? few : many}` }));

/** Cimrmanova busta s buřinkou: kloboučník na ní napařoval klobouky, až přišla o všechny rysy. */
const CIMRMAN = '<svg viewBox="0 0 32 32" fill="currentColor"><path d="M9.6 10.6C9.4 4.8 11.8 2.4 16 2.4s6.6 2.4 6.4 8.2z"/><path d="M5.2 9.6c2.6 1.9 19 1.9 21.6 0 .8 2.6-3.4 3.9-10.8 3.9S4.4 12.2 5.2 9.6z"/>'
  + '<path d="M10.3 12.5v4.2c0 4 2.7 7.1 5.7 7.1s5.7-3.1 5.7-7.1v-4.2z" fill-opacity=".28" stroke="currentColor" stroke-width="1.3"/><path d="M13 22.6v2.2c-4.2.7-7.4 2.2-8 5.7h22c-.6-3.5-3.8-5-8-5.7v-2.2c-1.8 1.6-4.2 1.6-6 0z"/></svg>';

/** Rozsvícený měřič 24 vteřin; samotné číslo 24 má už medaile za jeho trefení. */
const SHOT_CLOCK = '<svg viewBox="0 0 32 24" fill="none" stroke-linecap="round"><rect x="1" y="1" width="30" height="22" rx="3" fill="#2a0a0d" stroke="#14181f" stroke-width="1.5"/>'
  + '<path d="M7 5.5h5M13 6.5v4.5M7 12h5M6 13v4.5M7 18.5h5M19 6.5v4.5M20 12h5M26 6.5v4.5M26 13v4.5" stroke="#ff4a36" stroke-width="2.4"/></svg>';

/** Medaile po skupinách, jak se vypisují v menu. */
export const MEDAL_GROUPS: { name: string; medals: Medal[] }[] = [
  {
    name: 'Šestky',
    medals: [
      { id: 'first', tier: 'bronze', mark: '1', name: 'První koš', text: 'Dej šestku' },
      ...series('streak', 'Série', 'šestky za sebou', 'šestek za sebou', STREAKS),
      ...series('clean', 'Čistá práce', 'čisté šestky za sebou', 'čistých šestek za sebou', STREAKS),
      ...series('bank', 'O desku', 'šestky o desku za sebou', 'šestek o desku za sebou', [[3, 'silver'], [5, 'gold']]),
      { id: 'spin1', tier: 'bronze', mark: '1', name: 'Rotace', text: 'Dej šestku s boční rotací' },
      ...series('spin', 'Rotace', 'šestky s boční rotací za sebou', 'šestek s boční rotací za sebou', [[3, 'silver'], [5, 'gold']]),
      { id: 'perfect', tier: 'gold', mark: '10', name: 'Bez chyby', text: 'Dej v kole 10 šestek z 10' },
    ],
  },
  {
    name: 'Trojky',
    medals: [
      { id: 'three1', tier: 'bronze', mark: '🎯', name: 'První trojka', text: 'Dej trojku' },
      ...series('three', 'Trojky', 'trojky za sebou', 'trojek za sebou', STREAKS),
      ...series('threes', 'Snajpr', 'trojky celkem', 'trojek celkem', [[50, 'silver'], [250, 'gold']]).map((m) => ({ ...m, anyLevel: true })),
      ...series('apex', 'Na vrcholu', 'trojky za sebou z vrcholu výskoku', 'trojek za sebou z vrcholu výskoku', [[3, 'silver'], [5, 'gold']]),
      { id: 'peak', tier: 'silver', mark: '⏱', name: 'Na setinu', text: 'Dej čistou trojku přesně z vrcholu výskoku' },
      { id: 'rise', tier: 'silver', mark: '🚀', name: 'Z odrazu', text: 'Dej trojku hned po odrazu ze země' },
      { id: 'fade', tier: 'silver', mark: '🍂', name: 'Z pádu', text: 'Dej trojku, když už padáš k zemi' },
      { id: 'phases', tier: 'gold', mark: '🦘', name: 'Klokan', text: 'Dej v kole trojku z odrazu, vrcholu i pádu' },
      { id: 'perfect3', tier: 'gold', mark: '30', name: 'Třicet bodů', text: 'Dej v kole 10 trojek z 10' },
    ],
  },
  {
    name: 'Hráči',
    medals: [
      ...(Object.keys(LOOKS) as LookName[]).map((id): Medal => ({ id, tier: 'bronze', mark: LOOKS[id].label[0], name: LOOKS[id].label, text: `Zahraj si za ${LOOKS[id].whom}`, anyLevel: true })),
      { id: 'george', tier: 'bronze', mark: '4', name: 'George', text: 'Vzdej čest legendě', anyLevel: true },
      { id: 'prcinek', tier: 'bronze', mark: '17', name: 'Prcínek', text: 'Hráč číslo 17 – Sláva', anyLevel: true },
      { id: 'jordan', tier: 'bronze', mark: '23', name: 'Michael Jordan', text: 'Pokrč rameny jako on', anyLevel: true },
      { id: 'karl', tier: 'bronze', mark: '7', name: 'George Kárl', text: 'Legendární hráč a trenér', anyLevel: true },
      { id: 'curry', tier: 'bronze', mark: '30', name: 'Stephen Curry', text: 'Ulož soupeře ke spánku sérií trojek', anyLevel: true },
    ],
  },
  {
    name: 'Kola a souboje',
    medals: [
      { id: 'time', tier: 'silver', mark: '60', name: 'Rychlá ruka', text: 'Dej 8 košů v režimu Na čas' },
      { id: 'survival', tier: 'silver', mark: '♥', name: 'Přeživší', text: 'Dej 15 košů v režimu Tři životy' },
      { id: 'single', tier: 'bronze', mark: '🤦', name: 'Trapáro jednoboďáro', text: 'Dej za celé kolo jediný koš', anyLevel: true },
      { id: 'unlucky', tier: 'bronze', mark: '☔', name: 'Smolař', text: 'Dohraj kolo 10 hodů bez koše', anyLevel: true },
      { id: 'karbanik', tier: 'gold', mark: '♠', name: 'Karbaník', text: 'Zahraj čistou hru: kolo bez jediné chyby' },
      { id: 'duel', tier: 'bronze', mark: '⚔', name: 'Souboj', text: 'Dohraj souboj dvou hráčů', anyLevel: true },
    ],
  },
  {
    name: 'Co se v hale semele',
    medals: [
      ...series('total', 'Dříč', 'koše celkem', 'košů celkem', [[50, 'bronze'], [250, 'silver'], [1000, 'gold']]).map((m) => ({ ...m, anyLevel: true })),
      { id: 'hard', tier: 'gold', mark: '5', name: 'Mistr', text: 'Dej 5 košů za sebou na těžkou obtížnost', anyLevel: true },
      { id: 'airball', tier: 'bronze', mark: '💨', name: 'Airball', text: 'Netref ani desku, ani obruč', anyLevel: true },
      { id: 'corner', tier: 'bronze', mark: '👴', name: 'Na roh desky', text: 'Tref roh desky', anyLevel: true },
      { id: 'clock', tier: 'silver', mark: '24', name: 'Čtyřiadvacítka', text: 'Tref měřič 24 vteřin nad košem', anyLevel: true },
      { id: 'kick', tier: 'bronze', mark: '⚡', name: 'Nervy', text: 'Nakopni míč, když se nedaří', anyLevel: true },
      { id: 'kickin', tier: 'silver', mark: '⚽', name: 'Fotbalista', text: 'Dej koš nohou, stačí slabší kop' },
      { id: 'dark', tier: 'bronze', mark: '☾', name: 'Kdo zhasnul?', text: 'Zažij, jak správce Papoušek zhasne', anyLevel: true },
      { id: 'light', tier: 'bronze', mark: '☀', name: 'Budiž světlo', text: 'Zavolej na Papouška, ať rozsvítí', anyLevel: true },
      { id: 'darkin', tier: 'silver', mark: '🦇', name: 'Netopýr', text: 'Dej koš potmě' },
      { id: 'night', tier: 'bronze', mark: '🌙', name: 'Noční směna', text: 'Dej koš mezi 22. a 4. hodinou', anyLevel: true },
      { id: 'parrot', tier: 'bronze', mark: '🦜', name: 'Bába', text: 'Hudry, hudry', anyLevel: true },
      { id: 'beer', tier: 'bronze', mark: '🍺', name: 'Pivo', text: 'Najdi, čím se tu slaví výhra', anyLevel: true },
      { id: 'mytinka', tier: 'bronze', mark: CIMRMAN, name: 'Hospoda Na mýtince', text: 'Objednej si u správce pivo', anyLevel: true },
      { id: 'sablik', tier: 'bronze', mark: '⛸', name: 'Sáblík', text: 'Zkontroluj časomíru', anyLevel: true },
      { id: 'veleba', tier: 'bronze', mark: SHOT_CLOCK, name: 'Ing. Veleba', text: 'Dřív třicet vteřin, teď 24', anyLevel: true },
      { id: 'board', tier: 'bronze', mark: '📌', name: 'Nástěnkář', text: 'Prohlédni si zblízka, co tu visí', anyLevel: true },
    ],
  },
];
export const MEDALS = MEDAL_GROUPS.flatMap((g) => g.medals);

/** Medaile za to, na co hráč v hale narazí, za koho si zahraje a co vykřikne. */
export type Discovery = 'beer' | 'mytinka' | 'sablik' | 'veleba' | 'george' | 'prcinek' | 'jordan' | 'karl' | 'curry' | 'board' | 'parrot' | 'clock' | LookName;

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
  /** Hází se pozdě v noci. */
  night: boolean;
  /** Trojka: vypuštěná hned po odrazu, u vrcholu výskoku, přesně na něm, v pádu, nebo jindy; null u trestného hodu. */
  three: 'rise' | 'apex' | 'peak' | 'fade' | 'other' | null;
}

const KEY = 'basket.medals';

/** Získané medaile a celkový počet košů; ukládají se mezi hrami. */
export class Medals {
  /** Medaile a nejvyšší obtížnost, na které ji hráč získal. */
  readonly earned: Map<string, Level>;
  total = 0;
  /** Z toho trojek. */
  threes = 0;
  private readonly runs = { streak: 0, clean: 0, bank: 0, spin: 0, three: 0, apex: 0 };
  /** Ze kterých fází výskoku v tomto kole padla trojka. */
  private readonly phases = new Set<ShotResult['three']>();

  constructor() {
    const stored = JSON.parse(load(KEY) ?? '{}') as { earned?: string[] | Record<string, Level>; total?: number; threes?: number };
    // starší záznam obtížnost neznal
    const earned: [string, Level][] = Array.isArray(stored.earned) ? stored.earned.map((id) => [id, 'easy']) : Object.entries(stored.earned ?? {});
    // medaile za zrušené režimy se nepočítají
    this.earned = new Map(earned.filter(([id]) => MEDALS.some((m) => m.id === id)));
    this.total = stored.total ?? 0;
    this.threes = stored.threes ?? 0;
  }

  /** Nové kolo: série začínají od nuly. */
  startRound(): void {
    Object.assign(this.runs, { streak: 0, clean: 0, bank: 0, spin: 0, three: 0, apex: 0 });
    this.phases.clear();
  }

  /** Započítá hod a vrátí nově získané medaile. */
  record(shot: ShotResult, level: Level): Award[] {
    const { runs, phases } = this;
    const phase = shot.three === 'peak' ? 'apex' : shot.three;
    runs.streak = shot.scored ? runs.streak + 1 : 0;
    for (const kind of ['clean', 'bank', 'spin'] as const) runs[kind] = shot.scored && !phase && shot[kind] ? runs[kind] + 1 : 0;
    runs.three = shot.scored && shot.three ? runs.three + 1 : 0;
    runs.apex = shot.scored && phase === 'apex' ? runs.apex + 1 : 0;
    if (shot.scored) this.total++;
    if (shot.scored && phase) {
      this.threes++;
      phases.add(phase);
    }
    const reached = [
      ...(shot.scored && !phase ? ['first'] : []),
      ...(shot.scored && shot.dark ? ['darkin'] : []),
      ...(runs.three ? ['three1'] : []),
      ...(shot.scored && shot.clean && shot.three === 'peak' ? ['peak'] : []),
      ...(shot.scored && (phase === 'rise' || phase === 'fade') ? [phase] : []),
      ...(['rise', 'apex', 'fade'] as const).every((p) => phases.has(p)) ? ['phases'] : [],
      ...(shot.scored && shot.night ? ['night'] : []),
      ...(shot.corner ? ['corner'] : []),
      ...(shot.airball ? ['airball'] : []),
      ...(level === 'hard' && runs.streak >= 5 ? ['hard'] : []),
      ...MEDALS.filter(({ id }) => {
        const [, kind, count] = /^(streak|clean|bank|spin|total|threes?|apex)(\d+)$/.exec(id) ?? [];
        // série košů je mezi šestkami, trojky mají svoje
        return kind && !(kind === 'streak' && phase) && (kind === 'total' ? this.total : kind === 'threes' ? this.threes : runs[kind as keyof typeof runs]) >= Number(count);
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

  /** Medaile za objevené překvapení v hale, za hru za některého hráče nebo za hlášku. */
  found(id: Discovery, level: Level): Award[] {
    return this.award([id], level);
  }

  /** Medaile za výsledek celého kola; v souboji jsou `ok` a `shots` koše a hody lepšího z hráčů. */
  finish(mode: string, ok: number, shots: number, level: Level, three = false): Award[] {
    return this.award([
      ...(mode === 'duel' ? ['duel'] : mode !== 'unlimited' && ok === 1 ? ['single'] : []),
      ...(mode === '10' && ok === 0 && shots === 10 ? ['unlucky'] : []),
      ...(mode === '10' && ok === 10 && shots === 10 ? [three ? 'perfect3' : 'perfect'] : []),
      ...(['10', '20', 'duel'].includes(mode) && ok === shots ? ['karbanik'] : []),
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
    save(KEY, JSON.stringify({ earned: Object.fromEntries(this.earned), total: this.total, threes: this.threes }));
    return fresh;
  }
}
