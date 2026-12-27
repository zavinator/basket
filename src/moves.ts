import { Vector3 } from 'three';

/**
 * Gesta po hodu: zaťatá pěst, pěst zdvižená nad hlavu, ruce nad hlavou, hlava v dlaních, rozhozené ruce, mávnutí rukou,
 * vyčítavé rozhození, střelecká ruka nechaná nahoře, plácnutí do stehen, Jordanovo pokrčení s pohledem do hlediště, zavrtění hlavou,
 * „six seven“, kdy ruce dlaněmi vzhůru střídavě stoupají a klesají, přivolání míče rukou k sobě (`give`)
 * a Curryho „night, night“ s hlavou položenou na spojených dlaních (`sleep`).
 * Zamávání na pozdrav (`hello`) se dělá s míčem v podpaží.
 */
export type Move = 'fist' | 'punch' | 'arms' | 'head' | 'shrug' | 'wave' | 'scold' | 'follow' | 'slap' | 'jordan' | 'no' | 'sixseven' | 'give' | 'sleep' | 'hello';

/**
 * Držení jedné paže. Popisuje se pravá, levá je zrcadlově. `wrist` je od ramene v délkách paže, aby gesto sedělo
 * i na jinak velkou postavu; s `onHead` je od středu lebky v jejích poloměrech a ruka jde s hlavou.
 */
