import { Vector3 } from 'three';
import { BALL, BOARD_Z, GRAVITY } from './physics/constants';
import type { Difficulty, Spot } from './input';
import type { Launch } from './physics/simulation';

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** Jak dlouho se tlačítko drží do plné síly a pod kolik je to jen klepnutí [s]. */
const FULL_HOLD = 1.6;
export const MIN_HOLD = 0.15;
export const chargePower = (held: number) => Math.min(1, held / FULL_HOLD);

/** Předpažený míč (tady hráč čeká, dokud se drží tlačítko), puštění, náraz nártu a návrat do postoje [s]. */
export const KICK_READY = 0.4;
export const KICK_DROP = 0.62;
export const KICK_HIT = 0.95;
export const KICK_END = 2.9;
/** Kde nárt míč potká. */
export const KICK_FROM = v(-0.06, 0.466, 3.45);

interface KickKey {
  time: number;
  /** Posun boků [m]. */
  hips: Vector3;
  /** Předklon, natočení pánve a protipohyb ramen [rad]. */
  trunk: Vector3;
  /** Posun špiček od postoje [m]. */
  right: Vector3;
  left: Vector3;
  /** Sklon pravého a levého chodidla (záporný zvedá patu) a záklon hlavy [rad]. */
  tilt: Vector3;
  /** Zápěstí od ramen [m]. */
  rightArm: Vector3;
  leftArm: Vector3;
}
const key = (time: number, hips: Vector3, trunk: Vector3, right: Vector3, left: Vector3, tilt: Vector3, rightArm: Vector3, leftArm: Vector3): KickKey =>
  ({ time, hips, trunk, right, left, tilt, rightArm, leftArm });
const HOME = v(0, 0, 0);
const PLANT = v(0.03, 0, -0.42);
const LANDED = v(-0.02, 0, -0.88);
/**
 * Výkop z ruky jako od brankáře: pravá ustoupí, dlouhý krok levou, nápřah, rána nataženou nohou, došvih, došlápnutí před
 * levou a couvnutí zpátky. Polohy pravé špičky od nápřahu po došvih jsou dopočítané z úhlů kyčle a kolena.
 */
