import { Vector3 } from 'three';
import { BALL, BOARD_Z, GRAVITY } from './physics/constants';
import type { Difficulty } from './input';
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
const PLANT = v(0.02, 0, -0.58);
const LANDED = v(0, 0, -0.8);
/** Kop z naštvání: krok levou, nápřah, rána, došvih, dupnutí se zaťatými pěstmi a couvnutí zpátky. */
const KEYS: KickKey[] = [
  key(0, HOME, v(0.06, 0, 0), HOME, HOME, v(0, 0, 0.28), v(0.3, -0.35, -0.1), v(-0.35, -0.2, -0.35)),
  key(KICK_READY, v(0, -0.05, 0), v(0.12, 0, 0), HOME, HOME, v(0, 0, -0.1), v(0.3, -0.35, -0.1), v(-0.35, -0.2, -0.35)),
  key(0.57, v(0.02, -0.05, -0.2), v(0.15, -0.1, 0.15), HOME, v(0, 0.1, -0.3), v(-0.35, 0.15, -0.25), v(0.3, -0.35, -0.1), v(-0.35, -0.2, -0.35)),
  key(0.74, v(-0.04, -0.09, -0.4), v(0.12, -0.3, 0.45), v(0, 0.03, 0), PLANT, v(-1, 0, -0.35), v(0.32, -0.38, 0.12), v(-0.45, -0.14, -0.22)),
  key(0.83, v(-0.05, -0.1, -0.48), v(0.02, -0.4, 0.55), v(0.02, 0.36, 0.2), PLANT, v(-1.6, 0, -0.4), v(0.39, -0.3, 0.2), v(-0.5, -0.06, -0.15)),
  key(KICK_HIT, v(-0.06, -0.06, -0.54), v(-0.1, 0.05, -0.05), v(0, 0.19, -0.8), PLANT, v(-0.55, 0, -0.35), v(0.38, -0.27, 0.26), v(-0.51, -0.05, -0.1)),
  key(1.05, v(-0.06, -0.01, -0.6), v(-0.24, 0.35, -0.5), v(-0.05, 0.82, -1.43), PLANT, v(0.3, -0.3, 0), v(0.3, -0.31, 0.32), v(-0.42, -0.07, -0.3)),
  key(1.18, v(-0.05, 0.02, -0.62), v(-0.27, 0.45, -0.65), v(-0.1, 1.3, -1.38), PLANT, v(0.7, -0.45, 0.15), v(0.27, -0.34, 0.31), v(-0.3, -0.12, -0.42)),
  key(1.4, v(-0.03, -0.03, -0.64), v(0, 0.2, -0.25), v(0, 0.42, -1.14), PLANT, v(0.2, -0.1, 0.25), v(0.24, -0.38, 0.1), v(-0.24, -0.3, -0.28)),
  key(1.56, v(0, -0.09, -0.7), v(0.2, 0, 0), LANDED, PLANT, v(0, 0, 0.3), v(0.17, -0.44, -0.16), v(-0.17, -0.44, -0.16)),
  key(2, v(0, -0.04, -0.68), v(0.1, 0, 0), LANDED, PLANT, v(0, 0, 0.26), v(0.15, -0.47, -0.1), v(-0.15, -0.47, -0.1)),
  key(2.22, v(-0.02, -0.04, -0.54), v(0.06, 0, 0), v(0, 0.06, -0.4), PLANT, v(-0.2, 0, 0.26), v(0.12, -0.5, -0.1), v(-0.12, -0.5, -0.1)),
  key(2.42, v(0, -0.04, -0.3), v(0.05, 0, 0), HOME, PLANT, v(0, -0.25, 0.26), v(0.08, -0.5, -0.12), v(-0.08, -0.5, -0.1)),
  key(2.62, v(0.01, -0.03, -0.12), v(0.04, 0, 0), HOME, v(0, 0.06, -0.3), v(0, -0.2, 0.26), v(0.05, -0.51, -0.13), v(-0.05, -0.52, -0.08)),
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
  const held = v(KICK_FROM.x, 1, 3.98);
  const fall = Math.min(Math.max(time - KICK_DROP, 0), KICK_HIT - KICK_DROP);
  held.z += kickPose(Math.min(time, KICK_DROP), 'hips').z;
  held.lerp(KICK_FROM.clone().setY(1), fall / (KICK_HIT - KICK_DROP));
  held.y -= 0.5 * GRAVITY * fall ** 2;
  return held;
}

/** Po kolika minutých hodech za sebou se kop nabídne. */
const MISSES = 3;
/** Největší odchylka do strany [rad], u desky asi 30 cm, a výška, do které se kope [m]. */
const MAX_WOBBLE = 0.08;
const BOARD_HIT = 3.53;
/** Úhel slabého kopu, který k desce nedoletí [rad]. */
const TOO_WEAK = (54 * Math.PI) / 180;

/**
 * Rána nohou podle síly 0–1, vždy namířená do desky. Pod čtvrtinou k ní nedoletí, kolem čtvrtiny se od ní může odrazit
 * do koše, silnější se vrací čím dál prudčeji. `wobble` od -1 do 1 je nepřesnost do strany.
 */
export function kickLaunch(power: number, wobble = 0): Launch {
  const speed = 6.5 + 10 * power;
  const away = KICK_FROM.z - BOARD_Z - BALL.radius;
  const up = BOARD_HIT - KICK_FROM.y;
  // nižší ze dvou drah, které tou rychlostí dají zásah
  const spare = speed ** 4 - GRAVITY * (GRAVITY * away ** 2 + 2 * up * speed ** 2);
  return {
    speed,
    elevation: spare < 0 ? TOO_WEAK : Math.atan((speed ** 2 - Math.sqrt(spare)) / (GRAVITY * away)),
    azimuth: Math.atan2(-KICK_FROM.x, KICK_FROM.z) + wobble * MAX_WOBBLE,
    backspin: 16,
  };
}

/** Síla, při které se míč od desky odrazí do koše, a o kolik se smí minout. */
const SWEET = 0.255;
const SWEET_SPREAD = 0.013;

/** Kop podle obtížnosti: síla kolem té, která dává koš, se k ní přitáhne a nepřesnost do strany zmenší. */
export function aimKick(power: number, wobble: number, { kickWindow, kickWobble }: Difficulty): Launch {
  const off = power - SWEET;
  const near = Math.abs(off) < kickWindow;
  return kickLaunch(near ? SWEET + (off / kickWindow) * SWEET_SPREAD : power, wobble * kickWobble);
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
