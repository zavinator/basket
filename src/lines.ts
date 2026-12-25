import type { Move } from './moves';
import type { Simulation } from './physics/simulation';

/** Co hráč říká: text do bubliny a úsek nahrávky `sound_shout.mp3` [začátek, délka v sekundách]. */
export interface Line {
  text: string;
  take: [number, number];
  /** Gesto, které hlášku po hodu doprovodí. */
  move?: Move;
}

/** Volání na správce, aby rozsvítil. */
export const CALLS: Line[] = [
  { text: 'Papoušku, rozsviť!', take: [0, 1.45] },
  { text: 'Kdo zase zhasnul?!', take: [1.55, 1.2] },
  { text: 'Papoušku, vždyť nevidím na koš!', take: [2.85, 1.95] },
  { text: 'Haló, správče, ještě hrajeme!', take: [4.9, 1.7] },
  { text: 'Hej! To mám házet poslepu?!', take: [6.7, 1.95] },
  { text: 'No tak, správče, světla!', take: [8.75, 1.75] },
];
const AIRBALL: Line = { text: 'Airball!', take: [10.6, 0.9], move: 'head' };
const BRICK: Line = { text: 'Cihla!', take: [11.6, 0.7], move: 'shrug' };
const CORNER: Line = { text: 'Do prdele, na roh desky!', take: [12.4, 1.75], move: 'head' };
const ANY: Line[] = [
  { text: 'Haluz!', take: [14.25, 0.75], move: 'shrug' },
  { text: 'Ježišmarja!', take: [15.1, 1.1], move: 'head' },
];
const SHORT: Line[] = [
  { text: 'Das ist wenig!', take: [16.3, 1.25], move: 'wave' },
  { text: 'To je málo!', take: [17.65, 0.95], move: 'wave' },
];
/** Když hráč zavadí o láhev na polici. */
export const BEER_TALK: Line[] = [
  { text: 'Jdeme do béčka!', take: [18.7, 1.4] },
  { text: 'Už se těším do besedy!', take: [20.2, 1.65] },
  { text: 'Kdo prohraje, platí panáky!', take: [21.95, 1.95] },
];
/** Míč do koše dotancoval po obruči. */
export const MESSY: Line[] = [
  { text: 'Tak jsem to chtěl!', take: [24, 1.25], move: 'shrug' },
  { text: 'Pěkně čistej!', take: [25.35, 1.2], move: 'fist' },
  { text: 'Taková veverka!', take: [26.65, 1.1], move: 'shrug' },
];
/** Pozdrav správci, když si sedne na ochoz. */
export const GREETINGS: Line[] = [
  { text: 'Dobrý den, pane správče!', take: [27.85, 1.75] },
  { text: 'Pane správče, dal bych si uzenku!', take: [29.7, 2.1] },
  { text: 'Pane správče, jedno pivečko!', take: [31.9, 1.95] },
];
/** Hráč už to chce zkusit nohou. */
const FED_UP: Line[] = [
  { text: 'Já se na to…', take: [33.95, 0.85], move: 'wave' },
  { text: 'To snad není možný!', take: [34.9, 1.35], move: 'head' },
];
const UNLUCKY: Line[] = [
  { text: 'Ten koš je nějakej malej!', take: [36.35, 1.75], move: 'shrug' },
  { text: 'To je tím míčem!', take: [38.2, 1.25], move: 'wave' },
  { text: 'Teď v tom brouzdám, teď v tom brouzdám!', take: [39.55, 2.45], move: 'head' },
];
const RELIEF: Line[] = [
  { text: 'Jó!', take: [42.1, 0.7], move: 'punch' },
  { text: 'No konečně!', take: [42.9, 1.05], move: 'arms' },
];
/** Oslava tří, pěti a deseti košů v řadě. */
const HOT: Line[] = [
  { text: 'Jó, to je bomba!', take: [44.05, 1.45], move: 'punch' },
  { text: 'Padá to tam samo!', take: [45.6, 1.25], move: 'fist' },
  { text: 'Dneska mi to lepí!', take: [46.95, 1.4], move: 'punch' },
];
const HOTTER: Line[] = [
  { text: 'To může hrát koza s prasetem!', take: [48.45, 2.05], move: 'arms' },
  { text: 'To bych dal i po pěti pivech!', take: [50.6, 1.95], move: 'arms' },
];
const HOTTEST: Line[] = [
  { text: 'Říkejte mi Michael Jordan!', take: [52.65, 1.85], move: 'arms' },
  { text: 'Hotovej Michael Jordan!', take: [54.6, 1.65], move: 'arms' },
];
/** Všechny nahrávky, aby se každá vystřihla jen jednou. */
export const LINES = [...CALLS, AIRBALL, BRICK, CORNER, ...ANY, ...SHORT, ...BEER_TALK, ...MESSY, ...GREETINGS, ...FED_UP, ...UNLUCKY, ...RELIEF, ...HOT, ...HOTTER, ...HOTTEST];