export interface Arm {
  wrist: Vector3;
  palm: Vector3;
  fingers: Vector3;
  curl: number;
  /** Kam míří loket. */
  elbow: Vector3;
  onHead?: boolean;
  /** Dlaň leží na stehně, takhle daleko od kyčle ke kolenu (0 až 1); `wrist.x` je její vzdálenost od osy stehna [m]. */
  onThigh?: number;
}
interface Pose {
  time: number;
  /** Náraz: pohyb do pózy až do konce zrychluje. */
  hit?: boolean;
  /** Co se přičte k postoji: pokles boků [m], předklon, záklon hlavy, natočení hlavy a zvednutí ramen [rad]. */
  crouch: number;
  lean: number;
  nod: number;
  shake: number;
  shrug: number;
  /** Úklon hlavy ke střílející ruce [rad]. */
  tilt?: number;
  /** null nechá paži, jak je. */
  right: Arm | null;
  left: Arm | null;
}

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const FIST_UP: Arm = { wrist: v(0.42, 0.28, -0.3), palm: v(-0.9, 0, 0.2), fingers: v(-0.1, 1, 0), curl: 1.25, elbow: v(0.6, -1, 0.1) };
const FIST_DOWN: Arm = { ...FIST_UP, wrist: v(0.4, -0.16, -0.36), fingers: v(-0.15, 0.9, -0.45) };
const FIST_LOW: Arm = { ...FIST_UP, wrist: v(0.3, -0.12, -0.42), fingers: v(-0.1, 0.95, -0.35) };
const FIST_HIGH: Arm = { wrist: v(0.2, 0.94, -0.16), palm: v(-0.75, 0, -0.65), fingers: v(0.02, 1, 0), curl: 1.3, elbow: v(0.9, -0.3, -0.5) };
const RAISED: Arm = { wrist: v(0.4, 0.86, -0.08), palm: v(-0.35, 0.1, -0.9), fingers: v(0.3, 1, 0), curl: 1.2, elbow: v(1, -0.2, -0.3) };
const ON_HEAD: Arm = { wrist: v(1.42, 0.62, 0), palm: v(-0.72, -0.7, 0.05), fingers: v(-0.62, 0.62, 0.4), curl: 0.34, elbow: v(1, -0.1, -0.35), onHead: true };
const SPREAD: Arm = { wrist: v(0.62, -0.42, -0.38), palm: v(-0.1, 1, -0.15), fingers: v(0.75, 0.1, -0.65), curl: 0.24, elbow: v(0.1, -1, 0.5) };
const WAVE_UP: Arm = { wrist: v(0.36, 0.2, -0.5), palm: v(0, -0.35, -0.95), fingers: v(0, 0.95, -0.3), curl: 0.22, elbow: v(0.8, -0.8, 0.2) };
const WAVE_DOWN: Arm = { wrist: v(0.42, -0.55, -0.55), palm: v(0, -0.8, 0.5), fingers: v(0.1, -0.6, -0.8), curl: 0.18, elbow: v(0.7, -0.6, 0.4) };
const BLAME_IN: Arm = { wrist: v(0.4, -0.14, -0.4), palm: v(-0.6, 0.7, 0.2), fingers: v(0.1, 0.5, -0.8), curl: 0.4, elbow: v(0.7, -1, 0.3) };
const BLAME_OUT: Arm = { wrist: v(0.72, 0.02, -0.56), palm: v(-0.1, 1, -0.1), fingers: v(0.65, 0.15, -0.75), curl: 0.12, elbow: v(0.4, -1, 0.3) };
const SLAP_UP: Arm = { wrist: v(0.42, 0.05, -0.5), palm: v(-0.1, -0.7, -0.6), fingers: v(0, 0.6, -0.75), curl: 0.15, elbow: v(0.9, -0.6, 0.3) };
const onThigh = (away: number): Arm => ({ wrist: v(away, 0, 0), palm: v(-0.77, -0.4, 0.5), fingers: v(-0.06, -0.73, -0.68), curl: 0.02, elbow: v(0.8, -0.1, 0.8), onThigh: 0.285 });
const [THIGH, OFF_THIGH] = [onThigh(0.129), onThigh(0.18)];
const JORDAN: Arm = { wrist: v(0.66, -0.5, -0.24), palm: v(-0.05, 1, -0.2), fingers: v(0.9, 0.05, -0.45), curl: 0.2, elbow: v(-0.1, -1, 0.6) };
/** Dlaň vzhůru před tělem, `up` od -1 do 1 je její výška. */
const weigh = (up: number): Arm => ({ wrist: v(0.2, -0.36 + 0.2 * up, -0.6), palm: v(-0.15, 1, 0.1), fingers: v(-0.05, 0.12, -1), curl: 0.2, elbow: v(0.35, -1, 0.5) });
/** Natažená ruka si říká o míč a dlaň ho přitahuje k sobě; je víc stranou, aby byla vidět i zezadu. */
const GIVE_OUT: Arm = { wrist: v(0.5, -0.06, -0.68), palm: v(-0.25, 1, 0.1), fingers: v(0.05, 0.05, -1), curl: 0.12, elbow: v(0.6, -1, 0.3) };
const GIVE_IN: Arm = { wrist: v(0.44, 0.02, -0.42), palm: v(-0.25, 0.25, 1), fingers: v(-0.25, 1, -0.05), curl: 0.6, elbow: v(0.7, -1, 0.2) };
/** Dlaně přitisknuté k sobě u tváře na straně střílející ruky; druhá ruka leží na tváři a je popsaná zrcadlově. */
const PILLOW: Arm = { wrist: v(1.95, -0.75, -0.3), palm: v(-1, 0, 0), fingers: v(-0.04, 0.95, 0.25), curl: 0, elbow: v(0.8, -1, -0.3), onHead: true };
const CHEEK: Arm = { ...PILLOW, wrist: v(-1.27, -0.75, -0.3), fingers: v(0.04, 0.95, 0.25), elbow: v(0.7, -0.8, -1) };
const hello = (tilt: number): Arm => ({ wrist: v(0.5 + 0.2 * tilt, 0.52, -0.3), palm: v(0, 0, -1), fingers: v(0.6 * tilt, 1, 0), curl: 0.08, elbow: v(0.8, -0.9, 0.1) });

const pose = (time: number, crouch: number, lean: number, nod: number, shake: number, shrug: number, right: Arm | null, left: Arm | null): Pose =>
  ({ time, crouch, lean, nod, shake, shrug, right, left });
