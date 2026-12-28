/**
 * Krok síťky v AssemblyScriptu; překládá se příkazem `npm run sitka` do `src/physics/net.wasm`.
 * Počítá se tisíckrát za sekundu a v prohlížeči, který JavaScript nezrychluje (Pokročilá ochrana Androidu), by jinak zdržoval obraz.
 * Uzly jsou v plochých polích (x, y, z za sebou), odkazy na ně jsou posuny v bajtech.
 */
const MAX_NODES = 128;
const MAX_LINKS = 256;
const NODE = 24;

export const p: usize = memory.data(MAX_NODES * NODE, 8);
export const v: usize = memory.data(MAX_NODES * NODE, 8);
/** Poloha, rychlost a úhlová rychlost míče. */
export const ball: usize = memory.data(9 * 8, 8);
/** Provázky: pořadí obou konců a délka. */
export const linkEnds: usize = memory.data(MAX_LINKS * 8, 8);
export const linkRests: usize = memory.data(MAX_LINKS * 8, 8);
/** Tuhost mezi sousedy v řadě. */
export const spacerEnds: usize = memory.data(MAX_LINKS * 8, 8);
export const spacerRests: usize = memory.data(MAX_LINKS * 8, 8);

const prev: usize = memory.data(MAX_NODES * NODE, 8);
const pushes: usize = memory.data(MAX_NODES * 8, 8);
const touching: usize = memory.data((MAX_LINKS + MAX_NODES) * 8, 8);

let nodes = 0;
let links = 0;
let spacers = 0;
/** Kolik uzlů první řady drží obruč. */
let fixed = 0;
let iterations = 0;
let ballStep = 0.0;
let gravity = 0.0;
let stiffness = 0.0;
let friction = 0.0;
let nodeMass = 0.0;
let ballMass = 0.0;
let inertia = 0.0;
let radius = 0.0;
let twine = 0.0;
/** Dosah hledání kontaktů za povrch míče. */
let reach = 0.0;

export function setup(
  nodeCount: i32, linkCount: i32, spacerCount: i32, strings: i32, repeats: i32, dt: f64, g: f64, spring: f64, rub: f64,
  massOfNode: f64, massOfBall: f64, inertiaOfBall: f64, radiusOfBall: f64, radiusOfTwine: f64, margin: f64,
): void {
  // větší síťka by přepsala sousední pole
  if (nodeCount > MAX_NODES || linkCount > MAX_LINKS || spacerCount > MAX_LINKS) unreachable();
  nodes = nodeCount;
  links = linkCount;
  spacers = spacerCount;
  fixed = strings;
  iterations = repeats;
  ballStep = dt;
  gravity = g;
  stiffness = spring;
  friction = rub;
  nodeMass = massOfNode;
  ballMass = massOfBall;
  inertia = inertiaOfBall;
  radius = radiusOfBall;
  twine = radiusOfTwine;
  reach = margin;
}

// @ts-ignore: decorator
@inline function get(at: usize, axis: usize): f64 {
  return load<f64>(at + axis * 8);
}

// @ts-ignore: decorator
@inline function add(at: usize, x: f64, y: f64, z: f64): void {
  store<f64>(at, load<f64>(at) + x);
  store<f64>(at, load<f64>(at, 8) + y, 8);
  store<f64>(at, load<f64>(at, 16) + z, 16);
}

// @ts-ignore: decorator
@inline function end(list: usize, k: i32, side: usize): usize {
  return <usize>load<i32>(list + k * 8 + side * 4) * NODE;
}

/** Posune síťku o `dt`; `near`: míč je na dosah a vymění si s ní hybnost. Vrací čtverec rychlosti nejrychlejšího uzlu. */
export function step(dt: f64, damp: f64, near: bool): f64 {
  applySprings(dt);
  const first = fixed * NODE;
  const last = nodes * NODE;
  for (let i = first; i < last; i += NODE) {
    store<f64>(v + i, get(v + i, 0) * damp);
    store<f64>(v + i, (get(v + i, 1) - gravity * dt) * damp, 8);
    store<f64>(v + i, get(v + i, 2) * damp, 16);
    memory.copy(prev + i, p + i, NODE);
    add(p + i, get(v + i, 0) * dt, get(v + i, 1) * dt, get(v + i, 2) * dt);
  }
  let contacts = 0;
  if (near) {
    memory.fill(pushes, 0, nodes * 8);
    contacts = findContacts();
  }

  for (let k = 0; k < iterations; k++) {
    solveLinks();
    for (let c = 0; c < contacts; c++) contact(load<i32>(touching + c * 8), load<i32>(touching + c * 8, 4));
  }

  let fastest = 0.0;
  for (let n = fixed; n < nodes; n++) {
    const i = n * NODE;
    store<f64>(v + i, (get(p + i, 0) - get(prev + i, 0)) / dt);
    store<f64>(v + i, (get(p + i, 1) - get(prev + i, 1)) / dt, 8);
    store<f64>(v + i, (get(p + i, 2) - get(prev + i, 2)) / dt, 16);
    if (near && load<f64>(pushes + n * 8) > 0) applyFriction(i, load<f64>(pushes + n * 8));
    const x = get(v + i, 0);
    const y = get(v + i, 1);
    const z = get(v + i, 2);
    fastest = max(fastest, x * x + y * y + z * z);
  }
  return fastest;
}

