import { Vector3 } from 'three';
import type { Difficulty, Spot } from './input';
import { GRAVITY } from './physics/constants';
import { solveSpeed, type Launch } from './physics/simulation';

/**
 * Střela z výskoku. Čísla vycházejí z měření hráčů (Okazaki a Rodacki 2012, Slegers a kol. 2021), viz docs/animace.md:
 * hluboký podřep, od zvednutí míče po vypuštění necelých 0,6 s, úhel kolem 50° a vypuštění u vrcholu výskoku.
 */
/** Nejhlubší podřep, míč nad čelem, odraz ze země a návrat do postoje [s od stisku]; poslední je rychlost odrazu [m/s]. */
export const JUMP = { dip: 0.25, set: 0.4, up: 0.5, end: 1.65, speed: 2.55 };
/** Natažení paže od rozhodnutí po vypuštění [s]. */
export const PUSH = 0.17;
const RISE = JUMP.speed / GRAVITY;
export const APEX = JUMP.up + RISE;
export const LANDING = APEX + RISE;
/** Déle se míč držet nedá, vypustit se musí ještě ve vzduchu. */
export const LAST_HOLD = LANDING - PUSH - 0.02;

/** Jak vysoko jsou chodidla nad zemí [m]. */
export function jumpHeight(time: number): number {
  const t = time - JUMP.up;
  return Math.max(0, JUMP.speed * t - 0.5 * GRAVITY * t * t);
}
/** Svislá rychlost těla [m/s]. */
export const jumpVelocity = (time: number) => (time > JUMP.up && time < LANDING ? JUMP.speed - GRAVITY * (time - JUMP.up) : 0);

/** Kdy míč opustí ruku, když hráč dokončí tah po `held` sekundách od stisku. */
export const releaseTime = (held: number) => Math.max(held, JUMP.set) + PUSH;
/** Kde ve výskoku se vypouští: 1 při odrazu, 0 na vrcholu, -1 při dopadu. */
export const timing = (time: number) => Math.min(1, Math.max(-1, (APEX - time) / RISE));

/** Rozsah načasování, který hod ještě nezkazí. Před vrcholem je volnější než v pádu. */
export const beatZone = (d: Difficulty, spot: Spot) => [spot.power[0] / d.jumpGain, spot.power[1] / d.jumpGain] as const;

/** O kolik se zvětší nepřesnost tahu při odrazu nebo dopadu; na vrcholu výskoku je tělo nejklidnější. */
const UNSTEADY = 2;
/** Uspěchaný hod přeletí nejvýš o tolik, aby náhodou nepadal do koše od desky, a o kolik víc chybí v pádu. */
const MAX_EXTRA = 0.022;
const FALL = 0.015;
/** Změna síly mimo správnou chvíli podle toho, kde ve výskoku se vypouští. */
const bodyPower = (beat: number, { jumpGain }: Difficulty) => (beat > 0 ? Math.min(jumpGain * beat, MAX_EXTRA) : jumpGain * beat - FALL * beat ** 2);

export interface JumpShot {
  from: Vector3;
  launch: Launch;
  timing: number;
  /** Celková odchylka síly od ideální. */
  power: number;
}
/**
 * Hod z výskoku podle tahu a načasování. Ve správné chvíli rozhoduje jen tah, aby zelený tah v zeleném úseku výskoku
 * vždycky padl; mimo ni si míč bere část svislé rychlosti těla: cestou nahoru letí dál, v pádu nedoletí. Výšku, ze které odlétá, hráč vyrovná sám.
 * Paže se začne natahovat, až když se hra o konci tahu dozví (`noticed`), načasování se posuzuje podle prstu (`held`).
 */
export function jumpShot(swipe: Launch, held: number, d: Difficulty, spot: Spot, noticed = held): JumpShot {
  const time = releaseTime(held);
  const beat = timing(time);
  const [low, high] = beatZone(d, spot);
  const good = beat >= low && beat <= high;
  const shake = good ? 1 : 1 + UNSTEADY * beat ** 2;
  const from = spot.release.clone();
  from.y += jumpHeight(releaseTime(noticed)) - jumpHeight(APEX);
  const power = (swipe.speed / spot.nominal - 1) * shake + (good ? 0 : bodyPower(beat, d));
  return {
    from,
    launch: { ...swipe, speed: solveSpeed(from, swipe.elevation, swipe.backspin, -0.01) * (1 + power), azimuth: swipe.azimuth * shake },
    timing: beat,
    power,
  };
}

/** Dílek ukazatele výskoku pro `held` [rad po směru hodin od spodku]: čtvrtina podřep, vrchol nahoře, pak pád. */
export function gauge(held: number): number {
  const crouch = JUMP.up - PUSH;
  return (Math.PI / 2) * (held < crouch ? Math.max(0, held) / crouch : 2 - timing(held + PUSH));
}

/** Klíče [čas, hodnota, sklon před klíčem, sklon za ním]; při odrazu a dopadu se sklon mění skokem, boky se přitom netrhnou. */
type Key = [time: number, value: number, before?: number, after?: number];
const KEYS = {
  crouch: [[0, 0.03], [JUMP.dip, 0.19], [JUMP.up, 0, -1.9, 0.03], [APEX, 0.006], [LANDING, 0.01, 0, 2.1], [LANDING + 0.18, 0.16], [JUMP.end, 0.03]],
  heel: [[0, 0], [0.3, 0.02], [JUMP.up, 0.92, 8, 0.6], [0.62, 0.96], [APEX + 0.06, 0.86], [LANDING, 0.55, -2.4, -6], [LANDING + 0.12, 0], [JUMP.end, 0]],
  lean: [[0, 0.06], [JUMP.dip, 0.22], [JUMP.up, 0.04], [APEX, 0.02], [LANDING, 0.07], [LANDING + 0.18, 0.16], [JUMP.end, 0.06]],
  head: [[0, 0.28], [JUMP.dip, 0.44], [JUMP.up, 0.34], [APEX, 0.3], [LANDING, 0.3], [LANDING + 0.18, 0.34], [JUMP.end, 0.28]],
} satisfies Record<string, Key[]>;

/** Pokrčení nohou [m], zvednutí pat, předklon a záklon hlavy [rad] v čase od stisku. */
export function jumpPose(time: number, part: keyof typeof KEYS): number {
  const keys: Key[] = KEYS[part];
  const next = keys.findIndex(([at]) => at > time);
  if (next < 1) return keys[next < 0 ? keys.length - 1 : 0][1];
  const [[t0, a, , out = 0], [t1, b, into = 0]] = [keys[next - 1], keys[next]].map(([at, value, before = 0, after = before]): Key => [at, value, before, after]);
  const span = t1 - t0;
  const t = (time - t0) / span;
  return a * (2 * t ** 3 - 3 * t ** 2 + 1) + out * span * (t ** 3 - 2 * t ** 2 + t) + b * (3 * t ** 2 - 2 * t ** 3) + into * span * (t ** 3 - t ** 2);
}