/** Jak často hráč okomentuje krátký hod, který skončil na přední obroučce. */
const FRONT_CHANCE = 0.35;
/** Krátký hod do přední obroučky; ozve se jen občas a jen když není co důležitějšího říct. */
export function frontRim({ scored, touchedFront }: Pick<Simulation, 'scored' | 'touchedFront'>): Line | null {
  return !scored && touchedFront && Math.random() < FRONT_CHANCE ? nextShort() : null;
}

/** Hlášky se střídají; není-li dáno, kterou začít, je první náhodná. */
export function inTurn(lines: Line[], next = Math.floor(Math.random() * lines.length)): () => Line {
  return () => lines[next++ % lines.length];
}
const nextShort = inTurn(SHORT);
const [fedUp, unlucky, relief, hot, hotter, hottest] = [FED_UP, UNLUCKY, RELIEF, HOT, HOTTER, HOTTEST].map((lines) => inTurn(lines));

/** Série košů a minutých hodů jednoho hráče a co k nim má na jazyku. */
export class Mood {
  private made = 0;
  private missed = 0;
  private offered = false;
  /** Stížnost, na kterou se ještě nedostalo, počká na další minutý hod. */
  private due: (() => Line) | null = null;

  /** `offered`: po tomhle hodu si může míč nakopnout. */
  record(scored: boolean, offered: boolean): void {
    if (scored) {
      const { made } = this;
      this.due = this.missed >= 3 ? relief : made === 2 ? hot : made === 4 ? hotter : made > 8 && made % 5 === 4 ? hottest : null;
      this.made++;
      this.missed = 0;
    } else {
      if (this.made > 0 || (this.due === fedUp && !offered)) this.due = null;
      this.made = 0;
      this.missed++;
      if (this.missed >= 5 && this.missed % 3 === 2) this.due = unlucky;
      else if (offered && !this.offered) this.due = fedUp;
    }
    this.offered = offered;
  }

  /** Co hráč řekne, když nemá naléhavější hlášku. */
  speak(): Line | null {
    const line = this.due?.() ?? null;
    this.due = null;
    return line;
  }
}

/** Čím hráč okomentuje hod, který minul i obruč nebo trefil roh desky; obecnou hlášku dvakrát po sobě neřekne. */
export function remark({ scored, touchedRim, touchedBoard, touchedCorner }: Pick<Simulation, 'scored' | 'touchedRim' | 'touchedBoard' | 'touchedCorner'>, short: boolean, last: Line | null): Line | null {
  if (scored) return null;
  // roh desky je vzácný a je za něj medaile, ozve se proto vždy
  if (touchedCorner) return CORNER;
  if (touchedRim) return null;
  const options = [...ANY, touchedBoard ? BRICK : AIRBALL, ...(short ? SHORT : [])].filter((line) => line !== last);
  return options[Math.floor(Math.random() * options.length)];
}
