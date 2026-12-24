import { Vector3 } from 'three';
import { BOARD_Z, DT, RIM, RIM_FLEX } from './constants';

const omegaSq = (2 * Math.PI * RIM_FLEX.frequency) ** 2;
const damping = 2 * RIM_FLEX.dampingRatio * 2 * Math.PI * RIM_FLEX.frequency;
/** Prstenec otáčející se kolem osy v místě uchycení k desce. */
const INERTIA = RIM_FLEX.mass * (BOARD_Z ** 2 + RIM.radius ** 2 / 2);
const REST = 1e-5;

/** Pružně uložená obruč: jeden stupeň volnosti, náklon kolem uchycení k desce. */
export class Rim {
  /** Náklon [rad], kladný dolů. */
  angle = 0;
  rate = 0;

  get energy(): number {
    return 0.5 * INERTIA * (this.rate ** 2 + omegaSq * this.angle ** 2);
  }

  get still(): boolean {
    return this.angle === 0 && this.rate === 0;
  }

  step(): void {
    if (this.still) return;
    this.rate -= (omegaSq * this.angle + damping * this.rate) * DT;
    this.angle += this.rate * DT;
    if (this.energy < REST) this.angle = this.rate = 0;
  }

  /** Bod nebo směr otočený s obručí (`sign` -1 převádí zpět do klidové soustavy). */
  rotate(p: Vector3, sign: 1 | -1 = 1, direction = false): Vector3 {
    if (this.angle === 0) return p;
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle) * sign;
    const y = p.y - (direction ? 0 : RIM.y);
    const z = p.z - (direction ? 0 : BOARD_Z);
    p.y = y * c - z * s + (direction ? 0 : RIM.y);
    p.z = y * s + z * c + (direction ? 0 : BOARD_Z);
    return p;
  }

  /** Rychlost bodu obruče. */
  velocityAt(p: Vector3, out: Vector3): Vector3 {
    return out.set(0, -(p.z - BOARD_Z) * this.rate, (p.y - RIM.y) * this.rate);
  }

  /** Převrácená efektivní hmotnost v bodě `p` ve směru `dir`. */
  inverseMass(p: Vector3, dir: Vector3): number {
    return this.lever(p, dir) ** 2 / INERTIA;
  }

  applyImpulse(p: Vector3, impulse: Vector3): void {
    this.rate += this.lever(p, impulse) / INERTIA;
  }

  private lever(p: Vector3, dir: Vector3): number {
    return -(p.z - BOARD_Z) * dir.y + (p.y - RIM.y) * dir.z;
  }
}
