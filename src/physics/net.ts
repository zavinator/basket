import { Vector3 } from 'three';
import { BALL, BALL_INERTIA, DT, GRAVITY, NET, RIM } from './constants';
import type { Rim } from './rim';
import type { Ball } from './simulation';

interface Link {
  a: number;
  b: number;
  rest: number;
}

const SLEEP_SPEED = 0.05;
/** Volně se houpající síťka se počítá po delších krocích, násobek DT. */
const FREE_STEPS = 2;
/** Dosah hledání kontaktů za povrch míče [m]; za jeden krok se nic neposune ani o polovinu. */
const REACH = 0.03;

const point = new Vector3();
const normal = new Vector3();
const arm = new Vector3();
const slip = new Vector3();

const toVectors = (flat: Float64Array): Vector3[] => Array.from({ length: flat.length / 3 }, (_, i) => new Vector3().fromArray(flat, i * 3));

/**
 * Síťka z hmotných uzlů (position based dynamics); horní řada je pevně na obruči.
 * Počítá se tisíckrát za sekundu, proto jsou uzly v plochých polích (x, y, z za sebou) a výpočet je rozepsaný.
 */
export class Net {
  readonly links: Link[] = [];
  readonly nodeMass: number;
  private readonly p: Float64Array;
  private readonly v: Float64Array;
  private readonly prev: Float64Array;
  /** Tuhost uzlů: měkce drží klidovou rozteč sousedů v řadě, tedy zúžený tvar síťky. */
  private readonly spacers: Link[] = [];
  /** Klidové polohy závěsů na obruči. */
  private readonly anchors: Vector3[];
  private readonly normalImpulse: Float64Array;
  /** `links` v plochých polích: pozice obou konců v `p` a délky. */
  private readonly ends: Int32Array;
  private readonly rests: Float64Array;
  private skipped = 0;
  private readonly contacts: Omit<Link, 'rest'>[];
  private touching: Omit<Link, 'rest'>[] = [];
  /** Uklidněná síťka se nepočítá, dokud se k ní nepřiblíží míč. */
  private asleep = false;
  private quietSteps = 0;

  constructor() {
    const n = NET.strings;
    const nodes: Vector3[] = [];
    NET.radii.forEach((radius, row) => {
      for (let i = 0; i < n; i++) {
        const angle = ((i + (row % 2) / 2) / n) * Math.PI * 2;
        nodes.push(new Vector3(Math.cos(angle) * radius, RIM.y - RIM.tube - row * NET.rowHeight, Math.sin(angle) * radius));
      }
    });
    const link = (a: number, b: number): Link => ({ a, b, rest: nodes[a].distanceTo(nodes[b]) });
    for (let row = 1; row < NET.radii.length; row++) {
      for (let i = 0; i < n; i++) {
        const node = row * n + i;
        const other = row % 2 ? (i + 1) % n : (i + n - 1) % n;
        this.links.push(link((row - 1) * n + i, node), link((row - 1) * n + other, node));
        this.spacers.push(link(node, row * n + ((i + 1) % n)));
      }
    }
    this.p = Float64Array.from(nodes.flatMap((node) => node.toArray()));
    this.prev = this.p.slice();
    this.v = new Float64Array(this.p.length);
    this.normalImpulse = new Float64Array(nodes.length);
    this.anchors = nodes.slice(0, n);
    this.contacts = [...this.links, ...nodes.map((_, i) => ({ a: i, b: i })).slice(n)];
    this.ends = Int32Array.from(this.links.flatMap(({ a, b }) => [a * 3, b * 3]));
    this.rests = Float64Array.from(this.links, (l) => l.rest);
    this.nodeMass = NET.mass / (nodes.length - n);
  }

  get pos(): Vector3[] {
    return toVectors(this.p);
  }

  get vel(): Vector3[] {
    return toVectors(this.v);
  }

  /** Posune síťku o DT a vymění hybnost s míčem; závěsy se pohybují s obručí. */
  step(ball: Ball, rim: Rim): void {
    const { p, v, prev, normalImpulse } = this;
    const n = NET.strings;
    const bottom = RIM.y - NET.radii.length * NET.rowHeight * 1.4 - BALL.radius;
    const near = Math.hypot(ball.pos.x, ball.pos.z) < 0.45 && ball.pos.y > bottom && ball.pos.y < RIM.y + 0.2;
    if (near || !rim.still) this.asleep = false;
    if (this.asleep) return;
    if (!near && ++this.skipped < FREE_STEPS) return;
    const dt = near ? DT : DT * FREE_STEPS;
    this.skipped = 0;

    for (let i = 0; i < n; i++) rim.rotate(point.copy(this.anchors[i])).toArray(p, i * 3);
    this.applySprings(dt);
    const damp = Math.exp(-NET.damping * dt);
    for (let i = n * 3; i < p.length; i += 3) {
      v[i] *= damp;
      v[i + 1] = (v[i + 1] - GRAVITY * dt) * damp;
      v[i + 2] *= damp;
      for (let c = i; c < i + 3; c++) {
        prev[c] = p[c];
        p[c] += v[c] * dt;
      }
    }
    normalImpulse.fill(0);
    if (near) this.findContacts(ball);

    for (let k = 0; k < NET.iterations; k++) {
      this.solveLinks();
      if (near) for (const { a, b } of this.touching) this.contact(ball, a, b);
    }

    let fastest = 0;
    for (let i = n; i < normalImpulse.length; i++) {
      const c = i * 3;
      v[c] = (p[c] - prev[c]) / dt;
      v[c + 1] = (p[c + 1] - prev[c + 1]) / dt;
      v[c + 2] = (p[c + 2] - prev[c + 2]) / dt;
      if (normalImpulse[i] > 0) this.applyFriction(ball, i);
      fastest = Math.max(fastest, v[c] ** 2 + v[c + 1] ** 2 + v[c + 2] ** 2);
    }
    this.quietSteps = !near && fastest < SLEEP_SPEED ** 2 ? this.quietSteps + 1 : 0;
    this.asleep = this.quietSteps > 200;
  }