/** Pružina mezi sousedy v řadě; míč ji svou vahou roztáhne. */
function applySprings(dt: f64): void {
  for (let k = 0; k < spacers; k++) {
    const i = end(spacerEnds, k, 0);
    const j = end(spacerEnds, k, 1);
    const x = get(p + j, 0) - get(p + i, 0);
    const y = get(p + j, 1) - get(p + i, 1);
    const z = get(p + j, 2) - get(p + i, 2);
    const dist = sqrt(x * x + y * y + z * z);
    const s = (stiffness * (dist - load<f64>(spacerRests + k * 8)) * dt) / (dist * nodeMass);
    add(v + i, x * s, y * s, z * s);
    add(v + j, -(x * s), -(y * s), -(z * s));
  }
}

/** Provázky se nenatahují, volně se ale mohou prověsit. */
function solveLinks(): void {
  const free = <usize>fixed * NODE;
  for (let k = 0; k < links; k++) {
    const i = end(linkEnds, k, 0);
    const j = end(linkEnds, k, 1);
    const rest = load<f64>(linkRests + k * 8);
    const x = get(p + j, 0) - get(p + i, 0);
    const y = get(p + j, 1) - get(p + i, 1);
    const z = get(p + j, 2) - get(p + i, 2);
    const d2 = x * x + y * y + z * z;
    if (d2 <= rest * rest) continue;
    const dist = sqrt(d2);
    const s = (dist - rest) / (i >= free ? dist * 2 : dist);
    if (i >= free) add(p + i, x * s, y * s, z * s);
    add(p + j, -(x * s), -(y * s), -(z * s));
  }
}

/** Najde středy provázků a uzly (a === b), kterých se míč může v tomto kroku dotknout. */
function findContacts(): i32 {
  let count = 0;
  for (let k = 0; k < links; k++) count = tryContact(load<i32>(linkEnds + k * 8), load<i32>(linkEnds + k * 8, 4), count);
  for (let n = fixed; n < nodes; n++) count = tryContact(n, n, count);
  return count;
}

function tryContact(a: i32, b: i32, count: i32): i32 {
  const i = p + a * NODE;
  const j = p + b * NODE;
  const x = (get(i, 0) + get(j, 0)) / 2 - get(ball, 0);
  const y = (get(i, 1) + get(j, 1)) / 2 - get(ball, 1);
  const z = (get(i, 2) + get(j, 2)) / 2 - get(ball, 2);
  const far = radius + reach;
  if (x * x + y * y + z * z >= far * far) return count;
  store<i32>(touching + count * 8, a);
  store<i32>(touching + count * 8, b, 4);
  return count + 1;
}

/** Kontakt míče se středem úseku a–b (pro a === b s uzlem). */
function contact(a: i32, b: i32): void {
  const i = p + a * NODE;
  const j = p + b * NODE;
  let x = (get(i, 0) + get(j, 0)) * 0.5 - get(ball, 0);
  let y = (get(i, 1) + get(j, 1)) * 0.5 - get(ball, 1);
  let z = (get(i, 2) + get(j, 2)) * 0.5 - get(ball, 2);
  const least = radius + twine;
  const d2 = x * x + y * y + z * z;
  if (d2 >= least * least || d2 == 0) return;
  const dist = sqrt(d2);
  x /= dist;
  y /= dist;
  z /= dist;
  const wa = a < fixed ? 0.0 : 1 / nodeMass;
  const wb = b < fixed ? 0.0 : 1 / nodeMass;
  const single = a == b;
  const share = single ? 1.0 : 0.5;
  const lambda = (least - dist) / ((single ? wa : share * share * (wa + wb)) + 1 / ballMass);
  push(i, a, x, y, z, lambda * share, wa);
  if (!single) push(j, b, x, y, z, lambda * share, wb);
  const s = lambda / ballMass;
  add(ball, -(x * s), -(y * s), -(z * s));
  add(ball + 24, -((x * s) / ballStep), -((y * s) / ballStep), -((z * s) / ballStep));
}

function push(at: usize, n: i32, x: f64, y: f64, z: f64, amount: f64, weight: f64): void {
  const s = amount * weight;
  add(at, x * s, y * s, z * s);
  store<f64>(pushes + n * 8, load<f64>(pushes + n * 8) + amount / ballStep);
}

/** Tření míče o uzel, na který míč tlačil. */
function applyFriction(i: usize, pushed: f64): void {
  let nx = get(p + i, 0) - get(ball, 0);
  let ny = get(p + i, 1) - get(ball, 1);
  let nz = get(p + i, 2) - get(ball, 2);
  const inverse = 1 / sqrt(nx * nx + ny * ny + nz * nz);
  nx *= inverse;
  ny *= inverse;
  nz *= inverse;
  const ax = nx * radius;
  const ay = ny * radius;
  const az = nz * radius;
  const wx = get(ball, 6);
  const wy = get(ball, 7);
  const wz = get(ball, 8);
  let x = wy * az - wz * ay + get(ball, 3) - get(v + i, 0);
  let y = wz * ax - wx * az + get(ball, 4) - get(v + i, 1);
  let z = wx * ay - wy * ax + get(ball, 5) - get(v + i, 2);
  const along = -(x * nx + y * ny + z * nz);
  x += nx * along;
  y += ny * along;
  z += nz * along;
  const speed = sqrt(x * x + y * y + z * z);
  if (speed < 1e-6) return;
  const w = 1 / nodeMass + 1 / ballMass + (radius * radius) / inertia;
  const s = min(friction * pushed, speed / w) / speed;
  x *= s;
  y *= s;
  z *= s;
  add(v + i, x / nodeMass, y / nodeMass, z / nodeMass);
  const byMass = -1 / ballMass;
  add(ball + 24, x * byMass, y * byMass, z * byMass);
  const byInertia = -1 / inertia;
  add(ball + 48, (ay * z - az * y) * byInertia, (az * x - ax * z) * byInertia, (ax * y - ay * x) * byInertia);
}
