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

/** Vnitřní rozměry haly; vpravo je nad zemí tribuna, za ní teprve zeď. */
export const HALL = { left: -8, right: 11, backZ: -2.9, frontZ: 12, height: 7 };
export const TRIBUNE = { x: 8, height: 1.45 };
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
  name: 'board' | 'bracket' | 'truss' | 'clock' | 'side' | 'tribune';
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
export const BOXES: Box[] = [
  { name: 'board', min: [-0.9, 2.9, BOARD_Z - 0.03], max: [0.9, 3.95, BOARD_Z], surface: GLASS },
  { name: 'bracket', min: [-0.07, 3.0, BOARD_Z], max: [0.07, 3.045, -RIM.radius - RIM.tube], surface: STEEL },
  // příhradové boky konzoly; otvory jsou menší než míč, takže fyzika počítá s plnou stěnou
  { name: 'truss', min: [-0.5, 3.0, HALL.backZ], max: [-0.44, 3.8, BOARD_Z - 0.03], surface: STEEL },
  { name: 'truss', min: [0.44, 3.0, HALL.backZ], max: [0.5, 3.8, BOARD_Z - 0.03], surface: STEEL },
  { name: 'clock', min: [-0.2, 4.2, BOARD_Z - 0.4], max: [0.2, 4.55, BOARD_Z - 0.2], surface: STEEL },
  sideBoard(-SIDE_BOARD.x),
  sideBoard(SIDE_BOARD.x),
  { name: 'tribune', min: [TRIBUNE.x, 0, HALL.backZ], max: [HALL.right, TRIBUNE.height, HALL.frontZ], surface: WALL },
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
