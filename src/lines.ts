import type { Move } from './moves';
import type { Simulation } from './physics/simulation';
import { evenly, pick } from './variety';

/** Co hráč říká: text do bubliny a úsek nahrávky `sound_shout.mp3` [začátek, délka v sekundách]. */
export interface Line {
  text: string;
  take: [number, number];
  /** Gesta, která se k hlášce hodí; pokaždé se vybere jedno. */
  moves?: Move[];
  /** Gesta pro chvíli, kdy hráč hlášku neřekne nahlas; uvádí se, když některé z `moves` beze slov nedává smysl. */
  quiet?: Move[];
}

/** Hod byl krátký, nebo dlouhý. */
export type Reach = 'short' | 'long' | null;

/** Volání na správce, aby rozsvítil. */
export const CALLS: Line[] = [
  { text: 'Papoušku, rozsviť!', take: [0, 1.45] },
  { text: 'Kdo zase zhasnul?!', take: [1.55, 1.2] },
  { text: 'Papoušku, vždyť nevidím na koš!', take: [2.85, 1.95] },
  { text: 'Haló, správče, ještě hrajeme!', take: [4.9, 1.7] },
  { text: 'Hej! To mám házet poslepu?!', take: [6.7, 1.95] },
  { text: 'No tak, správče, světla!', take: [8.75, 1.75] },
];
const AIRBALL: Line = { text: 'Airball!', take: [10.6, 0.9], moves: ['head', 'no'] };
const BRICK: Line = { text: 'Cihla!', take: [11.6, 0.7], moves: ['shrug', 'no'] };
const CORNER: Line = { text: 'Do prdele, na roh desky!', take: [12.4, 1.75], moves: ['head'] };
const ANY: Line[] = [
  { text: 'Haluz!', take: [14.25, 0.75], moves: ['jordan', 'shrug'], quiet: ['shrug'] },
  { text: 'Ježišmarja!', take: [15.1, 1.1], moves: ['head', 'slap'] },
];
const SHORT: Line[] = [
  { text: 'Das ist wenig!', take: [16.3, 1.25], moves: ['wave', 'shrug'] },
  { text: 'To je málo!', take: [17.65, 0.95], moves: ['wave', 'no'] },
  { text: 'Málo!', take: [18.7, 0.95], moves: ['wave', 'no'] },
];
const LONG: Line[] = [
  { text: 'Moc!', take: [19.75, 0.75], moves: ['wave', 'no'] },
  { text: 'To je moc!', take: [20.6, 1], moves: ['wave', 'no'] },
];
/** Míč se odrazil od obruče ven. */
const CLOSE: Line[] = [
  { text: 'Né!', take: [21.7, 0.8], moves: ['no', 'head'] },
  { text: 'To snad není pravda!', take: [22.6, 1.4], moves: ['head', 'no'] },
];
/** Minutý hod po aspoň třech koších v řadě; říká se i míči, který z obruče vypadl. */
const STREAK_LOST: Line[] = [
  { text: 'Ale próč, co blbneš?!', take: [24.1, 1.7], moves: ['scold'], quiet: ['no'] },
  { text: 'To je škoda!', take: [25.9, 0.7], moves: ['slap', 'no'] },
];
/** Hodí se k odrazu od obruče i ke konci série. */
const DAMN: Line = { text: 'Doprčic!', take: [26.7, 0.85], moves: ['slap'] };
/** Když hráč zavadí o láhev na polici. */
export const BEER_TALK: Line[] = [
  { text: 'Jdeme do béčka!', take: [27.65, 1.4] },
  { text: 'Už se těším do besedy!', take: [29.15, 1.65] },
  { text: 'Kdo prohraje, platí panáky!', take: [30.9, 1.95] },
];
/** Míč do koše dotancoval po obruči. */
export const MESSY: Line[] = [
  { text: 'Tak jsem to chtěl!', take: [32.95, 1.25], moves: ['jordan'] },
  { text: 'Pěkně čistej!', take: [34.3, 1.2], moves: ['fist'] },
  { text: 'Taková veverka!', take: [35.6, 1.1], moves: ['shrug', 'jordan'] },
];
/** Pozdrav správci, když si sedne na ochoz. */
export const GREETINGS: Line[] = [
  { text: 'Dobrý den, pane správče!', take: [36.8, 1.75], moves: ['hello'] },
  { text: 'Pane správče, dal bych si uzenku!', take: [38.65, 2.1] },
  { text: 'Pane správče, jedno pivečko!', take: [40.85, 1.95] },
];
/** Hráč už to chce zkusit nohou. */
const FED_UP: Line[] = [
  { text: 'Já se na to…', take: [42.9, 0.85], moves: ['wave'] },
  { text: 'To snad není možný!', take: [43.85, 1.35], moves: ['head', 'no'] },
];
const UNLUCKY: Line[] = [
  { text: 'Ten koš je nějakej malej!', take: [45.3, 1.75], moves: ['shrug', 'scold'], quiet: ['shrug'] },
  { text: 'To je tím míčem!', take: [47.15, 1.25], moves: ['scold'], quiet: ['no'] },
  { text: 'Teď v tom brouzdám, teď v tom brouzdám!', take: [48.5, 2.45], moves: ['head', 'no'] },
];
const RELIEF: Line[] = [
  { text: 'Jó!', take: [51.05, 0.7], moves: ['punch'] },
  { text: 'No konečně!', take: [51.85, 1.05], moves: ['arms'] },
];
/** Oslava tří, pěti a deseti košů v řadě. */
const HOT: Line[] = [
  { text: 'Jó, to je bomba!', take: [53, 1.45], moves: ['punch'] },
  { text: 'Padá to tam samo!', take: [54.55, 1.25], moves: ['fist', 'jordan'] },
  { text: 'Dneska mi to lepí!', take: [55.9, 1.4], moves: ['follow'] },
  { text: 'Krása střídá nádheru!', take: [57.4, 1.65], moves: ['fist', 'follow'] },
];
const HOTTER: Line[] = [
  { text: 'To může hrát koza s prasetem!', take: [59.15, 2.05], moves: ['arms'] },
  { text: 'To bych dal i po pěti pivech!', take: [61.3, 1.95], moves: ['arms', 'jordan'] },
  { text: 'To jsme si je dali!', take: [63.35, 1.1], moves: ['arms'] },
];
const HOTTEST: Line[] = [
  { text: 'Říkejte mi Michael Jordan!', take: [64.55, 1.85], moves: ['follow'] },
  { text: 'Hotovej Michael Jordan!', take: [66.5, 1.65], moves: ['jordan'] },
];
/** Sedmý koš v kole a sedmý v řadě. */
const SIX_SEVEN: Line = { text: 'Six seven!', take: [68.25, 1.15], moves: ['sixseven'] };
/** Všechny nahrávky, aby se každá vystřihla jen jednou. */
export const LINES = [...CALLS, AIRBALL, BRICK, CORNER, ...ANY, ...SHORT, ...LONG, ...CLOSE, ...STREAK_LOST, DAMN, ...BEER_TALK, ...MESSY, ...GREETINGS, ...FED_UP, ...UNLUCKY, ...RELIEF, ...HOT, ...HOTTER, ...HOTTEST, SIX_SEVEN];

