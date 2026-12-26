import { Quaternion, Vector3 } from 'three';
import { PUSH } from './jump';
import type { LookName } from './looks';
import { basis } from './skeleton';

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
/** Směr dlaně `palm` (k míči) a prstů `fingers`. */
export const hand = (palm: Vector3, fingers: Vector3) => basis(palm, fingers);
/** Střílející ruka: úhel prstů od svislice směrem ke koši a o kolik je dlaň natočená k ose těla. */
export const flick = (deg: number, inward = 0) => {
  const a = (deg * Math.PI) / 180;
  return hand(v(-inward, -Math.sin(a), -Math.cos(a)), v(0, Math.cos(a), -Math.sin(a)));
};

export interface Body {
  crouch: number;
  heel: number;
  lean: number;
  head: number;
  shoulder: number;
}
/**
 * Čím se hráčova střela liší: fáze 1 podřep, 2 míč před tlakem, 3 vypuštění, 4 doznění. Co tu chybí, je společné v `src/shooter.ts`.
 * Popisuje se vždy pravák. Zadání a postup ladění jsou v docs/hraci.md.
 */
export interface Style {
  /** Střílí levou: celý pohyb se zrcadlí kolem osy koše, míč odlétá ze stejného místa. */
  lefty: boolean;
  /** Kde stojí do strany od osy koše [m]; čím blíž, tím je míč při střele víc uprostřed těla. */
  stand: number;
  /** Trvání cesty do podřepu, zvednutí míče a natažení paže [s]. */
  toDip: number;
  toSet: number;
  push: number;
  /** Jak dlouho v podřepu setrvá, než míč zvedne [s], a o kolik se tam ještě zhoupne [m]. */
  dwell: number;
  sink: number;
  body: Record<number, Body>;
  /** Míč v podřepu a před tlakem. */
  dip: Vector3;
  set: Vector3;
  /** O kolik se cesta z postoje do podřepu vyklene, aby míč nešel skrz obličej [m]. */
  bulge: Vector3;
  /** Rychlost, se kterou míč projde bodem `set`, aby se tam pohyb nezastavil [m/s]. */
  passing: Vector3;
  /** O kolik se dráha míče při natažení paže vyklene [m]; z výskoku by jinak míč šel hlavou. */
  arc: Vector3;
  /** O kolik hlouběji se před výskokem pokrčí [m]. */
  deep: number;
  /** Dlaně střílející a druhé ruky. */
  right: Record<number, Quaternion>;
  left: Record<number, Quaternion>;
  /** Lokty jdou nahoru už do podřepu. */
  early: boolean;
  /** Druhá ruka zůstane na míči až do vypuštění a tlačí s ním. */
  both: boolean;
  /** Jak dlouho se druhá ruka drží míče, než ho pustí; vyšší později. */
  leave: number;
  /** Kde je druhá ruka při vypuštění a po něm. */
  helper: [Vector3, Vector3];
  /** Zvednutí ramene druhé ruky jako podíl střílejícího. */
  helperShoulder: number;
}

const cepa: Style = {
  lefty: false,
  stand: -0.1,
  toDip: 0.24,
  toSet: 0.26,
  push: PUSH,
  dwell: 0,
  sink: 0,
  body: {},
  dip: v(-0.04, 1.0, 4.12),
  set: v(-0.005, 1.75, 4.18),
  bulge: v(0, 0, 0),
  passing: v(0.03, 1.5, -0.4),
  arc: v(0, 0, 0),
  deep: 0,
  right: {},
  left: {},
  early: false,
  both: false,
  leave: 1,
  helper: [v(-0.17, 1.9, 4.16), v(-0.19, 1.78, 4.13)],
  helperShoulder: 0.5,
};