/** První póza gesta je jeho nástup, do ní i z poslední se přechází plynule. */
const MOVES: Record<Move, Pose[]> = {
  fist: [
    pose(0.25, 0, -0.03, 0.05, 0, 0.1, FIST_UP, null),
    pose(0.42, 0.07, 0.1, -0.12, 0, 0, FIST_DOWN, null),
    pose(0.62, 0.02, 0, 0, 0, 0.08, FIST_UP, null),
    pose(0.8, 0.07, 0.1, -0.12, 0, 0, FIST_DOWN, null),
    pose(1.15, 0.05, 0.07, -0.05, 0, 0, FIST_DOWN, null),
  ],
  punch: [
    pose(0.22, 0.07, 0.08, -0.1, 0, 0, FIST_LOW, null),
    pose(0.42, -0.02, -0.07, 0.12, 0, 0.32, FIST_HIGH, null),
    pose(0.65, 0.02, -0.04, 0.08, 0, 0.26, FIST_HIGH, null),
    pose(0.85, -0.01, -0.07, 0.1, 0, 0.32, FIST_HIGH, null),
    pose(1.2, 0, -0.05, 0.08, 0, 0.28, FIST_HIGH, null),
  ],
  arms: [
    pose(0.35, -0.01, -0.08, 0.12, 0, 0.3, RAISED, RAISED),
    pose(0.6, 0.03, -0.04, 0.1, 0, 0.24, RAISED, RAISED),
    pose(0.8, -0.01, -0.08, 0.12, 0, 0.3, RAISED, RAISED),
    pose(1.3, 0, -0.06, 0.1, 0, 0.27, RAISED, RAISED),
  ],
  head: [
    pose(0.35, 0.02, 0.02, -0.2, 0, 0.12, ON_HEAD, ON_HEAD),
    pose(0.65, 0.04, 0.1, -0.55, 0.12, 0.12, ON_HEAD, ON_HEAD),
    pose(0.9, 0.04, 0.1, -0.58, -0.12, 0.12, ON_HEAD, ON_HEAD),
    pose(1.2, 0.03, 0.08, -0.5, 0, 0.12, ON_HEAD, ON_HEAD),
  ],
  shrug: [
    pose(0.3, 0, -0.03, 0.02, 0.06, 0.2, SPREAD, SPREAD),
    pose(0.55, 0.02, 0, -0.04, -0.08, 0.24, SPREAD, SPREAD),
    pose(1.05, 0.01, 0, 0, 0.05, 0.14, SPREAD, SPREAD),
  ],
  wave: [
    pose(0.28, 0, -0.02, 0, 0, 0.08, WAVE_UP, null),
    pose(0.48, 0.03, 0.08, -0.12, -0.2, 0, WAVE_DOWN, null),
    pose(0.85, 0.02, 0.05, -0.15, -0.28, 0, WAVE_DOWN, null),
  ],
  scold: [
    pose(0.24, 0.02, -0.04, 0.05, 0, 0.16, BLAME_IN, BLAME_IN),
    pose(0.42, 0.05, 0.14, -0.08, 0, 0.1, BLAME_OUT, BLAME_OUT),
    pose(0.62, 0.02, 0.06, 0, 0, 0.18, BLAME_IN, BLAME_IN),
    pose(0.8, 0.05, 0.15, -0.08, 0, 0.1, BLAME_OUT, BLAME_OUT),
    pose(1.25, 0.03, 0.11, -0.05, 0, 0.12, BLAME_OUT, BLAME_OUT),
  ],
  follow: [
    pose(0.35, 0, -0.04, 0.09, 0, 0, null, null),
    pose(0.8, -0.005, -0.05, 0.11, 0, 0, null, null),
  ],
  slap: [
    pose(0.28, 0, -0.03, 0.06, 0, 0.14, SLAP_UP, SLAP_UP),
    { ...pose(0.48, 0.11, 0.34, -0.3, 0, 0, THIGH, THIGH), hit: true },
    pose(0.58, 0.1, 0.33, -0.36, 0, 0, OFF_THIGH, OFF_THIGH),
    pose(0.72, 0.11, 0.35, -0.42, 0, 0, THIGH, THIGH),
    pose(1.15, 0.11, 0.35, -0.45, 0, 0, THIGH, THIGH),
  ],
  jordan: [
    pose(0.4, 0, -0.03, 0.02, -0.7, 0.3, JORDAN, JORDAN),
    pose(0.75, 0.01, -0.02, 0, -0.95, 0.34, JORDAN, JORDAN),
    pose(1, 0.01, -0.02, -0.04, -0.75, 0.3, JORDAN, JORDAN),
    pose(1.3, 0, -0.02, 0, -0.9, 0.32, JORDAN, JORDAN),
  ],
  no: [
    pose(0.24, 0.01, 0.03, -0.22, 0.7, 0, null, null),
    pose(0.52, 0.02, 0.04, -0.28, -0.7, 0, null, null),
    pose(0.8, 0.02, 0.04, -0.3, 0.6, 0, null, null),
    pose(1.06, 0.02, 0.04, -0.28, -0.4, 0, null, null),
    pose(1.28, 0.01, 0.03, -0.22, 0, 0, null, null),
  ],
  sixseven: [
    pose(0.28, 0.02, 0, 0.02, 0.05, 0.05, weigh(1), weigh(-1)),
    pose(0.48, 0.035, 0.01, 0, -0.05, 0.05, weigh(-1), weigh(1)),
    pose(0.68, 0.02, 0, 0.02, 0.05, 0.05, weigh(1), weigh(-1)),
    pose(0.88, 0.035, 0.01, 0, -0.05, 0.05, weigh(-1), weigh(1)),
    pose(1.08, 0.02, 0, 0.02, 0.05, 0.05, weigh(1), weigh(-1)),
    pose(1.28, 0.03, 0.01, 0, -0.05, 0.05, weigh(-0.6), weigh(0.6)),
  ],
  give: [
    pose(0.3, 0.01, 0.03, 0.03, 0, 0.06, GIVE_OUT, null),
    pose(0.5, 0.01, 0.02, 0.03, 0, 0.06, GIVE_IN, null),
    pose(0.7, 0.01, 0.03, 0.03, 0, 0.06, GIVE_OUT, null),
    pose(0.9, 0.01, 0.02, 0.03, 0, 0.06, GIVE_IN, null),
    pose(1.1, 0.01, 0.03, 0.03, 0, 0.06, GIVE_OUT, null),
    pose(1.3, 0.01, 0.02, 0.03, 0, 0.06, GIVE_IN, null),
  ],
  sleep: [
    { ...pose(0.42, 0.01, 0.01, -0.07, 0, 0.08, PILLOW, CHEEK), tilt: 0.48 },
    { ...pose(1.34, 0.01, 0.01, -0.08, 0, 0.08, PILLOW, CHEEK), tilt: 0.52 },
  ],
  hello: [
    pose(0.42, 0, -0.02, 0.05, 0, 0.12, hello(-0.5), null),
    pose(0.6, 0, -0.02, 0.06, 0, 0.14, hello(1), null),
    pose(0.78, 0, -0.02, 0.06, 0, 0.14, hello(-0.5), null),
    pose(0.96, 0, -0.02, 0.06, 0, 0.14, hello(1), null),
    pose(1.14, 0, -0.02, 0.05, 0, 0.12, hello(-0.3), null),
  ],
};
/** Návrat z gesta do volného postoje [s]. */
const RETURN = 0.45;

export const moveLength = (move: Move) => MOVES[move].at(-1)!.time + RETURN;

const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp = (x: number) => Math.min(1, Math.max(0, x));

/** Dvě sousední pózy, podíl druhé `t` a jak moc gesto přebírá vládu nad tělem `weight` (0 až 1). */
export function moveAt(move: Move, time: number): { from: Pose; to: Pose; t: number; weight: number } {
  const keys = MOVES[move];
  const [first, last] = [keys[0], keys.at(-1)!];
  const next = keys.findIndex((k) => k.time > time);
  const to = next < 0 ? last : keys[next];
  const from = next < 0 ? last : keys[Math.max(0, next - 1)];
  const x = to === from ? 0 : (time - from.time) / (to.time - from.time);
  const t = to.hit ? x * x : smooth(x);
  return { from, to, t, weight: smooth(clamp(time / first.time)) * (1 - smooth(clamp((time - last.time) / RETURN))) };
}