/** Jak často hráč hlášku řekne i s gestem a jak často udělá jen gesto; jinak hod nechá být. */
const ALWAYS = [1, 0];
const STRONG = [0.5, 0.35];
const COMMON = [0.5, 0.2];
/** Míč minul i obruč. */
const WIDE = [0.7, 0.25];
const BOUNCE = [0.25, 0.15];
const chances = new Map([
  ...[CORNER, ...HOTTER, ...HOTTEST, SIX_SEVEN].map((line) => [line, ALWAYS] as const),
  ...[AIRBALL, BRICK, ...ANY, ...SHORT, ...LONG].map((line) => [line, WIDE] as const),
  ...[...HOT, ...RELIEF, ...STREAK_LOST, DAMN, ...CLOSE].map((line) => [line, STRONG] as const),
]);
/** Každá četnost má vlastní rovnoměrné losování, aby hráč chvíli nemluvil pořád a chvíli vůbec. */
const rolls = new Map([ALWAYS, STRONG, COMMON, WIDE, BOUNCE].map((chance) => [chance, evenly()]));
/** `bounced`: míč se jen odrazil od obruče ven. */
export function reaction(line: Line, bounced: boolean): 'aloud' | 'gesture' | null {
  const chance = bounced ? BOUNCE : (chances.get(line) ?? COMMON);
  const [aloud, gesture] = chance;
  const roll = rolls.get(chance)!();
  return roll < aloud ? 'aloud' : roll < aloud + gesture ? 'gesture' : null;
}

