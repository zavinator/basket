import type { ShotClock as Face } from './textures';

/** Co měřič 24 vteřin postupně ukáže: od kdy [s] a co, mezi číslicemi je zhasnutý. */
const SHOW: [number, string][] = [[0, '3'], [1, '2'], [2, '1'], [3, ''], [3.7, '24'], [5.5, '']];
const END = SHOW[SHOW.length - 1][0];

/** Měřič 24 vteřin nad košem: po klepnutí odpočítá a ukáže nových 24 vteřin; další klepnutí začne znovu. */
export class ShotClock {
  private time = END;

  constructor(private readonly face: Pick<Face, 'show'>) {}

  start(): void {
    this.time = 0;
    this.face.show(SHOW[0][1]);
  }

  /** Vrátí true ve chvíli, kdy naposledy zhasne. */
  update(dt: number): boolean {
    if (this.time >= END) return false;
    const before = this.time;
    this.time += dt;
    const now = SHOW.filter(([from]) => from <= this.time).pop()!;
    if (now[0] > before) this.face.show(now[1]);
    return this.time >= END;
  }
}
