import { Vector3 } from 'three';
import { solveSpeed, type Launch } from './physics/simulation';

/** Bod, ve kterém míč opouští ruku střelce. */
export const RELEASE = new Vector3(0, 2.12, 4.1);
export const ELEVATION = (52 * Math.PI) / 180;
export const BACKSPIN = 3 * 2 * Math.PI;
/** Jmenovitý hod míří 1 cm za střed obruče, doprostřed rozsahu čistých košů. */
export const NOMINAL_SPEED = solveSpeed(RELEASE, ELEVATION, BACKSPIN, -0.01);

// --- Citlivost ovládání: jediné místo, kde se ladí obtížnost ---
/** Délka tahu pro jmenovitý hod, podíl výšky displeje. */
const IDEAL_LENGTH = 0.34;
export type Level = 'easy' | 'medium' | 'hard';
export interface Difficulty {
  label: string;
  /** Relativní změna rychlosti míče na jednotku ln(délka / ideální délka); vyšší zužuje zelený pás. */
  powerGain: number;
  /** Podíl odchylky směru tahu, který se přenese do směru hodu; vyšší zužuje dráhu. */
  aimGain: number;
  /** Hod je jeden rychlý pohyb: po této době od začátku tahu míč odletí sám [ms]. */
  limit: number;
  /** O kolik se smí minout síla kopu, která dává koš, a jaký podíl nepřesnosti kopu do strany zůstane. */
  kickWindow: number;
  kickWobble: number;
}
export const DIFFICULTIES: Record<Level, Difficulty> = {
  easy: { label: 'Lehká', powerGain: 0.12, aimGain: 0.22, limit: 400, kickWindow: 0.1, kickWobble: 0.25 },
  medium: { label: 'Střední', powerGain: 0.16, aimGain: 0.42, limit: 260, kickWindow: 0.04, kickWobble: 0.6 },
  hard: { label: 'Těžká', powerGain: 0.22, aimGain: 0.65, limit: 180, kickWindow: 0.013, kickWobble: 1 },
};
// Zóny ukazatele (odchylka od jmenovité rychlosti a směru); shodu se simulací hlídá test.
/** Přímý koš; čistý je kolem nuly. */
export const POWER_ZONE = [-0.004, 0.012] as const;
/** Koš odrazem od desky. */
export const BANK_ZONE = [0.055, 0.08] as const;
/** Stranová odchylka hodu [rad]. */
export const AIM_ZONE = Math.PI / 180;
const POWER_LIMIT = 0.2;
const AIM_LIMIT = 0.8;

/** Kratší pohyb není hod. */
const MIN_SWIPE_PX = 25;

export interface Sample {
  x: number;
  y: number;
}

export function idealLength(screenHeight: number): number {
  return screenHeight * IDEAL_LENGTH;
}

/** Délka tahu, která dá hod s odchylkou rychlosti `power`. */
export function lengthFor(power: number, screenHeight: number, d: Difficulty): number {
  return idealLength(screenHeight) * Math.exp(power / d.powerGain);
}

/** Převede tah na hod: délka je síla, směr je směr. Null, když nejde o tah nahoru. */
export function swipeToLaunch(start: Sample, end: Sample, screenHeight: number, d: Difficulty): Launch | null {
  const dx = end.x - start.x;
  const dy = start.y - end.y;
  const length = Math.hypot(dx, dy);
  if (dy <= 0 || length < MIN_SWIPE_PX) return null;
  return {
    speed: NOMINAL_SPEED * (1 + clamp(d.powerGain * Math.log(length / idealLength(screenHeight)), POWER_LIMIT)),
    elevation: ELEVATION,
    azimuth: clamp(Math.atan2(dx, dy), AIM_LIMIT) * d.aimGain,
    backspin: BACKSPIN,
  };
}

/** Prohnutí tahu (největší odchylka od spojnice konců, podíl délky), které dá největší boční rotaci. */
const FULL_BEND = 0.25;
const MAX_SIDESPIN = 6 * 2 * Math.PI;
/** Jako točený se hod počítá od poloviční rotace, kdy už míč viditelně zatáčí; menší oblouk má v prstu skoro každý tah. */
export const isSpun = (launch: Launch) => Math.abs(launch.sidespin ?? 0) >= MAX_SIDESPIN / 2;

/** Boční rotace z oblouku tahu [rad/s]: míč pak letí obloukem na stejnou stranu. Uvnitř kužele se tah bere jako rovný. */
export function swipeSpin(samples: Sample[], d: Difficulty): number {
  const start = samples[0];
  const end = samples[samples.length - 1];
  const [dx, dy] = [end.x - start.x, end.y - start.y];
  const length = Math.hypot(dx, dy);
  if (!length) return 0;
  let bow = 0;
  for (const s of samples) {
    const side = ((s.y - start.y) * dx - (s.x - start.x) * dy) / length ** 2;
    if (Math.abs(side) > Math.abs(bow)) bow = side;
  }
  const straight = Math.tan(AIM_ZONE / d.aimGain);
  const share = Math.min(1, Math.max(0, (Math.abs(bow) - straight) / (FULL_BEND - straight)));
  return Math.sign(bow) * share * MAX_SIDESPIN;
}

function clamp(value: number, limit: number): number {
  return Math.max(-limit, Math.min(limit, value));
}

export interface SwipeHandlers {
  onPress(samples: Sample[]): void;
  /** Hod, který by vznikl, kdyby hráč pustil právě teď. */
  onMove(samples: Sample[], launch: Launch | null): void;
  /** `timedOut`: tah nestihl časový limit. */
  onShoot(launch: Launch, timedOut: boolean): void;
  onCancel(): void;
}

/** Vrací funkci, která rozdělaný tah zruší. */
export function listenForSwipes(element: HTMLElement, difficulty: () => Difficulty, handlers: SwipeHandlers): () => void {
  let pointer: number | null = null;
  let samples: Sample[] = [];
  let limit = 0;
  const add = (e: PointerEvent) => samples.push({ x: e.clientX, y: e.clientY });
  const preview = () => {
    const launch = swipeToLaunch(samples[0], samples[samples.length - 1], element.clientHeight, difficulty());
    return launch && { ...launch, sidespin: swipeSpin(samples, difficulty()) };
  };
  const finish = (timedOut: boolean) => {
    pointer = null;
    clearTimeout(limit);
    limit = 0;
    const launch = preview();
    if (launch) handlers.onShoot(launch, timedOut);
    else handlers.onCancel();
  };

  element.addEventListener('pointerdown', (e) => {
    if (pointer !== null || e.button !== 0) return;
    pointer = e.pointerId;
    element.setPointerCapture(pointer);
    samples = [];
    add(e);
    handlers.onPress(samples);
  });
  element.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pointer) return;
    add(e);
    const launch = preview();
    if (launch && !limit) limit = window.setTimeout(finish, difficulty().limit, true);
    handlers.onMove(samples, launch);
  });
  element.addEventListener('pointerup', (e) => {
    if (e.pointerId !== pointer) return;
    add(e);
    finish(false);
  });
  const cancel = () => {
    if (pointer === null) return;
    pointer = null;
    clearTimeout(limit);
    limit = 0;
    handlers.onCancel();
  };
  element.addEventListener('pointercancel', (e) => {
    if (e.pointerId === pointer) cancel();
  });
  return cancel;
}
