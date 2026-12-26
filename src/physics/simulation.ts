import { Quaternion, Vector3 } from 'three';
import {
  AIR_DENSITY, BALL, BALL_INERTIA, BOXES, DT, FLOOR, GRAVITY, HALL, RIM, STEEL, WALL, type Box, type Surface,
} from './constants';
import { Net } from './net';
import { Rim } from './rim';

export interface Ball {
  pos: Vector3;
  vel: Vector3;
  omega: Vector3;
  quat: Quaternion;
}

export type ImpactKind = 'floor' | 'rim' | 'board' | 'wall';

export interface Launch {
  speed: number;
  /** Úhel nad vodorovnou rovinou [rad]. */
  elevation: number;
  /** Stranový úhel [rad], kladný doprava z pohledu střelce. */
  azimuth: number;
  /** Zpětná rotace [rad/s]. */
  backspin: number;
  /** Boční rotace kolem svislice [rad/s], kladná stáčí let doleva. */
  sidespin?: number;
}

const AREA = Math.PI * BALL.radius ** 2;
const DRAG = (0.5 * AIR_DENSITY * AREA * BALL.dragCoefficient) / BALL.mass;
const MAGNUS = (0.5 * AIR_DENSITY * AREA * BALL.magnusSlope * BALL.radius) / BALL.mass;
/** Pod touto rychlostí nárazu [m/s] se míč už neodráží. */
const REST_SPEED = 0.12;
const ROLLING_DECAY = 0.25;
/** Do tohoto součtu nárazů [m/s] míč obruč na cestě dovnitř jen lízne; při 3 m/s už propadne dřív než za desetinu vteřiny. */
const GRAZE = 3;

const acc = new Vector3();
const tmp = new Vector3();
const n = new Vector3();
const arm = new Vector3();
const local = new Vector3();
const point = new Vector3();
const surfaceVel = new Vector3();
const reaction = new Vector3();
const spin = new Quaternion();

export function launchVelocity(l: Launch, out = new Vector3()): Vector3 {
  const h = Math.cos(l.elevation) * l.speed;
  return out.set(Math.sin(l.azimuth) * h, Math.sin(l.elevation) * l.speed, -Math.cos(l.azimuth) * h);
}

/** Tíha, odpor vzduchu a Magnusova síla. */
export function acceleration(vel: Vector3, omega: Vector3, out: Vector3): Vector3 {
  out.crossVectors(omega, vel).multiplyScalar(MAGNUS);
  out.addScaledVector(vel, -DRAG * vel.length());
  out.y -= GRAVITY;
  return out;
}

/** Jak daleko od obou hran desky smí být střed míče, aby šlo o zásah do rohu [m]; míč pak roh skoro překryje. */
const CORNER = 0.15;

export class Simulation {
  readonly ball: Ball = { pos: new Vector3(), vel: new Vector3(), omega: new Vector3(), quat: new Quaternion() };
  readonly rim = new Rim();
  readonly net = new Net();
  time = 0;
  scored = false;
  floorHits = 0;
  touchedHoop = false;
  touchedBoard = false;
  touchedRim = false;
  /** První, čeho se míč dotkl, byla obruč na straně u střelce: hod byl krátký. */
  touchedFront = false;
  /** Míč trefil desku u některého z rohů. */
  touchedCorner = false;
  /** Míč trefil měřič 24 vteřin. */
  touchedClock = false;
  /** Součet rychlostí nárazů do koše [m/s]. */
  private knocks = 0;
  /** Míč šel rovnou dovnitř: desky se nedotkl a obruč nanejvýš líznul, takže se od ní viditelně neodrazil. */
  get clean(): boolean {
    return !this.touchedBoard && this.knocks <= GRAZE;
  }

  /** Zbývající čas přihrávky zpět střelci [s]. */
  passLeft = 0;
  /** Hlášení nárazu s rychlostí kolmo k povrchu [m/s]. */
  onImpact: ((kind: ImpactKind, speed: number) => void) | null = null;
  /** Míč prochází síťkou, nejvýš jednou za hod; rychlost míče [m/s]. */
  onNet: ((speed: number) => void) | null = null;
  private throughNet = false;
  private inHoop = false;
  private fromBelow = false;

  launch(position: Vector3, l: Launch): void {
    this.ball.pos.copy(position);
    launchVelocity(l, this.ball.vel);
    this.ball.omega.set(Math.cos(l.azimuth), 0, Math.sin(l.azimuth)).multiplyScalar(l.backspin);
    this.ball.omega.y = l.sidespin ?? 0;
    this.resetShot();
  }

  resetShot(): void {
    this.time = 0;
    this.floorHits = 0;
    this.passLeft = this.knocks = 0;
    this.scored = this.throughNet = this.touchedHoop = this.touchedBoard = this.touchedRim = this.touchedFront = this.touchedCorner = this.touchedClock = this.inHoop = this.fromBelow = false;
  }