  /** Pružina mezi sousedy v řadě; míč ji svou vahou roztáhne. */
  private applySprings(dt: number): void {
    const { p, v } = this;
    for (const { a, b, rest } of this.spacers) {
      const i = a * 3;
      const j = b * 3;
      const x = p[j] - p[i];
      const y = p[j + 1] - p[i + 1];
      const z = p[j + 2] - p[i + 2];
      const dist = Math.sqrt(x * x + y * y + z * z);
      const s = (NET.stiffness * (dist - rest) * dt) / (dist * this.nodeMass);
      v[i] += x * s;
      v[i + 1] += y * s;
      v[i + 2] += z * s;
      v[j] -= x * s;
      v[j + 1] -= y * s;
      v[j + 2] -= z * s;
    }
  }

  /** Provázky se nenatahují, volně se ale mohou prověsit. */
  private solveLinks(): void {
    const { p, ends, rests } = this;
    const fixed = NET.strings * 3;
    for (let k = 0; k < rests.length; k++) {
      const i = ends[k * 2];
      const j = ends[k * 2 + 1];
      const rest = rests[k];
      const x = p[j] - p[i];
      const y = p[j + 1] - p[i + 1];
      const z = p[j + 2] - p[i + 2];
      const d2 = x * x + y * y + z * z;
      if (d2 <= rest * rest) continue;
      const dist = Math.sqrt(d2);
      const free = i >= fixed;
      const s = (dist - rest) / (free ? dist * 2 : dist);
      if (free) {
        p[i] += x * s;
        p[i + 1] += y * s;
        p[i + 2] += z * s;
      }
      p[j] -= x * s;
      p[j + 1] -= y * s;
      p[j + 2] -= z * s;
    }
  }

  /** Středy provázků a uzly (a === b), kterých se míč může v tomto kroku dotknout. */
  private findContacts(ball: Ball): void {
    const { p } = this;
    const reach = (BALL.radius + REACH) ** 2;
    const { x, y, z } = ball.pos;
    this.touching = this.contacts.filter(({ a, b }) => {
      const i = a * 3;
      const j = b * 3;
      return ((p[i] + p[j]) / 2 - x) ** 2 + ((p[i + 1] + p[j + 1]) / 2 - y) ** 2 + ((p[i + 2] + p[j + 2]) / 2 - z) ** 2 < reach;
    });
  }

  /** Kontakt míče se středem úseku a–b (pro a === b s uzlem). */
  private contact(ball: Ball, a: number, b: number): void {
    const { p, normalImpulse } = this;
    const { pos, vel } = ball;
    const i = a * 3;
    const j = b * 3;
    let x = (p[i] + p[j]) * 0.5 - pos.x;
    let y = (p[i + 1] + p[j + 1]) * 0.5 - pos.y;
    let z = (p[i + 2] + p[j + 2]) * 0.5 - pos.z;
    const min = BALL.radius + NET.twine;
    const d2 = x * x + y * y + z * z;
    if (d2 >= min * min || d2 === 0) return;
    const dist = Math.sqrt(d2);
    x /= dist;
    y /= dist;
    z /= dist;
    const invNode = 1 / this.nodeMass;
    const wa = a < NET.strings ? 0 : invNode;
    const wb = b < NET.strings ? 0 : invNode;
    const single = a === b;
    const share = single ? 1 : 0.5;
    const lambda = (min - dist) / ((single ? wa : share * share * (wa + wb)) + 1 / BALL.mass);
    const sa = lambda * share * wa;
    p[i] += x * sa;
    p[i + 1] += y * sa;
    p[i + 2] += z * sa;
    normalImpulse[a] += (lambda * share) / DT;
    if (!single) {
      const sb = lambda * share * wb;
      p[j] += x * sb;
      p[j + 1] += y * sb;
      p[j + 2] += z * sb;
      normalImpulse[b] += (lambda * share) / DT;
    }
    const s = lambda / BALL.mass;
    pos.x -= x * s;
    pos.y -= y * s;
    pos.z -= z * s;
    vel.x -= (x * s) / DT;
    vel.y -= (y * s) / DT;
    vel.z -= (z * s) / DT;
  }

  private applyFriction(ball: Ball, i: number): void {
    const { v } = this;
    const c = i * 3;
    normal.fromArray(this.p, c).sub(ball.pos).normalize();
    arm.copy(normal).multiplyScalar(BALL.radius);
    slip.crossVectors(ball.omega, arm).add(ball.vel).sub(point.fromArray(v, c));
    slip.addScaledVector(normal, -slip.dot(normal));
    const speed = slip.length();
    if (speed < 1e-6) return;
    const w = 1 / this.nodeMass + 1 / BALL.mass + BALL.radius ** 2 / BALL_INERTIA;
    const impulse = Math.min(NET.friction * this.normalImpulse[i], speed / w);
    slip.multiplyScalar(impulse / speed);
    v[c] += slip.x / this.nodeMass;
    v[c + 1] += slip.y / this.nodeMass;
    v[c + 2] += slip.z / this.nodeMass;
    ball.vel.addScaledVector(slip, -1 / BALL.mass);
    ball.omega.addScaledVector(arm.cross(slip), -1 / BALL_INERTIA);
  }
}
