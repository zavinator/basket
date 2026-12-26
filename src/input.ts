import { Vector3 } from 'three';
import { FREE_THROW_Z } from './physics/constants';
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
  /** O kolik je hod z výskoku silnější při odrazu a slabší při dopadu než na vrcholu; vyšší zužuje čas na vypuštění. */
  jumpGain: number;
  /** O kolik se smí minout síla kopu, která dává koš, a jaký podíl nepřesnosti kopu do strany zůstane. */
  kickWindow: number;
  kickWobble: number;
}
export const DIFFICULTIES: Record<Level, Difficulty> = {
  easy: { label: 'Lehká', powerGain: 0.12, aimGain: 0.22, limit: 400, jumpGain: 0.02, kickWindow: 0.07, kickWobble: 0.5 },
  medium: { label: 'Střední', powerGain: 0.16, aimGain: 0.42, limit: 260, jumpGain: 0.03, kickWindow: 0.03, kickWobble: 0.7 },
  hard: { label: 'Těžká', powerGain: 0.22, aimGain: 0.65, limit: 180, jumpGain: 0.045, kickWindow: 0.013, kickWobble: 1 },
};
// Zóny ukazatele (odchylka od jmenovité rychlosti a směru); shodu se simulací hlídá test.
/** Přímý koš; čistý je kolem nuly. */
export const POWER_ZONE = [-0.004, 0.012] as const;
/** Koš odrazem od desky. */
export const BANK_ZONE = [0.055, 0.08] as const;
/** Stranová odchylka hodu [rad]. */
export const AIM_ZONE = Math.PI / 180;

/** Odkud se střílí. Zóny jsou odchylky od jmenovité rychlosti a směru, stejně jako u trestného hodu. */
export interface Spot {
  /** O kolik dál od koše než při trestném hodu [m]. */
  depth: number;
  /** Bod, ve kterém míč opouští ruku; u hodu z výskoku na jeho vrcholu. */
  release: Vector3;
  elevation: number;
  nominal: number;
  power: readonly [number, number];
  bank: readonly [number, number];
  aim: number;
  /** Kolikrát jemněji než u trestného hodu se přenáší síla a směr tahu, aby na větší dálku nezbyl jen proužek. */
  finesse: { power: number; aim: number };
  /** Střílí se z výskoku. */
  jump: boolean;
}
export type SpotName = 'free' | 'three';
const THREE_RELEASE = new Vector3(0, 2.451, RELEASE.z + 6.75 - FREE_THROW_Z);
const THREE_ELEVATION = (50 * Math.PI) / 180;
export const SPOTS: Record<SpotName, Spot> = {
  free: {
    depth: 0, release: RELEASE, elevation: ELEVATION, nominal: NOMINAL_SPEED, power: POWER_ZONE, bank: BANK_ZONE, aim: AIM_ZONE,
    finesse: { power: 1, aim: 1 }, jump: false,
  },
  three: {
    depth: THREE_RELEASE.z - RELEASE.z, release: THREE_RELEASE, elevation: THREE_ELEVATION, nominal: solveSpeed(THREE_RELEASE, THREE_ELEVATION, BACKSPIN, -0.01),
    power: [-0.004, 0.01], bank: [0.038, 0.05], aim: (0.62 * Math.PI) / 180, finesse: { power: 0.875, aim: 0.62 }, jump: true,
  },
};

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
export function lengthFor(power: number, screenHeight: number, d: Difficulty, spot = SPOTS.free): number {
  return idealLength(screenHeight) * Math.exp(power / (d.powerGain * spot.finesse.power));
}

/** Převede tah na hod: délka je síla, směr je směr. Null, když nejde o tah nahoru. */
export function swipeToLaunch(start: Sample, end: Sample, screenHeight: number, d: Difficulty, spot = SPOTS.free): Launch | null {
  const dx = end.x - start.x;
  const dy = start.y - end.y;
  const length = Math.hypot(dx, dy);
  if (dy <= 0 || length < MIN_SWIPE_PX) return null;
  return {
    speed: spot.nominal * (1 + clamp(d.powerGain * spot.finesse.power * Math.log(length / idealLength(screenHeight)), POWER_LIMIT)),
    elevation: spot.elevation,
    azimuth: clamp(Math.atan2(dx, dy), AIM_LIMIT) * d.aimGain * spot.finesse.aim,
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
  /** Smí tady začít tah? Jinde se jen klepe na věci v hale. */
  aims(start: Sample): boolean;
  /** `late`: před jakou dobou se prst opravdu dotkl [s], na telefonu to hra zjistí se zpožděním. */
  onPress(samples: Sample[], aimed: boolean, late: number): void;
  /** Hod, který by vznikl, kdyby hráč pustil právě teď. */
  onMove(samples: Sample[], launch: Launch | null): void;
  /** `timedOut`: tah nestihl časový limit; `late`: před jakou dobou se prst opravdu zvedl [s]. */
  onShoot(launch: Launch, timedOut: boolean, late: number): void;
  onCancel(): void;
}

/** Než se začne táhnout, smí prst při výskoku ležet a trochu se posouvat; tah začíná tam, kde byl před touto dobou [ms]. */
const DWELL = 120;

/** Jak je událost stará [s]. */
const age = (e: PointerEvent) => Math.min(0.05, Math.max(0, (performance.now() - e.timeStamp) / 1000));

/** `cancel` rozdělaný tah zruší, `finish` ho ukončí, jako kdyby vypršel čas; `down` říká, že leží prst, kterým se hází. */
export function listenForSwipes(element: HTMLElement, difficulty: () => Difficulty, spot: () => Spot, handlers: SwipeHandlers): { cancel(): void; finish(): void; readonly down: boolean } {
  let pointer: number | null = null;
  let aimed = false;
  let samples: Sample[] = [];
  let times: number[] = [];
  let limit = 0;
  const add = (e: PointerEvent) => {
    samples.push({ x: e.clientX, y: e.clientY });
    times.push(e.timeStamp);
    if (!aimed || !spot().jump || limit) return;
    let old = 0;
    while (old < times.length - 1 && times[old + 1] < e.timeStamp - DWELL) old++;
    samples.splice(0, old);
    times.splice(0, old);
  };
  const preview = () => {
    const launch = swipeToLaunch(samples[0], samples[samples.length - 1], element.clientHeight, difficulty(), spot());
    return launch && { ...launch, sidespin: swipeSpin(samples, difficulty()) };
  };
  const finish = (timedOut: boolean, late = 0) => {
    pointer = null;
    clearTimeout(limit);
    limit = 0;
    const launch = aimed && preview();
    if (launch) handlers.onShoot(launch, timedOut, late);
    else handlers.onCancel();
  };

  element.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const aims = handlers.aims({ x: e.clientX, y: e.clientY });
    // prst opřený o displej jinde nesmí zablokovat ten, kterým se hází
    if (pointer !== null && (aimed || !aims)) return;
    pointer = e.pointerId;
    aimed = aims;
    element.setPointerCapture(pointer);
    samples = [];
    times = [];
    add(e);
    handlers.onPress(samples, aimed, age(e));
  });
  element.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pointer) return;
    add(e);
    if (!aimed) return;
    const launch = preview();
    if (launch && !limit) limit = window.setTimeout(finish, difficulty().limit, true);
    handlers.onMove(samples, launch);
  });
  element.addEventListener('pointerup', (e) => {
    if (e.pointerId !== pointer) return;
    add(e);
    finish(false, age(e));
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
  return { cancel, finish: () => pointer !== null && finish(true), get down() { return pointer !== null && aimed; } };
}
