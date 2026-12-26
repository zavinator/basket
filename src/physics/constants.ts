// Jednotky SI. Počátek: podlaha pod středem obruče, +Y nahoru, střelec stojí na +Z a hází směrem -Z.
// Rozměry hřiště, koše a míče vycházejí z pravidel FIBA; koeficienty kontaktů jsou odhady reálných hodnot.

export const DT = 0.001;
export const GRAVITY = 9.81;
export const AIR_DENSITY = 1.2;

export const BALL = {
  radius: 0.121,
  mass: 0.61,
  dragCoefficient: 0.5,
  /** Cl = magnusSlope * (r * omega / v) */
  magnusSlope: 0.8,
};
/** Moment setrvačnosti tenké duté koule. */
export const BALL_INERTIA = (2 / 3) * BALL.mass * BALL.radius ** 2;

const RIM_TUBE = 0.009;
export const RIM = {
  /** Horní hrana obruče je 3,05 m nad zemí. */
  y: 3.05 - RIM_TUBE,
  tube: RIM_TUBE,
  /** Poloměr osy trubky; vnitřní průměr obruče je 0,45 m. */
  radius: 0.225 + RIM_TUBE,
};

/** Pružné uložení obruče (odhad podle sklopných obručí). */
export const RIM_FLEX = { mass: 4, frequency: 11, dampingRatio: 0.07 };

/** Čelní plocha desky: 0,151 m od vnitřní hrany obruče. */
export const BOARD_Z = -(0.225 + 0.151);
export const FREE_THROW_Z = BOARD_Z + 4.6;
export const ENDLINE_Z = BOARD_Z - 1.2;

/** Střed hřiště dlouhého 26 m; protější polovina je podle něj souměrná. */
export const MIDDLE = ENDLINE_Z + 13;
const BACK_Z = -2.9;
/** Vnitřní rozměry haly; vpravo je nad zemí tribuna, za ní teprve zeď. */
export const HALL = { left: -8, right: 11, backZ: BACK_Z, frontZ: 2 * MIDDLE - BACK_Z, height: 7 };
/** Otevřená galerie nad čelní zdí: pravý okraj, výška parapetu a hloubka. */
export const GALLERY = { right: 3.2, sill: 4.95, depth: 2.2 };
/** Kabina časoměřičů a lavice u levé stěny: rozsah podél zdi, hloubka a výška. */
export const BOOTH = { z0: 8.2, z1: 11.2, depth: 0.9, height: 2.75 };
export const SHELVES = [[4.1, 7.7], [16.1, 19.7]].map(([z0, z1]) => ({ z0, z1, depth: 0.42, height: 0.48 }));
/** Taška hráče na bližší lavici: střed a rozměry. */
export const BAG = { x: HALL.left + 0.2, z: 6.5, length: 0.58, depth: 0.29, height: 0.28 };
export const TRIBUNE = { x: 8, height: 1.45, tier: { x: 9.55, height: 0.3 } };
/** Schodiště na obou koncích tribuny: rozsah napříč a délka od čelní zdi. */
export const STAIRS = { x0: 8.3, x1: 9.95, length: 1.9 };
/** Výsledková tabule na čelní zdi vedle koše. */
export const SCOREBOARD = { x: -2.05, y: 4.38, width: 1.3, height: 0.8, depth: 0.2 };
/** Vedlejší koše na zdi: střed desky ±x. */
export const SIDE_BOARD = { x: 3.8, bottom: 2.6, width: 1.8, height: 1.05, front: HALL.backZ + 0.5 };

export interface Surface {
  restitution: number;
  friction: number;
}
export const FLOOR: Surface = { restitution: 0.79, friction: 0.6 };
export const WALL: Surface = { restitution: 0.6, friction: 0.5 };
export const STEEL: Surface = { restitution: 0.7, friction: 0.45 };
export const GLASS: Surface = { restitution: 0.74, friction: 0.4 };

