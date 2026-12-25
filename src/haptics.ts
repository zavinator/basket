import type { ImpactKind } from './physics/simulation';

/** Vibrace umí v prohlížeči jen Android. */
export const canVibrate = 'vibrate' in navigator && matchMedia('(pointer: coarse)').matches;

/** Ťuknutí při nárazu do obruče nebo desky, silnější náraz trvá déle. */
export function vibrateImpact(kind: ImpactKind, speed: number): void {
  if ((kind === 'rim' || kind === 'board') && speed > 0.8) navigator.vibrate(Math.min(35, 8 + 5 * speed));
}

/** Míč propadl síťkou. */
export function vibrateBasket(): void {
  navigator.vibrate([30, 40, 70]);
}