const KEYS: KickKey[] = [
  key(0, HOME, v(0.06, 0, 0), HOME, HOME, v(0, 0, 0.28), v(0.3, -0.35, -0.1), v(-0.35, -0.2, -0.35)),
  key(0.2, v(-0.02, -0.04, 0.07), v(0.1, -0.06, 0.06), v(0.02, 0.05, 0.25), HOME, v(-0.25, 0, 0.1), v(0.3, -0.35, -0.1), v(-0.35, -0.2, -0.35)),
  key(KICK_READY, v(0, -0.06, 0.18), v(0.12, -0.12, 0.12), v(0.03, 0, 0.45), HOME, v(-0.3, 0, -0.1), v(0.3, -0.35, -0.1), v(-0.38, -0.2, -0.3)),
  key(0.57, v(0, -0.05, 0.06), v(0.12, -0.2, 0.25), v(0.03, 0, 0.45), v(0.01, 0.08, -0.2), v(-0.6, 0.1, -0.35), v(0.3, -0.36, -0.2), v(-0.46, -0.12, -0.18)),
  key(0.67, v(-0.02, -0.06, -0.05), v(0.08, -0.3, 0.45), v(0.03, 0.03, 0.47), v(0.03, 0.05, -0.38), v(-1.1, 0.3, -0.5), v(0.3, -0.4, -0.1), v(-0.5, 0.02, 0)),
  key(0.74, v(-0.03, -0.08, -0.12), v(0.03, -0.38, 0.6), v(0.03, 0.2, 0.73), PLANT, v(-1.54, 0, -0.55), v(0.32, -0.4, 0), v(-0.49, 0.06, 0.08)),
  key(0.8, v(-0.04, -0.09, -0.18), v(-0.03, -0.36, 0.6), v(0.03, 0.46, 0.68), PLANT, v(-2.17, 0, -0.58), v(0.34, -0.38, 0.08), v(-0.49, 0.08, 0.08)),
  key(0.855, v(-0.05, -0.08, -0.23), v(-0.1, -0.1, 0.3), v(0.01, 0.27, 0.34), PLANT, v(-2.03, 0, -0.55), v(0.35, -0.36, 0.14), v(-0.5, 0.05, -0.05)),
  key(0.9, v(-0.05, -0.07, -0.26), v(-0.14, 0.03, 0.1), v(-0.01, 0.1, -0.08), PLANT, v(-1.53, 0, -0.48), v(0.35, -0.34, 0.17), v(-0.48, 0.03, -0.14)),
  key(KICK_HIT, v(-0.05, -0.05, -0.28), v(-0.17, 0.15, -0.1), v(-0.02, 0.26, -0.84), PLANT, v(-0.35, 0, -0.42), v(0.35, -0.33, 0.2), v(-0.46, 0, -0.24)),
  key(1.005, v(-0.05, -0.01, -0.33), v(-0.22, 0.34, -0.45), v(-0.05, 0.76, -1.16), PLANT, v(0.46, -0.2, -0.37), v(0.33, -0.32, 0.26), v(-0.32, -0.03, -0.4)),
  key(1.07, v(-0.05, 0.03, -0.38), v(-0.2, 0.45, -0.65), v(-0.09, 1.17, -1.21), PLANT, v(1.01, -0.45, -0.27), v(0.31, -0.32, 0.29), v(-0.16, -0.06, -0.48)),
  key(1.17, v(-0.05, 0.04, -0.43), v(-0.14, 0.45, -0.65), v(-0.13, 1.32, -1.21), PLANT, v(1.27, -0.55, -0.1), v(0.3, -0.35, 0.25), v(-0.1, -0.1, -0.48)),
  key(1.28, v(-0.04, 0.02, -0.47), v(-0.07, 0.36, -0.49), v(-0.11, 0.86, -1.28), PLANT, v(0.77, -0.51, 0.05), v(0.28, -0.38, 0.18), v(-0.14, -0.19, -0.42)),
  key(1.4, v(-0.04, -0.01, -0.52), v(0.02, 0.25, -0.3), v(-0.08, 0.28, -1.06), PLANT, v(0.1, -0.45, 0.16), v(0.25, -0.42, 0.1), v(-0.18, -0.3, -0.34)),
  key(1.58, v(-0.02, -0.07, -0.62), v(0.14, 0.05, -0.05), LANDED, PLANT, v(0.05, -0.3, 0.25), v(0.18, -0.48, -0.04), v(-0.2, -0.42, -0.2)),
  key(1.78, v(-0.01, -0.07, -0.68), v(0.12, 0, 0), LANDED, PLANT, v(0, -0.25, 0.28), v(0.14, -0.5, -0.08), v(-0.14, -0.48, -0.12)),
  key(2, v(0, -0.05, -0.64), v(0.08, 0, 0), LANDED, PLANT, v(0, 0, 0.26), v(0.1, -0.5, -0.1), v(-0.1, -0.5, -0.1)),
  key(2.22, v(-0.02, -0.05, -0.46), v(0.05, 0, 0), v(0, 0.06, -0.44), PLANT, v(-0.2, 0, 0.26), v(0.08, -0.51, -0.1), v(-0.08, -0.51, -0.1)),
  key(2.42, v(0, -0.04, -0.22), v(0.05, 0, 0), HOME, PLANT, v(0, -0.25, 0.26), v(0.06, -0.51, -0.12), v(-0.06, -0.51, -0.1)),
  key(2.62, v(0.01, -0.03, -0.09), v(0.04, 0, 0), HOME, v(0.01, 0.05, -0.21), v(0, -0.2, 0.26), v(0.05, -0.51, -0.13), v(-0.05, -0.52, -0.08)),
  key(KICK_END, HOME, v(0.03, 0, 0), HOME, HOME, v(0, 0, 0.26), v(0.05, -0.515, -0.13), v(-0.045, -0.525, -0.08)),
];

/** Hladká dráha klíčovými polohami bez překmitů, takže stojící noha neklouže ani se neboří. */
export function kickPose(time: number, part: Exclude<keyof KickKey, 'time'>): Vector3 {
  const next = KEYS.findIndex((k) => k.time > time);
  if (next < 1) return KEYS[next < 0 ? KEYS.length - 1 : 0][part].clone();
  const [a, b] = [KEYS[next - 1], KEYS[next]];
  const span = b.time - a.time;
  const t = (time - a.time) / span;
  const out = new Vector3();
  for (const axis of ['x', 'y', 'z'] as const) {
    const rise = (i: number) => (KEYS[i + 1][part][axis] - KEYS[i][part][axis]) / (KEYS[i + 1].time - KEYS[i].time);
    const slope = (i: number) => {
      if (i === 0 || i === KEYS.length - 1) return 0;
      const [before, after] = [rise(i - 1), rise(i)];
      return before * after > 0 ? (2 * before * after) / (before + after) : 0;
    };
    out[axis] = a[part][axis] * (2 * t ** 3 - 3 * t ** 2 + 1) + slope(next - 1) * span * (t ** 3 - 2 * t ** 2 + t)
      + b[part][axis] * (3 * t ** 2 - 2 * t ** 3) + slope(next) * span * (t ** 3 - t ** 2);
  }
  return out;
}