/** Míč se odrazil od obruče ven, od přední obroučky byl krátký. `spatOut`: předtím na obruči zatancoval. */
export function offRim({ scored, touchedRim, touchedFront }: Pick<Simulation, 'scored' | 'touchedRim' | 'touchedFront'>, length: Reach, spatOut: boolean): Line | null {
  if (scored || !touchedRim) return null;
  const close = [...CLOSE, DAMN];
  return pick(spatOut ? [...close, ...STREAK_LOST] : touchedFront ? SHORT : length === 'long' ? [...close, ...LONG] : close);
}

/** Hlášky se střídají; není-li dáno, kterou začít, je první náhodná. */
export function inTurn<T>(lines: T[], next = Math.floor(Math.random() * lines.length)): () => T {
  return () => lines[next++ % lines.length];
}
const [fedUp, unlucky, streakLost, relief, hot, hotter, hottest, sixSeven] = [FED_UP, UNLUCKY, [...STREAK_LOST, DAMN], RELIEF, HOT, HOTTER, HOTTEST, [SIX_SEVEN]].map((lines) => () => pick(lines));

/** „Six seven!“ se zopakuje nejdřív sedmým hodem po tom, u kterého zaznělo. */
const REST = 7;

/** Série košů a minutých hodů jednoho hráče a co k nim má na jazyku. */
export class Mood {
  /** Koše za celé kolo. */
  private points = 0;
  /** Kolik hodů ještě musí být bez „Six seven!“. */
  private rest = 0;
  /** Koše a minuté hody v řadě. */
  private made = 0;
  private missed = 0;
  private offered = false;
  /** Stížnost, na kterou se ještě nedostalo, počká na další minutý hod. */
  private due: (() => Line) | null = null;

  /** Co hráč řekne, dá-li příští hod. */
  private get cheer(): (() => Line) | null {
    const { points, made } = this;
    if (!this.rest && (points === 6 || made === 6)) return sixSeven;
    if (this.missed >= 3) return relief;
    return made === 2 ? hot : made === 4 ? hotter : made > 8 && made % 5 === 4 ? hottest : null;
  }

  /** Dá-li hráč i příští hod, může si ho užít s rukou nahoře. */
  get proud(): boolean {
    return [hot, hottest].includes(this.cheer!);
  }

  /** Právě hozený koš hráč oslaví, i kdyby tím přerušil jinou svou hlášku. */
  get urgent(): boolean {
    return this.due === sixSeven;
  }

  /** `offered`: po tomhle hodu si může míč nakopnout. */
  record(scored: boolean, offered: boolean): void {
    if (scored) {
      this.due = this.cheer;
      this.points++;
      this.made++;
      this.missed = 0;
    } else {
      if (this.made > 0 || this.due === streakLost || (this.due === fedUp && !offered)) this.due = null;
      if (this.made >= 3) this.due = streakLost;
      this.made = 0;
      this.missed++;
      if (this.missed >= 5 && this.missed % 3 === 2) this.due = unlucky;
      else if (offered && !this.offered) this.due = fedUp;
    }
    this.offered = offered;
    this.rest = this.urgent ? REST - 1 : Math.max(0, this.rest - 1);
  }

  /** Co hráč řekne, když nemá naléhavější hlášku. */
  speak(): Line | null {
    const line = this.due?.() ?? null;
    this.due = null;
    return line;
  }
}

/** Čím hráč okomentuje hod, který minul i obruč nebo trefil roh desky. */
export function remark({ scored, touchedRim, touchedBoard, touchedCorner }: Pick<Simulation, 'scored' | 'touchedRim' | 'touchedBoard' | 'touchedCorner'>, length: Reach): Line | null {
  if (scored) return null;
  // roh desky je vzácný a je za něj medaile, ozve se proto vždy
  if (touchedCorner) return CORNER;
  if (touchedRim) return null;
  return pick([...ANY, touchedBoard ? BRICK : AIRBALL, ...(length === 'short' ? SHORT : length === 'long' ? LONG : [])]);
}
