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

const tmp = new Vector3();
const normal = new Vector3();
const arm = new Vector3();

/** Síťka z hmotných uzlů (position based dynamics); horní řada je pevně na obruči. */
export class Net {
  readonly pos: Vector3[] = [];
  readonly vel: Vector3[] = [];
  readonly links: Link[] = [];
  /** Tuhost uzlů: měkce drží klidovou rozteč sousedů v řadě, tedy zúžený tvar síťky. */
  private readonly spacers: Link[] = [];
  private readonly prev: Vector3[] = [];
  /** Klidové polohy závěsů na obruči. */
  private readonly anchors: Vector3[];
  readonly nodeMass: number;
  private readonly normalImpulse: number[] = [];
  /** Uklidněná síťka se nepočítá, dokud se k ní nepřiblíží míč. */
  private asleep = false;
  private quietSteps = 0;

  constructor() {
    const n = NET.strings;
    NET.radii.forEach((radius, row) => {
      for (let i = 0; i < n; i++) {
        const angle = ((i + (row % 2) / 2) / n) * Math.PI * 2;
        this.pos.push(new Vector3(Math.cos(angle) * radius, RIM.y - RIM.tube - row * NET.rowHeight, Math.sin(angle) * radius));
        this.prev.push(this.pos[this.pos.length - 1].clone());
        this.vel.push(new Vector3());
        this.normalImpulse.push(0);
      }
    });
    const link = (a: number, b: number): Link => ({ a, b, rest: this.pos[a].distanceTo(this.pos[b]) });
    for (let row = 1; row < NET.radii.length; row++) {
      for (let i = 0; i < n; i++) {
        const node = row * n + i;
        const other = row % 2 ? (i + 1) % n : (i + n - 1) % n;
        this.links.push(link((row - 1) * n + i, node), link((row - 1) * n + other, node));
        this.spacers.push(link(node, row * n + ((i + 1) % n)));
      }
    }
    this.anchors = this.pos.slice(0, n).map((p) => p.clone());
    this.nodeMass = NET.mass / (this.pos.length - n);
  }

  /** Posune síťku o DT a vymění hybnost s míčem; závěsy se pohybují s obručí. */
  step(ball: Ball, rim: Rim): void {
    const n = NET.strings;
    const bottom = RIM.y - NET.radii.length * NET.rowHeight * 1.4 - BALL.radius;
    const near = Math.hypot(ball.pos.x, ball.pos.z) < 0.6 && ball.pos.y > bottom && ball.pos.y < RIM.y + 0.2;
    if (near || !rim.still) this.asleep = false;
    if (this.asleep) return;

    for (let i = 0; i < n; i++) rim.rotate(this.pos[i].copy(this.anchors[i]));
    for (const s of this.spacers) this.applySpring(s);
    const damp = Math.exp(-NET.damping * DT);
    for (let i = n; i < this.pos.length; i++) {
      this.vel[i].y -= GRAVITY * DT;
      this.vel[i].multiplyScalar(damp);
      this.prev[i].copy(this.pos[i]);
      this.pos[i].addScaledVector(this.vel[i], DT);
      this.normalImpulse[i] = 0;
    }

    for (let k = 0; k < NET.iterations; k++) {
      for (const l of this.links) this.solveLink(l);
      if (near) {
        for (const l of this.links) this.collide(ball, l.a, l.b);
        for (let i = n; i < this.pos.length; i++) this.collide(ball, i, i);
      }
    }

    let fastest = 0;
    for (let i = n; i < this.pos.length; i++) {
      this.vel[i].subVectors(this.pos[i], this.prev[i]).divideScalar(DT);
      if (this.normalImpulse[i] > 0) this.applyFriction(ball, i);
      fastest = Math.max(fastest, this.vel[i].lengthSq());
    }
    this.quietSteps = !near && fastest < SLEEP_SPEED ** 2 ? this.quietSteps + 1 : 0;
    this.asleep = this.quietSteps > 200;
  }

  /** Pružina mezi sousedy v řadě; míč ji svou vahou roztáhne. */
  private applySpring(l: Link): void {
    tmp.subVectors(this.pos[l.b], this.pos[l.a]);
    const dist = tmp.length();
    tmp.multiplyScalar((NET.stiffness * (dist - l.rest) * DT) / (dist * this.nodeMass));
    this.vel[l.a].add(tmp);
    this.vel[l.b].sub(tmp);
  }

  private solveLink(l: Link): void {
    const wa = l.a < NET.strings ? 0 : 1;
    const wb = l.b < NET.strings ? 0 : 1;
    tmp.subVectors(this.pos[l.b], this.pos[l.a]);
    const dist = tmp.length();
    const error = dist - l.rest;
    if (error <= 0) return;
    tmp.multiplyScalar(error / (dist * (wa + wb)));
    this.pos[l.a].addScaledVector(tmp, wa);
    this.pos[l.b].addScaledVector(tmp, -wb);
  }

  /** Kontakt míče se středem úseku a–b (pro a === b s uzlem). */
  private collide(ball: Ball, a: number, b: number): void {
    const pa = this.pos[a];
    const pb = this.pos[b];
    normal.addVectors(pa, pb).multiplyScalar(0.5).sub(ball.pos);
    const min = BALL.radius + NET.twine;
    const d2 = normal.lengthSq();
    if (d2 >= min * min || d2 === 0) return;
    const dist = Math.sqrt(d2);
    normal.divideScalar(dist);
    const invNode = 1 / this.nodeMass;
    const wa = a < NET.strings ? 0 : invNode;
    const wb = b < NET.strings ? 0 : invNode;
    const single = a === b;
    const share = single ? 1 : 0.5;
    const nodeW = single ? wa : share * share * (wa + wb);
    const lambda = (min - dist) / (nodeW + 1 / BALL.mass);
    pa.addScaledVector(normal, lambda * share * wa);
    if (!single) pb.addScaledVector(normal, lambda * share * wb);
    ball.pos.addScaledVector(normal, -lambda / BALL.mass);
    ball.vel.addScaledVector(normal, -lambda / BALL.mass / DT);
    this.normalImpulse[a] += (lambda * share) / DT;
    if (!single) this.normalImpulse[b] += (lambda * share) / DT;
  }

  private applyFriction(ball: Ball, i: number): void {
    normal.subVectors(this.pos[i], ball.pos).normalize();
    arm.copy(normal).multiplyScalar(BALL.radius);
    const slip = tmp.crossVectors(ball.omega, arm).add(ball.vel).sub(this.vel[i]);
    slip.addScaledVector(normal, -slip.dot(normal));
    const speed = slip.length();
    if (speed < 1e-6) return;
    const w = 1 / this.nodeMass + 1 / BALL.mass + BALL.radius ** 2 / BALL_INERTIA;
    const impulse = Math.min(NET.friction * this.normalImpulse[i], speed / w);
    slip.multiplyScalar(impulse / speed);
    this.vel[i].addScaledVector(slip, 1 / this.nodeMass);
    ball.vel.addScaledVector(slip, -1 / BALL.mass);
    ball.omega.addScaledVector(arm.cross(slip), -1 / BALL_INERTIA);
  }
}
