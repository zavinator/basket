import { Vector3 } from 'three';

/** Gesta po hodu: zaťatá pěst, pěst zdvižená nad hlavu, ruce nad hlavou, hlava v dlaních, rozhozené ruce, mávnutí rukou. */
export type Move = 'fist' | 'punch' | 'arms' | 'head' | 'shrug' | 'wave';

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
}
interface Pose {
  time: number;
  /** Co se přičte k postoji: pokles boků [m], předklon, záklon hlavy, natočení hlavy a zvednutí ramen [rad]. */
  crouch: number;
  lean: number;
  nod: number;
  shake: number;
  shrug: number;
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
  const t = to === from ? 0 : smooth((time - from.time) / (to.time - from.time));
  return { from, to, t, weight: smooth(clamp(time / first.time)) * (1 - smooth(clamp((time - last.time) / RETURN))) };
}
