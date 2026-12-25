import type { Simulation } from './physics/simulation';

/** Co hráč říká: text do bubliny a úsek nahrávky `sound_shout.mp3` [začátek, délka v sekundách]. */
export interface Line {
  text: string;
  take: [number, number];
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
const AIRBALL: Line = { text: 'Airball!', take: [10.6, 0.9] };
const BRICK: Line = { text: 'Cihla!', take: [11.6, 0.7] };
const CORNER: Line = { text: 'Do prdele, na roh desky!', take: [12.4, 1.75] };
const ANY: Line[] = [
  { text: 'Haluz!', take: [14.25, 0.75] },
  { text: 'Ježišmarja!', take: [15.1, 1.1] },
];
const SHORT: Line[] = [
  { text: 'Das ist wenig!', take: [16.3, 1.25] },
  { text: 'To je málo!', take: [17.65, 0.95] },
];
/** Když hráč zavadí o láhev na polici. */
export const BEER_TALK: Line[] = [
  { text: 'Jdeme do béčka!', take: [18.7, 1.4] },
  { text: 'Už se těším do besedy!', take: [20.2, 1.65] },
  { text: 'Kdo prohraje, platí panáky!', take: [21.95, 1.95] },
];
/** Míč do koše dotancoval po obruči. */
export const MESSY: Line[] = [
  { text: 'Tak jsem to chtěl!', take: [24, 1.25] },
  { text: 'Pěkně čistej!', take: [25.35, 1.2] },
  { text: 'Taková veverka!', take: [26.65, 1.1] },
];
/** Pozdrav správci, když si sedne na ochoz. */
export const GREETINGS: Line[] = [
  { text: 'Dobrý den, pane správče!', take: [27.85, 1.75] },
  { text: 'Pane správče, dal bych si uzenku!', take: [29.7, 2.1] },
  { text: 'Pane správče, jedno pivečko!', take: [31.9, 1.95] },
];
/** Hráč už to chce zkusit nohou. */
const FED_UP: Line[] = [
  { text: 'Já se na to…', take: [33.95, 0.85] },
  { text: 'To snad není možný!', take: [34.9, 1.35] },
];
const UNLUCKY: Line[] = [
  { text: 'Ten koš je nějakej malej!', take: [36.35, 1.75] },
  { text: 'To je tím míčem!', take: [38.2, 1.25] },
  { text: 'Teď v tom brouzdám, teď v tom brouzdám!', take: [39.55, 2.45] },
];
const RELIEF: Line[] = [{ text: 'No konečně!', take: [42.1, 1.05] }];
/** Oslava tří, pěti a deseti košů v řadě. */
const HOT: Line[] = [
  { text: 'Padá to tam samo!', take: [43.25, 1.25] },
  { text: 'Dneska mi to lepí!', take: [44.6, 1.4] },
];
const HOTTER: Line[] = [
  { text: 'To může hrát koza s prasetem!', take: [46.1, 2.05] },
  { text: 'To bych dal i po pěti pivech!', take: [48.25, 1.95] },
];
const HOTTEST: Line[] = [
  { text: 'Říkejte mi Michael Jordan!', take: [50.3, 1.85] },
  { text: 'Hotovej Michael Jordan!', take: [52.25, 1.65] },
];
/** Všechny nahrávky, aby se každá vystřihla jen jednou. */
export const LINES = [...CALLS, AIRBALL, BRICK, CORNER, ...ANY, ...SHORT, ...BEER_TALK, ...MESSY, ...GREETINGS, ...FED_UP, ...UNLUCKY, ...RELIEF, ...HOT, ...HOTTER, ...HOTTEST];

/** Hlášky se střídají, první je náhodná. */
export function inTurn(lines: Line[]): () => Line {
  let next = Math.floor(Math.random() * lines.length);
  return () => lines[next++ % lines.length];
}
const [fedUp, unlucky, relief, hot, hotter, hottest] = [FED_UP, UNLUCKY, RELIEF, HOT, HOTTER, HOTTEST].map(inTurn);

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
