import type { Simulation } from './physics/simulation';

/** Co hráč říká: text do bubliny a úsek nahrávky `sound_shout.mp3` [začátek, délka v sekundách]. */
export interface Line {
  text: string;
  take: [number, number];
}

/** Volání na správce, aby rozsvítil. */
export const CALLS: Line[] = [
  { text: 'Papoušku, rozsviť!', take: [0, 1.45] },
  { text: 'Kdo zase zhasnul?!', take: [6.95, 1.2] },
  { text: 'Papoušku, vždyť nevidím na koš!', take: [3.1, 1.95] },
  { text: 'Papoušku, co blbneš?!', take: [12.35, 1.55] },
  { text: 'Haló, správče, ještě hrajeme!', take: [5.15, 1.7] },
  { text: 'Hej! To mám házet poslepu?!', take: [10.3, 1.95] },
  { text: 'Papoušku, světlo!', take: [1.55, 1.45] },
  { text: 'Papoušku, my tu ještě jsme!', take: [8.25, 1.95] },
  { text: 'No tak, správče, světla!', take: [14, 1.75] },
  { text: 'Haló! Tady se hraje!', take: [15.85, 1.6] },
];
const AIRBALL: Line = { text: 'Airball!', take: [17.55, 0.9] };
const BRICK: Line = { text: 'Cihla!', take: [21.8, 0.7] };
const CORNER: Line = { text: 'Do prdele, na roh desky!', take: [24.8, 1.75] };
const ANY: Line[] = [
  { text: 'Haluz!', take: [18.55, 0.75] },
  { text: 'To snad ne!', take: [22.6, 0.9] },
  { text: 'Ježišmarja!', take: [23.6, 1.1] },
];
const SHORT: Line[] = [
  { text: 'Das ist wenig!', take: [19.4, 1.25] },
  { text: 'To je málo!', take: [20.75, 0.95] },
];
/** Když hráč zavadí o láhev na polici. */
export const BEER_TALK: Line[] = [
  { text: 'Jdeme do béčka!', take: [26.65, 1.4] },
  { text: 'Už se těším do besedy!', take: [28.15, 1.65] },
  { text: 'Kdo prohraje, platí panáky!', take: [29.9, 1.95] },
];
/** Všechny nahrávky, aby se každá vystřihla jen jednou. */
export const LINES = [...CALLS, AIRBALL, BRICK, CORNER, ...ANY, ...SHORT, ...BEER_TALK];

/** Čím hráč okomentuje hod, který minul i obruč nebo trefil roh desky; obecnou hlášku dvakrát po sobě neřekne. */
export function remark({ scored, touchedRim, touchedBoard, touchedCorner }: Pick<Simulation, 'scored' | 'touchedRim' | 'touchedBoard' | 'touchedCorner'>, short: boolean, last: Line | null): Line | null {
  if (scored) return null;
  // roh desky je vzácný a je za něj medaile, ozve se proto vždy
  if (touchedCorner) return CORNER;
  if (touchedRim) return null;
  const options = [...ANY, touchedBoard ? BRICK : AIRBALL, ...(short ? SHORT : [])].filter((line) => line !== last);
  return options[Math.floor(Math.random() * options.length)];
}