  step(): void {
    const { pos, vel, omega, quat } = this.ball;
    const previousY = pos.y;
    this.time += DT;

    acceleration(vel, omega, acc);
    pos.addScaledVector(vel, DT).addScaledVector(acc, 0.5 * DT * DT);
    vel.addScaledVector(acc, DT);
    const w = omega.length();
    if (w > 1e-6) quat.premultiply(spin.setFromAxisAngle(tmp.copy(omega).divideScalar(w), w * DT)).normalize();

    this.settle();
    if (this.passLeft > 0) {
      this.passLeft -= DT;
      return;
    }
    this.collideRim();
    for (const b of BOXES) this.collideBox(b);
    this.collidePlanes();
    this.trackScore(previousY);
  }

  /**
   * Přihraje míč do bodu `target`: najde rychlost, se kterou tam volným letem doletí. Není součástí hodu,
   * jen vrací odskákaný míč, proto cestou nenaráží.
   */
  pass(target: Vector3): void {
    const { pos, vel, omega } = this.ball;
    const time = Math.min(1.35, Math.max(0.8, 0.65 + 0.07 * pos.distanceTo(target)));
    const steps = Math.round(time / DT);
    omega.multiplyScalar(0.5);
    const start = target.clone().sub(pos).divideScalar(time);
    start.y += (GRAVITY * time) / 2;
    for (let i = 0; i < 4; i++) {
      tmp.copy(pos);
      vel.copy(start);
      for (let k = 0; k < steps; k++) {
        acceleration(vel, omega, acc);
        tmp.addScaledVector(vel, DT).addScaledVector(acc, 0.5 * DT * DT);
        vel.addScaledVector(acc, DT);
      }
      start.addScaledVector(tmp.sub(target), -1 / time);
    }
    vel.copy(start);
    this.passLeft = steps * DT;
  }

  /** Dokmitání obruče a síťky (běží i tehdy, když míč drží střelec). */
  settle(): void {
    this.rim.step();
    this.net.step(this.ball, this.rim);
  }

  private collideRim(): void {
    // kontakt se hledá v soustavě spojené s obručí
    const pos = this.rim.rotate(local.copy(this.ball.pos), -1);
    const radial = Math.hypot(pos.x, pos.z);
    if (radial < 1e-9) return;
    n.set(pos.x - (pos.x / radial) * RIM.radius, pos.y - RIM.y, pos.z - (pos.z / radial) * RIM.radius);
    const dist = n.length();
    const depth = BALL.radius + RIM.tube - dist;
    if (depth <= 0) return;
    if (!this.touchedHoop) this.touchedFront = pos.z > RIM.radius * 0.7;
    this.touchedHoop = this.touchedRim = true;
    this.contact(this.rim.rotate(n.divideScalar(dist), 1, true), depth, STEEL, 'rim', this.rim);
  }

  private collideBox({ name, min, max, surface }: Box): void {
    const { pos } = this.ball;
    n.set(
      pos.x - Math.min(Math.max(pos.x, min[0]), max[0]),
      pos.y - Math.min(Math.max(pos.y, min[1]), max[1]),
      pos.z - Math.min(Math.max(pos.z, min[2]), max[2]),
    );
    const dist = n.length();
    if (dist >= BALL.radius || dist === 0) return;
    this.touchedHoop = true;
    if (name === 'board') {
      this.touchedBoard = true;
      const nearSide = Math.min(pos.x - min[0], max[0] - pos.x) < CORNER;
      if (nearSide && Math.min(pos.y - min[1], max[1] - pos.y) < CORNER) this.touchedCorner = true;
    }
    if (name === 'bracket') this.touchedRim = true;
    if (name === 'clock') this.touchedClock = true;
    this.contact(n.divideScalar(dist), BALL.radius - dist, surface, name === 'board' ? 'board' : name === 'bracket' ? 'rim' : 'wall');
  }

  private collidePlanes(): void {
    const { pos, omega } = this.ball;
    const r = BALL.radius;
    if (pos.y < r) {
      if (this.contact(n.set(0, 1, 0), r - pos.y, FLOOR, 'floor')) this.floorHits++;
      omega.multiplyScalar(1 - ROLLING_DECAY * DT);
    }
    if (pos.y > HALL.height - r) this.contact(n.set(0, -1, 0), pos.y - HALL.height + r, WALL, 'wall');
    if (pos.x < HALL.left + r) this.contact(n.set(1, 0, 0), HALL.left + r - pos.x, WALL, 'wall');
    if (pos.x > HALL.right - r) this.contact(n.set(-1, 0, 0), pos.x - HALL.right + r, WALL, 'wall');
    if (pos.z < HALL.backZ + r) this.contact(n.set(0, 0, 1), HALL.backZ + r - pos.z, WALL, 'wall');
    if (pos.z > HALL.frontZ - r) this.contact(n.set(0, 0, -1), pos.z - HALL.frontZ + r, WALL, 'wall');
  }

