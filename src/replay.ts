import { Quaternion, Vector3 } from 'three';
import { RIM } from './physics/constants';
import type { ImpactKind, Simulation } from './physics/simulation';

/** Záznam se přehrává takto zpomaleně. */
export const SPEED = 0.3;
/** Kolik záznamu před příletem ke koši a po proletění síťkou se ukáže [s]. */
const BEFORE = 0.3;
const AFTER = 0.35;
/** Kop, který nedal koš, se ukáže s touto pravděpodobností. */
const KICK_CHANCE = 0.25;
/** Za jak dlouho po koši a po nárazu bez koše záběr kopu začne [s]. */
const KICK_SCORED = 0.5;
const KICK_MISSED = 1.2;
/** Zajímavý koš se ukáže nejdřív čtvrtý hod po minulém záznamu, obyčejný až po delší době bez záznamu. */
const PAUSE = 4;
const PAUSE_PLAIN = 11;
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
  /** Čas, kde přehrávání skončí. */
  private until = Infinity;
  /** O kolik dál od koše než při trestném hodu hráč stojí [m]. */
  depth = 0;
  /** Přehrává se nakopnutí, se kterým se hýbe i hráč. */
  kick = false;

  /** Začíná nový hod. */
  reset(): void {
    this.playing = null;
    this.frames = [];
    this.rimHits = 0;
    this.lastHit = -1;
    this.firstTouch = this.scoredAt = null;
    this.until = Infinity;
    this.kick = false;
  }

  impact(kind: ImpactKind, time: number): void {
    if (this.scoredAt !== null || (kind !== 'rim' && kind !== 'board')) return;
    this.firstTouch ??= time;
    if (kind === 'rim' && time - this.lastHit > SEPARATE) this.rimHits++;
    if (kind === 'rim') this.lastHit = time;
  }

  /** `time` je čas od vypuštění míče; před nakopnutím je záporný. */
  record(sim: Simulation, net: Vector3[], time = sim.time): void {
    if (sim.scored) this.scoredAt ??= sim.time;
    if (!this.enabled || (this.scoredAt !== null && time > this.scoredAt + AFTER)) return;
    // při napřažení hráč s míčem čeká
    if (time <= (this.frames.at(-1)?.time ?? -Infinity)) return;
    this.frames.push({ time, pos: sim.ball.pos.clone(), quat: sim.ball.quat.clone(), rim: sim.rim.angle, net });
  }

  /** Míč do koše dotancoval po obruči nebo se tam dokodrcal od desky; děje se to asi u každého osmého koše. */
  messy(sim: Simulation): boolean {
    const { firstTouch, scoredAt, rimHits } = this;
    return scoredAt !== null && (rimHits >= 3 || scoredAt - (firstTouch ?? scoredAt) > 0.7 || (sim.touchedBoard && rimHits >= 2));
  }

  /** Míč na obruči zatancoval, ale vypadl ven. */
  get spatOut(): boolean {
    return this.scoredAt === null && this.rimHits >= 3;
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

  /** Je už po kopu? Míč propadl košem, nebo se od něj odrazil a koš z toho nebyl. */
  kickOver(time: number): boolean {
    if (this.scoredAt !== null) return time > this.scoredAt + KICK_SCORED;
    return this.firstTouch !== null && time > this.firstTouch + KICK_MISSED;
  }

  /** Nakopnutí od nápřahu po náraz do koše: proměněné se ukáže vždy, jinak jen někdy. */
  startKick(): boolean {
    const last = this.scoredAt ?? this.firstTouch;
    if (!this.enabled || last === null || (this.scoredAt === null && Math.random() > KICK_CHANCE)) return false;
    this.kick = true;
    this.until = last + AFTER;
    this.clock = -BEFORE;
    this.advance(0);
    return this.playing !== null;
  }

  /** Posune přehrávání; po konci je `playing` null. */
  advance(dt: number): void {
    this.clock += dt * SPEED;
    const next = this.frames.findIndex((f) => f.time > this.clock);
    if (next < 1 || this.clock > this.until) {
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

  /** Kamera záznamu pomalu obchází koš; nakopnutý míč sleduje zdola od země. */
  camera(at: Vector3, look: Vector3, portrait: boolean): void {
    if (this.kick && this.playing) {
      // na výšku je záběr úzký, hráč s košem se do něj vejdou jen víc zezadu
      if (portrait) at.set(2.1, 0.5, 7.4 + this.depth);
      else at.set(2.9, 0.5, 5.3 + this.depth);
      look.set(0, 1.4, 2.8 + this.depth).lerp(this.playing.pos, 0.65);
      return;
    }
    const angle = 0.55 + this.clock * 0.12;
    at.set(Math.sin(angle) * 1.9, RIM.y + 0.75, Math.cos(angle) * 1.9);
    look.set(0, RIM.y - 0.1, 0);
  }
}
