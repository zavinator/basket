import { Quaternion, Vector3 } from 'three';
import { RIM } from './physics/constants';
import type { ImpactKind, Simulation } from './physics/simulation';

/** Záznam se přehrává takto zpomaleně. */
const SPEED = 0.3;
/** Kolik záznamu před příletem ke koši a po proletění síťkou se ukáže [s]. */
const BEFORE = 0.3;
const AFTER = 0.35;
/** Zajímavý koš se ukáže nejdřív druhý hod po minulém záznamu, obyčejný až po delší době bez záznamu. */
const PAUSE = 2;
const PAUSE_PLAIN = 5;
/** Dva údery o obruč blíž u sebe než takto [s] jsou jedno drnčení. */
const SEPARATE = 0.07;

/** Průběh jednoho hodu, podle kterého se pozná zajímavý koš. */
export interface Story {
  rimHits: number;
  board: boolean;
  spin: boolean;
  /** Doba od prvního dotyku koše do proměnění [s]. */
  hang: number;
}

/** Zajímavý koš: míč se na obruči rozmýšlel, spadl tam přes desku i obruč, nebo letěl obloukem. */
export function isSpecial({ rimHits, board, spin, hang }: Story): boolean {
  return rimHits >= 3 || hang > 0.7 || (board && rimHits >= 1) || spin;
}

interface Frame {
  time: number;
  pos: Vector3;
  quat: Quaternion;
  rim: number;
  net: Vector3[];
}

/** Zapisuje let míče a zajímavý koš jednou za čas přehraje zpomaleně zblízka. */
export class Replay {
  enabled = true;
  /** Snímek, který se má právě ukázat; null, když se nic nepřehrává. */
  playing: Frame | null = null;
  private frames: Frame[] = [];
  private rimHits = 0;
  private lastHit = -1;
  private firstTouch: number | null = null;
  private scoredAt: number | null = null;
  private clock = 0;
  private sinceLast = 0;

  /** Začíná nový hod. */
  reset(): void {
    this.playing = null;
    this.frames = [];
    this.rimHits = 0;
    this.lastHit = -1;
    this.firstTouch = this.scoredAt = null;
  }

  impact(kind: ImpactKind, time: number): void {
    if (this.scoredAt !== null || (kind !== 'rim' && kind !== 'board')) return;
    this.firstTouch ??= time;
    if (kind === 'rim' && time - this.lastHit > SEPARATE) this.rimHits++;
    if (kind === 'rim') this.lastHit = time;
  }

  record(sim: Simulation, net: Vector3[]): void {
    if (sim.scored) this.scoredAt ??= sim.time;
    if (!this.enabled || (this.scoredAt !== null && sim.time > this.scoredAt + AFTER)) return;
    this.frames.push({ time: sim.time, pos: sim.ball.pos.clone(), quat: sim.ball.quat.clone(), rim: sim.rim.angle, net });
  }

  /** Volá se chvíli po vyhodnocení hodu; vrátí true, když se začne přehrávat. */
  start(sim: Simulation, spin: boolean): boolean {
    this.sinceLast++;
    const { firstTouch, scoredAt, rimHits } = this;
    if (!this.enabled || scoredAt === null) return false;
    const arrival = firstTouch ?? scoredAt - 0.1;
    const special = isSpecial({ rimHits, board: sim.touchedBoard, spin, hang: scoredAt - arrival });
    if (this.sinceLast < (special ? PAUSE : PAUSE_PLAIN)) return false;
    this.sinceLast = 0;
    this.clock = arrival - BEFORE;
    this.advance(0);
    return this.playing !== null;
  }

  /** Posune přehrávání; po konci je `playing` null. */
  advance(dt: number): void {
    this.clock += dt * SPEED;
    const next = this.frames.findIndex((f) => f.time > this.clock);
    if (next < 1) {
      this.playing = null;
      return;
    }
    const [a, b] = [this.frames[next - 1], this.frames[next]];
    const t = (this.clock - a.time) / (b.time - a.time);
    this.playing = {
      time: this.clock,
      pos: a.pos.clone().lerp(b.pos, t),
      quat: a.quat.clone().slerp(b.quat, t),
      rim: a.rim + (b.rim - a.rim) * t,
      net: a.net.map((p, i) => p.clone().lerp(b.net[i], t)),
    };
  }

  /** Kamera záznamu pomalu obchází koš. */
  camera(at: Vector3, look: Vector3): void {
    const angle = 0.55 + this.clock * 0.12;
    at.set(Math.sin(angle) * 1.9, RIM.y + 0.75, Math.cos(angle) * 1.9);
    look.set(0, RIM.y - 0.1, 0);
  }
}