/** Míč před nohama: v rukou jde s tělem, po puštění padá a letí dál dopředu, až ho potká nárt. */
export function kickBall(time: number): Vector3 {
  const held = v(KICK_FROM.x, 1, 4.1);
  const fall = Math.min(Math.max(time - KICK_DROP, 0), KICK_HIT - KICK_DROP);
  held.z += kickPose(Math.min(time, KICK_DROP), 'hips').z;
  held.lerp(KICK_FROM.clone().setY(1), fall / (KICK_HIT - KICK_DROP));
  held.y -= 0.5 * GRAVITY * fall ** 2;
  return held;
}

/** Po kolika minutých hodech za sebou se kop nabídne. */
const MISSES = 3;
/** Největší odchylka do strany při kopu z čáry trestného hodu [rad], u desky asi 30 cm, a výška, do které se kope [m]. */
const MAX_WOBBLE = 0.08;
const BOARD_HIT = 3.53;
/** O kolik prudší je kop z větší dálky [m/s na metr]; koš z trojky pak vychází kolem třetiny síly. */
const RUN_UP = 0.32;
/** Úhel slabého kopu, který k desce nedoletí [rad]. */
const TOO_WEAK = (54 * Math.PI) / 180;

/**
 * Rána nohou podle síly 0–1, vždy namířená do desky. Pod čtvrtinou (z trojky pod třetinou) k ní nedoletí, kolem ní se od desky
 * může odrazit do koše, silnější se vrací čím dál prudčeji. `wobble` od -1 do 1 je nepřesnost do strany, `depth` vzdálenost od čáry trestného hodu.
 */
export function kickLaunch(power: number, wobble = 0, depth = 0): Launch {
  const speed = 6.5 + 10 * power + RUN_UP * depth;
  const away = KICK_FROM.z + depth - BOARD_Z - BALL.radius;
  const up = BOARD_HIT - KICK_FROM.y;
  // nižší ze dvou drah, které tou rychlostí dají zásah
  const spare = speed ** 4 - GRAVITY * (GRAVITY * away ** 2 + 2 * up * speed ** 2);
  return {
    speed,
    elevation: spare < 0 ? TOO_WEAK : Math.atan((speed ** 2 - Math.sqrt(spare)) / (GRAVITY * away)),
    azimuth: Math.atan2(-KICK_FROM.x, KICK_FROM.z + depth) + (wobble * MAX_WOBBLE * KICK_FROM.z) / (KICK_FROM.z + depth),
    backspin: 16,
  };
}

/** Síla, při které se míč od desky odrazí do koše, z čáry trestného hodu a z trojky, a o kolik se smí minout. */
const SWEET = 0.255;
const SWEET_THREE = 0.333;
const SWEET_SPREAD = 0.013;

/** Kop podle obtížnosti: síla kolem té, která dává koš, se k ní přitáhne a nepřesnost do strany zmenší. */
export function aimKick(power: number, wobble: number, { kickWindow, kickWobble }: Difficulty, spot?: Spot): Launch {
  const sweet = spot?.jump ? SWEET_THREE : SWEET;
  const off = power - sweet;
  const near = Math.abs(off) < kickWindow;
  return kickLaunch(near ? sweet + (off / kickWindow) * SWEET_SPREAD : power, wobble * kickWobble, spot?.depth);
}

/** Nabízí kop od třetího minutého hodu za sebou, dokud ho hráč nevyužije nebo nedá koš; pak se počítá znovu. */
export class KickOffer {
  private misses = 0;

  get open(): boolean {
    return this.misses >= MISSES;
  }

  record(scored: boolean): void {
    this.misses = scored ? 0 : this.misses + 1;
  }

  use(): void {
    this.misses = 0;
  }
}
