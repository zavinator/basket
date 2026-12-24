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

export const HALL = { halfWidth: 8, backZ: -4, frontZ: 12, height: 7.5 };

export interface Surface {
  restitution: number;
  friction: number;
}
export const FLOOR: Surface = { restitution: 0.79, friction: 0.6 };
export const WALL: Surface = { restitution: 0.6, friction: 0.5 };
export const STEEL: Surface = { restitution: 0.7, friction: 0.45 };
export const GLASS: Surface = { restitution: 0.74, friction: 0.4 };

export interface Box {
  name: 'board' | 'bracket' | 'arm';
  min: [number, number, number];
  max: [number, number, number];
  surface: Surface;
}
export const BOXES: Box[] = [
  { name: 'board', min: [-0.9, 2.9, BOARD_Z - 0.03], max: [0.9, 3.95, BOARD_Z], surface: GLASS },
  { name: 'bracket', min: [-0.07, 3.0, BOARD_Z], max: [0.07, 3.045, -RIM.radius - RIM.tube], surface: STEEL },
  { name: 'arm', min: [-0.5, 3.1, HALL.backZ], max: [-0.42, 3.18, BOARD_Z - 0.03], surface: STEEL },
  { name: 'arm', min: [0.42, 3.1, HALL.backZ], max: [0.5, 3.18, BOARD_Z - 0.03], surface: STEEL },
  { name: 'arm', min: [-0.5, 3.7, HALL.backZ], max: [-0.42, 3.78, BOARD_Z - 0.03], surface: STEEL },
  { name: 'arm', min: [0.42, 3.7, HALL.backZ], max: [0.5, 3.78, BOARD_Z - 0.03], surface: STEEL },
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
