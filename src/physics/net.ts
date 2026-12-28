import { Vector3 } from 'three';
import { BALL, BALL_INERTIA, DT, GRAVITY, NET, RIM } from './constants';
import wasmUrl from './net.wasm?url&inline';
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

/** Přeložený `tools/sitka/krok.ts`: co dělá, je popsané tam. */
interface Kernel {
  memory: WebAssembly.Memory;
  setup(...values: number[]): void;
  step(dt: number, damp: number, near: boolean): number;
  /** Začátky polí v paměti [bajty]. */
  p: WebAssembly.Global;
  v: WebAssembly.Global;
  ball: WebAssembly.Global;
  linkEnds: WebAssembly.Global;
  linkRests: WebAssembly.Global;
  spacerEnds: WebAssembly.Global;
  spacerRests: WebAssembly.Global;
}

/** Překládá se až s první síťkou, aby se případná chyba ohlásila hráči jako každá jiná při načítání. */
let compiled: WebAssembly.Module | null = null;

const toVectors = (flat: Float64Array): Vector3[] => Array.from({ length: flat.length / 3 }, (_, i) => new Vector3().fromArray(flat, i * 3));

/**
 * Síťka z hmotných uzlů (position based dynamics); horní řada je pevně na obruči.
 * Počítá se tisíckrát za sekundu, proto krok samotný běží ve WebAssembly (`tools/sitka/krok.ts`) a uzly jsou v jeho paměti (x, y, z za sebou).
 */
export class Net {
  readonly links: Link[] = [];
  readonly nodeMass: number;
  private readonly p: Float64Array;
  private readonly v: Float64Array;
  /** Míč, jak ho vidí výpočet: poloha, rychlost a úhlová rychlost. */
  private readonly ball: Float64Array;
  private readonly kernel: Kernel;
  /** Klidové polohy závěsů na obruči. */
  private readonly anchors: Vector3[];
  private skipped = 0;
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
    // tuhost uzlů: měkce drží klidovou rozteč sousedů v řadě, tedy zúžený tvar síťky
    const spacers: Link[] = [];
    for (let row = 1; row < NET.radii.length; row++) {
      for (let i = 0; i < n; i++) {
        const node = row * n + i;
        const other = row % 2 ? (i + 1) % n : (i + n - 1) % n;
        this.links.push(link((row - 1) * n + i, node), link((row - 1) * n + other, node));
        spacers.push(link(node, row * n + ((i + 1) % n)));
      }
    }
    this.anchors = nodes.slice(0, n);
    this.nodeMass = NET.mass / (nodes.length - n);

    compiled ??= new WebAssembly.Module(Uint8Array.from(atob(wasmUrl.split(',')[1]), (c) => c.charCodeAt(0)));
    this.kernel = new WebAssembly.Instance(compiled).exports as unknown as Kernel;
    const { memory: { buffer }, setup, linkEnds, linkRests, spacerEnds, spacerRests } = this.kernel;
    this.p = new Float64Array(buffer, this.kernel.p.value, nodes.length * 3);
    this.v = new Float64Array(buffer, this.kernel.v.value, nodes.length * 3);
    this.ball = new Float64Array(buffer, this.kernel.ball.value, 9);
    nodes.forEach((node, i) => node.toArray(this.p, i * 3));
    for (const [list, ends, rests] of [[this.links, linkEnds, linkRests], [spacers, spacerEnds, spacerRests]] as const) {
      new Int32Array(buffer, ends.value).set(list.flatMap(({ a, b }) => [a, b]));
      new Float64Array(buffer, rests.value).set(list.map((l) => l.rest));
    }
    setup(
      nodes.length, this.links.length, spacers.length, n, NET.iterations, DT, GRAVITY, NET.stiffness, NET.friction,
      this.nodeMass, BALL.mass, BALL_INERTIA, BALL.radius, NET.twine, REACH,
    );
  }

  get pos(): Vector3[] {
    return toVectors(this.p);
  }

  get vel(): Vector3[] {
    return toVectors(this.v);
  }

  /** Posune síťku o DT a vymění hybnost s míčem; závěsy se pohybují s obručí. */
  step(ball: Ball, rim: Rim): void {
    const bottom = RIM.y - NET.radii.length * NET.rowHeight * 1.4 - BALL.radius;
    const near = Math.hypot(ball.pos.x, ball.pos.z) < 0.45 && ball.pos.y > bottom && ball.pos.y < RIM.y + 0.2;
    if (near || !rim.still) this.asleep = false;
    if (this.asleep) return;
    if (!near && ++this.skipped < FREE_STEPS) return;
    const dt = near ? DT : DT * FREE_STEPS;
    this.skipped = 0;

    this.anchors.forEach((anchor, i) => rim.rotate(point.copy(anchor)).toArray(this.p, i * 3));
    const { pos, vel, omega } = ball;
    if (near) [pos, vel, omega].forEach((value, i) => value.toArray(this.ball, i * 3));
    const fastest = this.kernel.step(dt, Math.exp(-NET.damping * dt), near);
    if (near) [pos, vel, omega].forEach((value, i) => value.fromArray(this.ball, i * 3));
    this.quietSteps = !near && fastest < SLEEP_SPEED ** 2 ? this.quietSteps + 1 : 0;
    this.asleep = this.quietSteps > 200;
  }
}