export interface Box {
  name: 'board' | 'bracket' | 'truss' | 'clock' | 'post' | 'side' | 'tribune' | 'scoreboard' | 'booth';
  min: [number, number, number];
  max: [number, number, number];
  surface: Surface;
}
const sideBoard = (x: number): Box => ({
  name: 'side',
  min: [x - SIDE_BOARD.width / 2, SIDE_BOARD.bottom, SIDE_BOARD.front - 0.04],
  max: [x + SIDE_BOARD.width / 2, SIDE_BOARD.bottom + SIDE_BOARD.height, SIDE_BOARD.front],
  surface: GLASS,
});
const tribune = (x0: number, x1: number, top: number, z0: number, z1: number): Box => ({ name: 'tribune', min: [x0, 0, z0], max: [x1, top, z1], surface: WALL });
/** Ohnuté trubky, na kterých stojí měřič 24 vteřin: od desky šikmo dozadu, výš už svisle [y, z]. */
export const POSTS = { x: 0.2, radius: 0.017, low: [3.98, BOARD_Z - 0.085], high: [4.36, BOARD_Z - 0.316] };
/** Šikmá část trubek rozdělená na kvádry. */
const POST_PARTS = 6;
const posts = [-POSTS.x, POSTS.x].flatMap((x) => Array.from({ length: POST_PARTS }, (_, i): Box => {
  const { radius, low, high } = POSTS;
  const [from, to] = [i / POST_PARTS, (i + 1) / POST_PARTS].map((t) => low.map((v, k) => v + (high[k] - v) * t));
  return { name: 'post', min: [x - radius, from[0], to[1] - radius], max: [x + radius, to[0], from[1] + radius], surface: STEEL };
}));
export const BOXES: Box[] = [
  { name: 'board', min: [-0.9, 2.9, BOARD_Z - 0.03], max: [0.9, 3.95, BOARD_Z], surface: GLASS },
  { name: 'bracket', min: [-0.07, 3.0, BOARD_Z], max: [0.07, 3.045, -RIM.radius - RIM.tube], surface: STEEL },
  // příhradové boky konzoly; otvory jsou menší než míč, takže fyzika počítá s plnou stěnou
  { name: 'truss', min: [-0.5, 3.0, HALL.backZ], max: [-0.44, 3.8, BOARD_Z - 0.03], surface: STEEL },
  { name: 'truss', min: [0.44, 3.0, HALL.backZ], max: [0.5, 3.8, BOARD_Z - 0.03], surface: STEEL },
  // měřič 24 vteřin podle fotek z haly: plochá skříňka půl metru nad deskou
  { name: 'clock', min: [-0.21, 4.45, BOARD_Z - 0.3], max: [0.21, 4.75, BOARD_Z - 0.215], surface: STEEL },
  ...posts,
  sideBoard(-SIDE_BOARD.x),
  sideBoard(SIDE_BOARD.x),
  tribune(TRIBUNE.x, STAIRS.x0, TRIBUNE.height, HALL.backZ, HALL.frontZ),
  tribune(STAIRS.x0, HALL.right, TRIBUNE.height, HALL.backZ + STAIRS.length, HALL.frontZ - STAIRS.length),
  tribune(TRIBUNE.tier.x, HALL.right, TRIBUNE.height + TRIBUNE.tier.height, HALL.backZ + STAIRS.length, HALL.frontZ - STAIRS.length),
  tribune(STAIRS.x1, HALL.right, TRIBUNE.height + TRIBUNE.tier.height, HALL.backZ, HALL.backZ + STAIRS.length),
  tribune(STAIRS.x1, HALL.right, TRIBUNE.height + TRIBUNE.tier.height, HALL.frontZ - STAIRS.length, HALL.frontZ),
  ...[BOOTH, ...SHELVES].map(({ z0, z1, depth, height }): Box => ({
    name: 'booth', min: [HALL.left, 0, z0], max: [HALL.left + depth, height, z1], surface: WALL,
  })),
  {
    name: 'booth',
    min: [BAG.x - BAG.depth / 2, SHELVES[0].height, BAG.z - BAG.length / 2],
    max: [BAG.x + BAG.depth / 2, SHELVES[0].height + BAG.height, BAG.z + BAG.length / 2],
    surface: WALL,
  },
  {
    name: 'scoreboard',
    min: [SCOREBOARD.x - SCOREBOARD.width / 2 - 0.08, SCOREBOARD.y - SCOREBOARD.height / 2 - 0.08, HALL.backZ],
    max: [SCOREBOARD.x + SCOREBOARD.width / 2 + 0.08, SCOREBOARD.y + SCOREBOARD.height / 2 + 0.08, HALL.backZ + SCOREBOARD.depth],
    surface: WALL,
  },
];

export const NET = {
  strings: 12,
  /** Poloměry řad uzlů od obruče dolů. */
  radii: [0.23, 0.2, 0.17, 0.142, 0.12, 0.106, 0.102],
  rowHeight: 0.068,
  twine: 0.003,
  mass: 0.08,
  iterations: 8,
  /** Tuhost držící zúžený tvar mezi sousedními uzly v řadě [N/m]. */
  stiffness: 25,
  damping: 3,
  friction: 0.4,
};