  /** Impulz s restitucí a Coulombovým třením. Vrací true, pokud se míč odrazil. */
  private contact(normal: Vector3, depth: number, s: Surface, kind: ImpactKind, rim?: Rim): boolean {
    const { pos, vel, omega } = this.ball;
    const inverseBall = 1 / BALL.mass;
    if (rim) {
      point.copy(pos).addScaledVector(normal, -BALL.radius);
      rim.velocityAt(point, surfaceVel);
    } else {
      surfaceVel.set(0, 0, 0);
    }
    const vn = vel.dot(normal) - surfaceVel.dot(normal);
    const bounces = vn < -REST_SPEED;
    if (bounces) this.onImpact?.(kind, -vn);
    if (bounces && kind !== 'floor') this.knocks -= vn;
    if (vn < 0) {
      const jn = -(1 + (bounces ? s.restitution : 0)) * vn / (inverseBall + (rim?.inverseMass(point, normal) ?? 0));
      arm.copy(normal).multiplyScalar(-BALL.radius);
      const slip = tmp.crossVectors(omega, arm).add(vel).sub(surfaceVel);
      slip.addScaledVector(normal, -slip.dot(normal));
      const speed = slip.length();
      vel.addScaledVector(normal, jn * inverseBall);
      rim?.applyImpulse(point, reaction.copy(normal).multiplyScalar(-jn));
      if (speed > 1e-9) {
        slip.divideScalar(speed);
        const stick = speed / (inverseBall + BALL.radius ** 2 / BALL_INERTIA + (rim?.inverseMass(point, slip) ?? 0));
        const jt = slip.multiplyScalar(-Math.min(s.friction * jn, stick));
        vel.addScaledVector(jt, inverseBall);
        rim?.applyImpulse(point, reaction.copy(jt).negate());
        omega.addScaledVector(arm.cross(jt), 1 / BALL_INERTIA);
      }
    }
    // odražený míč se z kontaktu dostane sám; opravuje se jen klidový kontakt
    if (!bounces && vn < REST_SPEED) pos.addScaledVector(normal, depth * 0.2);
    return bounces;
  }

  private trackScore(previousY: number): void {
    const { pos } = this.ball;
    const inside = Math.hypot(pos.x, pos.z) < RIM.radius;
    if (previousY > RIM.y && pos.y <= RIM.y) {
        if (inside) this.inHoop = true;
    } else if (previousY <= RIM.y && pos.y > RIM.y) {
      if (inside && !this.inHoop) this.fromBelow = true;
      this.inHoop = false;
    }
    // střed míče 8 cm pod obručí: míč se už opírá do síťky
    if (this.inHoop && !this.throughNet && pos.y < RIM.y - 0.08) {
      this.throughNet = true;
      this.onNet?.(this.ball.vel.length());
    }
    if (this.inHoop && !this.fromBelow && pos.y < RIM.y - 0.25) this.scored = true;
  }
}

/** Rychlost, při níž volný let klesne na úroveň obruče v zadaném `targetZ`. */
export function solveSpeed(from: Vector3, elevation: number, backspin: number, targetZ: number): number {
  const pos = new Vector3();
  const vel = new Vector3();
  const omega = new Vector3(backspin, 0, 0);
  const a = new Vector3();
  let low = 4;
  let high = 14;
  for (let i = 0; i < 40; i++) {
    const speed = (low + high) / 2;
    pos.copy(from);
    launchVelocity({ speed, elevation, azimuth: 0, backspin }, vel);
    while (vel.y > 0 || pos.y > RIM.y) {
      acceleration(vel, omega, a);
      pos.addScaledVector(vel, DT).addScaledVector(a, 0.5 * DT * DT);
      vel.addScaledVector(a, DT);
      if (pos.y < 0) break;
    }
    if (pos.y >= RIM.y - 0.05 && pos.z < targetZ) high = speed;
    else low = speed;
  }
  return (low + high) / 2;
}

/** Místo, kde volný let klesne na úroveň obruče. */
function landing(from: Vector3, l: Launch): Vector3 {
  const pos = from.clone();
  const vel = launchVelocity(l);
  const omega = new Vector3(Math.cos(l.azimuth) * l.backspin, l.sidespin ?? 0, Math.sin(l.azimuth) * l.backspin);
  const a = new Vector3();
  while (vel.y > 0 || pos.y > RIM.y) {
    acceleration(vel, omega, a);
    pos.addScaledVector(vel, DT).addScaledVector(a, 0.5 * DT * DT);
    vel.addScaledVector(a, DT);
  }
  return pos;
}

/** Hod s boční rotací letí obloukem; vypustí se stranou tak, aby dopadl tam, kam by letěl bez ní. */
export function bend(from: Vector3, l: Launch): Launch {
  if (!l.sidespin) return l;
  const goal = landing(from, { ...l, sidespin: 0 });
  const bent = { ...l };
  for (let i = 0; i < 5; i++) {
    const at = landing(from, bent);
    const range = from.z - goal.z;
    bent.azimuth += (goal.x - at.x) / range;
    bent.speed *= 1 + (0.5 * (at.z - goal.z)) / range;
  }
  return bent;
}
