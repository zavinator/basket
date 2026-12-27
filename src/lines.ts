import type { Discovery } from './medals';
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
  /** Medaile za to, že ji hráč řekne nahlas. */
  medal?: Discovery;
  /** Medaile za to, že ji hráč řekne nahlas i s gestem. */
  acted?: Discovery;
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
/** Hlášky, které se hodí k víc příležitostem. */
const HALUZ: Line = { text: 'Haluz!', take: [14.25, 0.75], moves: ['jordan', 'shrug'], quiet: ['shrug'] };
const NOT_TRUE: Line = { text: 'To snad není pravda!', take: [15.1, 1.4], moves: ['head', 'no'] };
/** Ozve se i po klepnutí na číslo na zádech. */
export const SLAVA: Line = { text: 'Slává!', take: [60.85, 1.2], moves: ['arms'] };
const VOE: Line = { text: 'Týý voéé!', take: [57.45, 1.35], moves: ['head', 'slap'] };
const BECKO: Line = { text: 'Jdeme do béčka!', take: [16.6, 1.4] };
const BESEDA: Line = { text: 'Už se těším do besedy!', take: [18.1, 1.65] };
const PANAKY: Line = { text: 'Kdo prohraje, platí panáky!', take: [19.85, 1.95] };
const PIVO: Line = { text: 'Hrajeme o pivo!', take: [21.9, 1.25] };
const MEANT: Line = { text: 'Tak jsem to chtěl!', take: [23.25, 1.25], moves: ['jordan'] };
const TAKOVEJ: Line = { text: 'Takovej haluz!', take: [24.6, 1.1], moves: ['shrug', 'jordan'] };
const BOMB: Line = { text: 'Jó, to je bomba!', take: [25.8, 1.45], moves: ['punch'] };
const DRNCAK: Line = { text: 'Drncák!', take: [27.35, 0.8], moves: ['shrug', 'fist'] };
const ANY: Line[] = [
  HALUZ,
  { text: 'Ježišmarja!', take: [28.25, 1.1], moves: ['head', 'slap'] },
];
const SHORT: Line[] = [
  { text: 'Das ist wenig!', take: [29.45, 1.25], moves: ['wave', 'shrug'] },
  { text: 'To je málo!', take: [30.8, 0.95], moves: ['wave', 'no'] },
  { text: 'Málo!', take: [31.85, 0.95], moves: ['wave', 'no'] },
];
const LONG: Line[] = [
  { text: 'Moc!', take: [32.9, 0.75], moves: ['wave', 'no'] },
  { text: 'To je moc!', take: [33.75, 1], moves: ['wave', 'no'] },
];
/** Míč se odrazil od obruče ven. */
const CLOSE: Line[] = [
  { text: 'Né!', take: [34.85, 0.8], moves: ['no', 'head'] },
  NOT_TRUE,
];
/** Minutý hod po aspoň třech koších v řadě; říká se i míči, který z obruče vypadl. */
const STREAK_LOST: Line[] = [
  { text: 'Ale próč, co blbneš?!', take: [35.75, 1.7], moves: ['scold'], quiet: ['no'] },
  { text: 'To je škoda!', take: [37.55, 0.7], moves: ['slap', 'no'] },
  VOE,
];
/** Hodí se k odrazu od obruče i ke konci série. */
const DAMN: Line = { text: 'Doprčic!', take: [38.35, 0.85], moves: ['slap'] };
/** Když hráč zavadí o láhev na polici. */
export const BEER_TALK: Line[] = [
  BECKO,
  BESEDA,
  PANAKY,
  PIVO,
];
/** Míč do koše dotancoval po obruči. */
export const MESSY: Line[] = [
  MEANT,
  { text: 'Pěkně čistej!', take: [39.3, 1.2], moves: ['fist'] },
  { text: 'Taková veverka!', take: [40.6, 1.1], moves: ['shrug', 'jordan'] },
  TAKOVEJ,
  DRNCAK,
];
/** Koš o desku. */
export const BANK: Line[] = [
  { text: 'Jak do míchačky!', take: [41.8, 1.3], moves: ['fist', 'jordan'] },
  DRNCAK,
  HALUZ,
  TAKOVEJ,
  MEANT,
];
/** Koš nohou. */
export const KICKED_IN: Line[] = [MEANT, TAKOVEJ, BOMB];
/** Než začne souboj dvou hráčů. */
export const BEFORE_DUEL: Line[] = [PANAKY, PIVO];
/** Po souboji. */
export const AFTER_DUEL: Line[] = [BECKO, BESEDA];
/** Pozdrav správci, když si sedne na ochoz. */
export const GREETINGS: Line[] = [
  { text: 'Dobrý den, pane správče!', take: [43.2, 1.75], moves: ['hello'] },
  { text: 'Pane správče, dal bych si uzenku!', take: [45.05, 2.1] },
  { text: 'Pane správče, jedno pivečko!', take: [47.25, 1.95] },
];
/** Hráč už to chce zkusit nohou. */
const FED_UP: Line[] = [
  { text: 'Já se na to…', take: [49.3, 0.85], moves: ['wave'] },
  { text: 'To snad není možný!', take: [50.25, 1.35], moves: ['head', 'no'] },
];
const UNLUCKY: Line[] = [
  { text: 'Ten koš je nějakej malej!', take: [51.7, 1.75], moves: ['shrug', 'scold'], quiet: ['shrug'] },
  { text: 'To je tím míčem!', take: [53.55, 1.25], moves: ['scold'], quiet: ['no'] },
  { text: 'Teď v tom brouzdám, teď v tom brouzdám!', take: [54.9, 2.45], moves: ['head', 'no'] },
  VOE,
];
const RELIEF: Line[] = [
  { text: 'Jó!', take: [58.9, 0.7], moves: ['punch'] },
  { text: 'No konečně!', take: [59.7, 1.05], moves: ['arms', 'punch'] },
  SLAVA,
];
/** Oslava tří, pěti a deseti košů v řadě. */
const HOT: Line[] = [
  BOMB,
  { text: 'Padá to tam samo!', take: [62.15, 1.25], moves: ['fist', 'jordan', 'give'] },
  { text: 'Dneska mi to lepí!', take: [63.5, 1.4], moves: ['follow'] },
  { text: 'Krása střídá nádheru!', take: [65, 1.65], moves: ['fist', 'follow'] },
  { text: 'Dej, dej!', take: [66.75, 0.7], moves: ['give'], acted: 'karl' },
];
const HOTTER: Line[] = [
  { text: 'To může hrát koza s prasetem!', take: [67.55, 2.05], moves: ['arms'] },
  { text: 'To bych dal i po pěti pivech!', take: [69.7, 1.95], moves: ['arms', 'jordan', 'give'] },
  { text: 'To jsme si je dali!', take: [71.75, 1.1], moves: ['arms', 'punch'] },
  { text: 'Čistá hra!', take: [72.95, 0.85], moves: ['arms', 'fist', 'follow'] },
];
const HOTTEST: Line[] = [
  { text: 'Říkejte mi Michael Jordan!', take: [73.9, 1.85], moves: ['follow'] },
  { text: 'Hotovej Michael Jordan!', take: [75.85, 1.65], moves: ['jordan'], acted: 'jordan' },
];
/** Stephen Curry po trojce uspává soupeře; přidává se k oslavě tří, pěti, deseti a pak každých dalších pěti trojek v řadě. */
const NIGHT: Line = { text: 'Dobrou noc!', take: [77.6, 1.1], moves: ['sleep'], acted: 'curry' };
/** Sedmý koš v kole a sedmý v řadě. */
const SIX_SEVEN: Line = { text: 'Six seven!', take: [78.8, 1.15], moves: ['sixseven'] };
/** Všechny nahrávky, aby se každá vystřihla jen jednou. */
export const LINES = [...new Set([...CALLS, AIRBALL, BRICK, CORNER, ...ANY, ...SHORT, ...LONG, ...CLOSE, ...STREAK_LOST, DAMN, ...BEER_TALK, ...MESSY, ...BANK, ...GREETINGS, ...FED_UP, ...UNLUCKY, ...RELIEF, ...HOT, ...HOTTER, ...HOTTEST, NIGHT, SIX_SEVEN])];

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
  ...[...HOT, NIGHT, ...RELIEF, ...STREAK_LOST, DAMN, ...CLOSE].map((line) => [line, STRONG] as const),
]);
/** Každá četnost má vlastní rovnoměrné losování, aby hráč chvíli nemluvil pořád a chvíli vůbec. */
const rolls = new Map([ALWAYS, STRONG, COMMON, WIDE, BOUNCE].map((chance) => [chance, evenly()]));
/** `bounced`: míč se jen odrazil od obruče ven; `scored`: padl koš, takže hláška zní stejně často jako ostatní po koši, i když se jinak hodí k minutí. */
export function reaction(line: Line, bounced: boolean, scored = false): 'aloud' | 'gesture' | null {
  const usual = chances.get(line) ?? COMMON;
  const chance = bounced ? BOUNCE : scored && usual === WIDE ? COMMON : usual;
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
const [fedUp, unlucky, streakLost, relief, hot, hotter, hottest, hotThrees, hotterThrees, hottestThrees, sixSeven] = [FED_UP, UNLUCKY, [...STREAK_LOST, DAMN, NOT_TRUE], RELIEF, HOT, HOTTER, HOTTEST, [...HOT, NIGHT], [...HOTTER, NIGHT], [...HOTTEST, NIGHT], [SIX_SEVEN]].map((lines) => () => pick(lines));

/** „Six seven!“ se zopakuje nejdřív sedmým hodem po tom, u kterého zaznělo. */
const REST = 7;

/** Série košů a minutých hodů jednoho hráče a co k nim má na jazyku. */
export class Mood {
  /** `threes`: střílejí se trojky. */
  constructor(private readonly threes = false) {}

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
    const { points, made, threes } = this;
    if (!this.rest && (points === 6 || made === 6)) return sixSeven;
    if (this.missed >= 3) return relief;
    return made === 2 ? (threes ? hotThrees : hot) : made === 4 ? (threes ? hotterThrees : hotter) : made > 8 && made % 5 === 4 ? (threes ? hottestThrees : hottest) : null;
  }

  /** Dá-li hráč i příští hod, může si ho užít s rukou nahoře. */
  get proud(): boolean {
    return [hot, hotThrees, hotter, hotterThrees, hottest, hottestThrees].includes(this.cheer!);
  }

  /** Právě hozený koš hráč oslaví, i kdyby tím přerušil jinou svou hlášku. */
  get urgent(): boolean {
    return this.due === sixSeven;
  }

  /** Desátý a pak každý pátý koš v řadě hráč oslaví vždycky nahlas. */
  get triumph(): boolean {
    return this.made > 9 && this.made % 5 === 0;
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