export const STYLES: Record<LookName, Style> = {
  cepa,
  // míč zvedne nad hlavu současně s pokrčením nohou a odtud vystřelí
  stanley: {
    ...cepa,
    toDip: 0.36,
    toSet: 0.15,
    push: 0.15,
    body: {
      1: { crouch: 0.15, heel: 0.03, lean: 0.1, head: 0.3, shoulder: 0.3 },
      2: { crouch: 0.17, heel: 0.08, lean: 0.08, head: 0.3, shoulder: 0.32 },
    },
    dip: v(-0.085, 1.79, 4.45),
    set: v(-0.08, 1.775, 4.47),
    bulge: v(0.02, 0.05, -0.31),
    passing: v(0.05, 0.1, 0),
    // dlaň je na míči víc zprava, aby předloktí šlo vedle hlavy
    right: { 1: flick(-54, 0.75), 2: flick(-56, 0.75) },
    left: { 1: hand(v(1, 0.1, -0.1), v(0, 0.9, -0.3)) },
    early: true,
    leave: 3,
  },
  // hluboký podřep, míč nízko, levou
  tejdy: {
    ...cepa,
    lefty: true,
    toDip: 0.3,
    toSet: 0.3,
    dwell: 0.2,
    sink: 0.02,
    body: {
      1: { crouch: 0.3, heel: 0.05, lean: 0.32, head: 0.56, shoulder: 0 },
      2: { crouch: 0.13, heel: 0.2, lean: 0.1, head: 0.36, shoulder: 0.16 },
    },
    dip: v(-0.04, 0.77, 4.02),
    // střílející dlaň leží na míči shora a zezadu, druhá ho drží z boku
    right: { 1: hand(v(-0.15, -0.84, -0.52), v(-0.1, 0.5, -0.85)) },
    left: { 1: hand(v(0.9, -0.4, -0.15), v(0.1, 0, -1)) },
  },
  // skoro obouruč: druhá dlaň je napůl za míčem a tlačí až do vypuštění
  fik: {
    ...cepa,
    stand: -0.045,
    dip: v(0, 1.0, 4.12),
    set: v(-0.01, 1.76, 4.13),
    passing: v(0, 1.5, -0.45),
    right: { 1: hand(v(-0.66, -0.25, -0.7), v(-0.2, 0.4, -0.88)), 2: flick(-48, 0.42), 3: flick(8, 0.4) },
    left: {
      1: hand(v(0.72, -0.2, -0.66), v(0.2, 0.4, -0.88)),
      2: hand(v(0.68, 0.7, -0.63), v(0, 0.67, 0.74)),
      3: hand(v(0.68, -0.14, -0.95), v(0, 0.99, -0.14)),
      4: hand(v(0.3, -0.93, -0.2), v(0.1, 0.1, -1)),
    },
    both: true,
    helper: [cepa.helper[0], v(-0.12, 1.99, 4.1)],
    helperShoulder: 0.9,
  },
};

/** Čím se střela z výskoku liší od trestného hodu téhož hráče. `toDip` a `toSet` dají dohromady `JUMP.set`, aby se nezměnilo načasování. */
const JUMPS: Record<LookName, Partial<Style>> = {
  cepa: { toDip: 0.22, toSet: 0.18, set: v(0, 1.77, 4.155), arc: v(0, 0.14, -0.13) },
  stanley: { toDip: 0.3, toSet: 0.1, leave: 6, dip: v(-0.085, 1.8, 4.44), set: v(-0.08, 1.8, 4.45), arc: v(0, 0.14, -0.13) },
  tejdy: { toDip: 0.2, toSet: 0.2, deep: 0.09, set: v(0, 1.78, 4.14), arc: v(0, 0.14, -0.13) },
  fik: { toDip: 0.22, toSet: 0.18, set: v(0, 1.78, 4.11), arc: v(0, 0.14, -0.13) },
};
export const jumper = (look: LookName): Style => ({ ...STYLES[look], push: PUSH, dwell: 0, sink: 0, ...JUMPS[look] });

/** Při hře na čas nesmí hráče zdržovat jeho styl: od stisku po natažení paže má nejvýš tolik času jako Čépa. */
export function hurried(style: Style): Style {
  const pace = Math.min(1, (cepa.toDip + cepa.toSet) / (style.toDip + style.dwell + style.toSet));
  return { ...style, toDip: style.toDip * pace, dwell: style.dwell * pace, toSet: style.toSet * pace };
}
