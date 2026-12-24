import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, LatheGeometry, PlaneGeometry, Quaternion, SphereGeometry, TorusGeometry, Vector2, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BOOTH, HALL, MIDDLE, SCOREBOARD, SHELVES, SIDE_BOARD, TRIBUNE } from './physics/constants';
import { SILHOUETTES } from './silhouettes';

// Nehybná hala podle sportovní haly v Českém Brodě. Soubor popisuje jen tvar a odrazivost,
// protože ho používá i `tools/bake.mjs`, který předem spočítá osvětlení každého vrcholu.
// Po každé změně geometrie, barev nebo lamp je potřeba spustit `npm run bake`.

/** Lineární odrazivost pro výpočet světla; u oken je `emission` jejich vlastní jas. */
export const MATERIALS = {
  floor: { albedo: [0.45, 0.22, 0.1] },
  white: { albedo: [0.72, 0.71, 0.68] },
  plywood: { albedo: [0.52, 0.31, 0.13] },
  ceiling: { albedo: [0.66, 0.53, 0.37] },
  louver: { albedo: [0.5, 0.46, 0.38] },
  dark: { albedo: [0.05, 0.05, 0.05] },
  blue: { albedo: [0.015, 0.06, 0.25] },
  curtain: { albedo: [0.07, 0.1, 0.085] },
  door: { albedo: [0.33, 0.16, 0.06] },
  sliding: { albedo: [0.33, 0.38, 0.42] },
  deck: { albedo: [0.4, 0.1, 0.03] },
  seat: { albedo: [0.05, 0.07, 0.07] },
  board: { albedo: [0.75, 0.75, 0.73] },
  steel: { albedo: [0.5, 0.5, 0.5] },
  red: { albedo: [0.5, 0.02, 0.01] },
  window: { albedo: [0.6, 0.6, 0.6], emission: [1.1, 1.3, 1.5] },
} satisfies Record<string, { albedo: number[]; emission?: number[] }>;
export type HallMaterial = keyof typeof MATERIALS;

export interface Lamp {
  x: number;
  y: number;
  z: number;
  /** Délka trubic podél osy z. */
  length: number;
}
export const LAMPS: Lamp[] = [];
for (const x of [-4.62, 4.62]) {
  for (let z = HALL.backZ + 1.2; z < HALL.frontZ; z += 2.1) LAMPS.push({ x, y: HALL.height - 0.22, z, length: 1.5 });
}

export const PLYWOOD_TOP = 2.75;
export const WINDOW = { bottom: 4.5, height: 1.8 };
/** Šířka desky překližky v textuře [m]; spáry kreslí materiál na celých násobcích. */
export const PANEL = 1.25;
export const GALLERY = { right: 3.2, sill: 4.95, depth: 2.2 };

type Facing = '+z' | '-z' | '+x' | '-x';
/** Bod v soustavě plochy na zdi: vodorovně, svisle a od zdi. */
const onWall = ({ x, y, z, facing }: { x: number; y: number; z: number; facing: Facing }, u: number, v: number, w: number): number[] =>
  ({ '+z': [x + u, y + v, z + w], '-z': [x - u, y + v, z - w], '+x': [x + w, y + v, z - u], '-x': [x - w, y + v, z + u] })[facing];

const doorX = -6.3;
/** Dveře v protějším čele a posuvné dveře v levé stěně. */
const FAR_DOOR = -5.6;
const ENTRY = { z0: 11.5, z1: 12.4 };
/** Vývěsky vedle vchodu: poloha podél zdi a výška. */
const NOTICES = [[ENTRY.z1 + 0.5, 1.95], [ENTRY.z1 + 0.22, 1.95], [ENTRY.z1 + 0.36, 1.52]];
/** Zarámovaný dres vedle výsledkové tabule. */
const JERSEY = { x: HALL.left - 0.4, y: 3.72, z: 3.08, width: 0.76, height: 1.02, facing: '+x' as const };
/** Sloupové reproduktory pod závěsy: střed podél zdi. */
const SPEAKERS = [-1.6, 5.6, 9.6, 13.6, 17.6, 21.6];
const SPEAKER = { x: HALL.left - 0.4 + 0.07, y: 3.8, width: 0.22, height: 1, depth: 0.16 };
const FANS = [-2.7, 8.2];
// Stěna za tribunou podle fotky: nástěnka nad topením a koši, za pilířem hasicí přístroj a klimatizace.
const CORKBOARD = { x: HALL.right, y: 3.32, z: -0.15, width: 1.26, height: 0.9, facing: '-x' as const };
const RADIATOR = { x: HALL.right - 0.035, y: 2.22, z: 0, width: 1.9, height: 0.6, facing: '-x' as const };
const WASTE = [-1.95, -1.53];
const EXTINGUISHER = { x: HALL.right - 0.12, y: 2.95, z: 1.78 };
const AIRCON = { z0: 1.68, z1: 2.5, y: 4.12, height: 0.29, depth: 0.22 };
export type SignKind = 'exit' | 'notice' | 'jersey' | 'tactics' | 'speaker' | 'fan' | 'vent' | keyof typeof SILHOUETTES | 'plant' | 'anniversary' | 'dragons' | 'corkboard' | 'radiator' | 'waste' | 'fire' | 'label';
/** Cedule, vývěsky a další obrázky na zdech: střed a rozměr; obrázek jim dá scéna. */
export const SIGNS = ([
  { kind: 'exit', x: doorX, y: 2.56, z: HALL.backZ + 0.06, width: 0.3, height: 0.2 },
  { kind: 'exit', x: 9.2, y: 2.62, z: HALL.backZ + 0.06, width: 0.3, height: 0.2 },
  { kind: 'exit', x: FAR_DOOR, y: 2.56, z: HALL.frontZ - 0.06, width: 0.3, height: 0.2, facing: '-z' },
  { kind: 'exit', x: HALL.left + 0.03, y: 2.6, z: (ENTRY.z0 + ENTRY.z1) / 2, width: 0.3, height: 0.2, facing: '+x' },
  ...NOTICES.map(([z, y]) => ({ kind: 'notice' as const, x: HALL.left + 0.03, y, z, width: 0.25, height: 0.35, facing: '+x' as const })),
  { kind: 'jersey', ...JERSEY, x: JERSEY.x + 0.02 },
  { kind: 'tactics', x: HALL.left + 0.03, y: 1.5, z: 15.6, width: 1.5, height: 0.9, facing: '+x' },
  ...SPEAKERS.map((z) => ({ kind: 'speaker' as const, x: SPEAKER.x + SPEAKER.depth + 0.002, y: SPEAKER.y, z, width: SPEAKER.width - 0.03, height: SPEAKER.height - 0.03, facing: '+x' as const })),
  ...FANS.map((z) => ({ kind: 'fan' as const, x: HALL.left - 0.4 + 0.065, y: 6.575, z: z + 0.275, width: 0.47, height: 0.47, facing: '+x' as const })),
  ...SHELVES.flatMap(({ z0, z1 }) => [z0 + 1, z1 - 1].map((z) => ({ kind: 'vent' as const, x: HALL.left + 0.032, y: 0.17, z, width: 1.1, height: 0.13, facing: '+x' as const }))),
  { kind: 'anniversary', x: HALL.left - 0.37, y: 3.44, z: 16.85, width: 1.22, height: 1.3, facing: '+x' },
  { kind: 'dragons', x: HALL.left - 0.37, y: 3.44, z: 18.6, width: 1.3, height: 1.3, facing: '+x' },
  { kind: 'corkboard', ...CORKBOARD, x: HALL.right - 0.016 },
  { kind: 'radiator', ...RADIATOR, x: RADIATOR.x - 0.112 },
  { kind: 'waste', x: HALL.right - 0.038, y: 2.6, z: (WASTE[0] + WASTE[1]) / 2, width: 0.62, height: 0.16, facing: '-x' },
  { kind: 'fire', x: HALL.right - 0.004, y: 3.68, z: EXTINGUISHER.z, width: 0.16, height: 0.16, facing: '-x' },
  { kind: 'label', x: EXTINGUISHER.x - 0.082, y: EXTINGUISHER.y + 0.23, z: EXTINGUISHER.z, width: 0.085, height: 0.24, facing: '-x' },
  { kind: 'plant', x: -7.1, y: GALLERY.sill + 0.5, z: HALL.backZ - 0.8, width: 1.5, height: 1.1 },
  { kind: 'plant', x: -7.5, y: GALLERY.sill + 0.45, z: HALL.backZ - 1, width: 1.3, height: 1, facing: '+x' },
  { kind: 'plant', x: -5.9, y: GALLERY.sill + 0.3, z: HALL.backZ - 0.6, width: 0.8, height: 0.7 },
  ...([['badminton', -1.05], ['reach', 18.9], ['spike', 20.7]] as const).map(([kind, z]) => ({
    kind, x: HALL.left + 0.008, y: PLYWOOD_TOP / 2, z, width: (SILHOUETTES[kind].width / 512) * PLYWOOD_TOP, height: PLYWOOD_TOP, facing: '+x' as const,
  })),
  ...[-7.61, -7.32, -7.03].map((x) => ({ kind: 'notice' as const, x, y: 1.7, z: HALL.backZ + 0.06, width: 0.25, height: 0.35 })),
  ...[-2.6, -0.2, 0.9].map((x, i) => ({
    kind: 'notice' as const, x, y: GALLERY.sill + 0.95, z: HALL.backZ - GALLERY.depth + 0.01, width: i === 1 ? 0.6 : 0.42, height: 0.42,
  })),
] as { kind: SignKind; x: number; y: number; z: number; width: number; height: number; facing?: Facing }[])
  .map((s) => ({ facing: '+z' as Facing, ...s }));

/** Tabule: střed zadní strany na zdi a směr, kterým svítí. Na podélných zdech visí stejně jako ve skutečné hale. */
export const SCOREBOARDS: { x: number; y: number; z: number; facing: Facing }[] = [
  { x: SCOREBOARD.x, y: SCOREBOARD.y, z: HALL.backZ, facing: '+z' },
  { x: HALL.left - 0.4, y: 3.72, z: 1.7, facing: '+x' },
  { x: HALL.right, y: 3.62, z: 3.4, facing: '-x' },
];

/** Drátěné sítě: okna kabiny časoměřičů, klece tabulí a odpadkové koše. */
export const WIRES: { x: number; y: number; z: number; width: number; height: number; facing: Facing; dark?: boolean }[] = [];
const BINS = [ENTRY.z1 + 0.3, ENTRY.z1 + 0.74];
{
  const { z0, z1, depth } = BOOTH;
  WIRES.push({ x: HALL.left + depth - 0.06, y: 1.6, z: (z0 + z1) / 2, width: z1 - z0, height: 1, facing: '+x' });
  for (const z of [z0 + 0.03, z1 - 0.03]) WIRES.push({ x: HALL.left + depth / 2, y: 1.6, z, width: depth, height: 1, facing: '+z' });
  for (const s of SCOREBOARDS) {
    const [w, h, d] = [SCOREBOARD.width + 0.14, SCOREBOARD.height + 0.14, SCOREBOARD.depth - 0.01];
    const at = (u: number, v: number, out: number) => {
      const [x, y, z] = onWall(s, u, v, out);
      return { x, y, z };
    };
    WIRES.push({ ...at(0, 0, d), width: w, height: h, facing: s.facing, dark: true });
    for (const e of [-0.5, 0.5]) {
      WIRES.push({ ...at(e * w, 0, d / 2), width: d, height: h, facing: s.facing === '+z' ? '+x' : '+z', dark: true });
    }
  }
  // kabelový žebřík v rohu u galerie
  WIRES.push({ x: HALL.left + 0.12, y: (2.75 + HALL.height) / 2, z: HALL.backZ + 0.03, width: 0.12, height: HALL.height - 2.75, facing: '+z' });
  for (const z of WASTE) {
    for (const [dx, dz, facing] of [[0.41, 0, '-x'], [0.23, -0.18, '+z'], [0.23, 0.18, '+z']] as const) {
      WIRES.push({ x: HALL.right - dx, y: TRIBUNE.height + TRIBUNE.tier.height + 0.25, z: z + dz, width: 0.36, height: 0.5, facing });
    }
  }
  for (const z of BINS) {
    for (const [dx, dz, facing] of [[0.38, 0, '+x'], [0.19, -0.19, '+z'], [0.19, 0.19, '+z']] as const) {
      WIRES.push({ x: HALL.left + 0.02 + dx, y: 0.3, z: z + dz, width: 0.38, height: 0.6, facing });
    }
  }
}

export interface Occluder {
  min: number[];
  max: number[];
  material: HallMaterial;
}
export interface Hall {
  /** Jedna sloučená geometrie na materiál; atribut `probe` je bod, ve kterém se měří světlo. */
  parts: [HallMaterial, BufferGeometry][];
  occluders: Occluder[];
}

type Axis = 0 | 1 | 2;
/** Stěny kvádru, které mají být vidět: '-x', '+y'… */
type Face = `${'-' | '+'}${'x' | 'y' | 'z'}`;

export function buildHall(): Hall {
  const lists = new Map<HallMaterial, BufferGeometry[]>();
  const occluders: Occluder[] = [];
  let seed = 1;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  const add = (material: HallMaterial, geometry: BufferGeometry, lift = 0.02) => {
    const position = geometry.getAttribute('position');
    if (!geometry.getAttribute('probe')) {
      const normal = geometry.getAttribute('normal');
      const probe = new Float32Array(position.count * 3);
      for (let i = 0; i < position.count; i++) {
        probe[i * 3] = position.getX(i) + normal.getX(i) * lift;
        probe[i * 3 + 1] = position.getY(i) + normal.getY(i) * lift;
        probe[i * 3 + 2] = position.getZ(i) + normal.getZ(i) * lift;
      }
      geometry.setAttribute('probe', new BufferAttribute(probe, 3));
    }
    if (!lists.has(material)) lists.set(material, []);
    lists.get(material)!.push(geometry);
  };

  /** Jedna obdélníková stěna rozdělená na síť po `step` metrech, UV v metrech. */
  const face = (material: HallMaterial, min: number[], max: number[], f: Face, step: number, shift: number, panel?: number[]) => {
    const axis = 'xyz'.indexOf(f[1]) as Axis;
    const sign = f[0] === '+' ? 1 : -1;
    const u: Axis = axis === 0 ? 2 : 0;
    const v: Axis = axis === 1 ? 2 : 1;
    const size = [max[u] - min[u], max[v] - min[v]];
    const nu = Math.max(1, Math.round(size[0] / step));
    const nv = Math.max(1, Math.round(size[1] / step));
    const count = (nu + 1) * (nv + 1);
    const [position, normal, probe, uv] = [3, 3, 3, 2].map((n) => new Float32Array(count * n));
    const inset = [Math.min(0.06, size[0] / 4), Math.min(0.06, size[1] / 4)];
    let k = 0;
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++, k++) {
        const a = min[u] + (size[0] * i) / nu;
        const b = min[v] + (size[1] * j) / nv;
        const c = sign > 0 ? max[axis] : min[axis];
        position[k * 3 + u] = a;
        position[k * 3 + v] = b;
        position[k * 3 + axis] = c;
        probe[k * 3 + u] = Math.min(max[u] - inset[0], Math.max(min[u] + inset[0], a));
        probe[k * 3 + v] = Math.min(max[v] - inset[1], Math.max(min[v] + inset[1], b));
        probe[k * 3 + axis] = c + sign * 0.01;
        normal[k * 3 + axis] = sign;
        uv[k * 2] = panel ? (PANEL * (a - panel[0])) / (panel[1] - panel[0]) : a + shift;
        uv[k * 2 + 1] = b + shift * 1.7;
      }
    }
    // orientace trojúhelníků podle toho, kam ukazuje u × v
    const flip = (axis === 2 ? 1 : -1) * sign < 0;
    const index: number[] = [];
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const p = j * (nu + 1) + i;
        const q = p + nu + 1;
        if (flip) index.push(p, q, p + 1, p + 1, q, q + 1);
        else index.push(p, p + 1, q, p + 1, q + 1, q);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(position, 3));
    g.setAttribute('normal', new BufferAttribute(normal, 3));
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    g.setAttribute('probe', new BufferAttribute(probe, 3));
    g.setIndex(index);
    add(material, g);
  };

  /** Kvádr zadaný v soustavě plochy na zdi. */
  const mounted = (at: Parameters<typeof onWall>[0], material: HallMaterial, a: number[], b: number[]) => {
    const [p, q] = [onWall(at, a[0], a[1], a[2]), onWall(at, b[0], b[1], b[2])];
    box(material, [0, 1, 2].map((i) => Math.min(p[i], q[i])), [0, 1, 2].map((i) => Math.max(p[i], q[i])), ALL, 0.4);
  };

  const ALL: Face[] = ['-x', '+x', '-y', '+y', '-z', '+z'];
  const box = (material: HallMaterial, min: number[], max: number[], faces: Face[] = ALL, step = 0.3, panel?: number[]) => {
    const shift = material === 'plywood' || material === 'door' ? random() * 5 : 0;
    // protější polovina je daleko, stačí jí hrubší síť
    const size = min[2] > MIDDLE - 0.01 ? step * 1.7 : step;
    for (const f of faces) face(material, min, max, f, size, shift, panel);
    occluders.push({ min, max, material });
  };

  const cylinder = (material: HallMaterial, radius: number, from: number[], to: number[], sides = 8) => {
    const a = new Vector3(...from);
    const along = new Vector3(...to).sub(a);
    const g = new CylinderGeometry(radius, radius, along.length(), sides, 1);
    g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), along.clone().normalize()));
    g.translate(a.x + along.x / 2, a.y + along.y / 2, a.z + along.z / 2);
    add(material, g);
  };
  /** Dveřní klika na štítku a závěsy; `x` je osa kliky, křídlo se otvírá na opačné straně. */
  const handle = (x: number, y: number, z: number, hinge: number) => {
    box('steel', [x - 0.019, y - 0.15, z], [x + 0.019, y + 0.05, z + 0.007], ['-x', '+x', '+z']);
    for (const dy of [-0.15, 0.05]) cylinder('steel', 0.019, [x, y + dy, z], [x, y + dy, z + 0.007], 14);
    cylinder('steel', 0.0095, [x, y, z], [x, y, z + 0.055], 10);
    cylinder('steel', 0.0095, [x + 0.006, y, z + 0.05], [x - 0.11, y, z + 0.05], 10);
    cylinder('steel', 0.0095, [x - 0.106, y, z + 0.052], [x - 0.124, y, z + 0.028], 10);
    cylinder('dark', 0.007, [x, y - 0.09, z], [x, y - 0.09, z + 0.009]);
    for (const dy of [-0.8, 0.8]) cylinder('steel', 0.009, [hinge, y + dy - 0.05, z + 0.012], [hinge, y + dy + 0.05, z + 0.012]);
  };

  const { left, right, backZ, frontZ, height } = HALL;
  const T = 0.4;
  const fine = 0.16;

  // plášť: podlaha, strop a stěny jako tlusté kvádry, aby světlo nikudy neuniklo
  for (const [z0, z1] of [[backZ - GALLERY.depth - T, MIDDLE], [MIDDLE, frontZ + T]]) {
    box('floor', [left - T, -T, z0], [TRIBUNE.x, 0, z1], ['+y'], fine);
    box('ceiling', [left - 1, height, z0], [right + T, height + T, z1], ['-y'], 0.25);
    box('white', [left - T - T, 0, z0], [left - T, height, z1], ['+x'], fine);
    box('white', [right, 0, z0], [right + T, height, z1], ['-x'], 0.25);
  }
  box('white', [left - T, 0, frontZ], [right, height, frontZ + T], ['-z'], 0.5);
  // čelo s koši; vlevo nahoře je otevřená galerie
  box('white', [left - T, 0, backZ - T], [right, GALLERY.sill, backZ], ['+z', '+y'], fine);
  box('white', [GALLERY.right, GALLERY.sill, backZ - GALLERY.depth], [right, height, backZ], ['+z', '-x'], fine);
  const deep = backZ - GALLERY.depth;
  box('white', [left - T, 0, deep - T], [GALLERY.right, height, deep], ['+z'], 0.25);
  box('dark', [left - T, GALLERY.sill - 0.1, deep], [GALLERY.right, GALLERY.sill, backZ - T], ['+y'], 0.4);
  for (const [x, material] of [[-3.6, 'door'], [-1.3, 'door'], [1.9, 'dark']] as const) {
    box(material, [x - 0.45, GALLERY.sill, deep], [x + 0.45, 6.55, deep + 0.05], ['+z', '-x', '+x'], 0.25);
  }
  for (const x of [-3.6, -1.3]) handle(x + 0.36, GALLERY.sill + 1.02, deep + 0.05, x - 0.44);
  for (const x of [-4.4, 0.6]) {
    box('board', [x - 0.6, 6.55, deep], [x + 0.6, 6.85, deep + 0.05], ['+z', '-y'], 0.25);
    for (let y = 6.59; y < 6.84; y += 0.05) box('dark', [x - 0.55, y, deep + 0.05], [x + 0.55, y + 0.018, deep + 0.056], ['+z'], 0.4);
  }
  box('blue', [left - T, GALLERY.sill, backZ - 0.12], [GALLERY.right, GALLERY.sill + 0.04, backZ + 0.02], ['+y', '+z', '-y'], 0.25);

  // obložení březovou překližkou; desky na sebe navazují, tenkou tmavou spáru mezi nimi kreslí materiál,
  // jako geometrie by se v dálce a v odrazu na podlaze třpytila
  const panels = (from: number, to: number, place: (a: number, b: number) => void) => {
    const n = Math.max(1, Math.round((to - from) / PANEL));
    const w = (to - from) / n;
    for (let i = 0; i < n; i++) place(from + i * w, from + (i + 1) * w);
  };
  const doorTop = 2.1;
  panels(left, doorX - 0.5, (a, b) => box('plywood', [a, 0, backZ], [b, PLYWOOD_TOP, backZ + 0.035], ['+z', '+y'], fine, [a, b]));
  panels(doorX + 0.5, TRIBUNE.x, (a, b) => box('plywood', [a, 0, backZ], [b, PLYWOOD_TOP, backZ + 0.035], ['+z', '+y'], fine, [a, b]));
  box('plywood', [doorX - 0.5, doorTop + 0.05, backZ], [doorX + 0.5, PLYWOOD_TOP, backZ + 0.035], ['+z', '+y'], fine, [doorX - 0.5, doorX + 0.5]);
  box('door', [doorX - 0.44, 0, backZ], [doorX + 0.44, doorTop, backZ + 0.02], ['+z'], fine);
  for (const x of [doorX - 0.5, doorX + 0.44]) box('blue', [x, 0, backZ], [x + 0.06, doorTop + 0.05, backZ + 0.05], ['+z', '-x', '+x'], fine);
  box('blue', [doorX - 0.5, doorTop, backZ], [doorX + 0.5, doorTop + 0.05, backZ + 0.05], ['+z', '-y'], fine);
  handle(doorX + 0.36, 1.05, backZ + 0.02, doorX - 0.43);
  box('board', [doorX - 0.08, 1.62, backZ + 0.02], [doorX + 0.08, 1.67, backZ + 0.024]);
  // podlahová lišta a navíjení koše na horní hraně obložení
  box('curtain', [doorX + 0.5, 0, backZ + 0.035], [TRIBUNE.x, 0.07, backZ + 0.05], ['+z', '+y'], 0.3);
  box('curtain', [left, 0, backZ + 0.035], [doorX - 0.5, 0.07, backZ + 0.05], ['+z', '+y'], 0.3);
  box('blue', [-0.11, 2.79, backZ], [0.11, 2.95, backZ + 0.15]);
  box('dark', [-0.05, 2.7, backZ + 0.04], [0.05, 2.79, backZ + 0.12]);
  // dveře na galerii mají modré zárubně
  for (const x of [-3.6, -1.3]) {
    box('blue', [x - 0.49, GALLERY.sill, deep], [x + 0.49, 6.59, deep + 0.03], ['+z', '+y', '-x', '+x'], 0.4);
  }
  // nouzové osvětlení v ochranném rámu a společný rám vývěsek
  for (const at of [
    { x: doorX, y: 2.32, z: backZ + 0.035, facing: '+z' }, { x: 9.2, y: 2.4, z: backZ + 0.035, facing: '+z' },
    { x: FAR_DOOR, y: 2.32, z: frontZ - 0.035, facing: '-z' }, { x: left, y: 2.36, z: (ENTRY.z0 + ENTRY.z1) / 2, facing: '+x' },
  ] as const) {
    mounted(at, 'blue', [-0.22, -0.11, 0], [0.22, 0.11, 0.055]);
    mounted(at, 'board', [-0.19, -0.08, 0.055], [0.19, 0.08, 0.065]);
    for (const u of [-0.1, 0, 0.1]) mounted(at, 'blue', [u - 0.004, -0.08, 0.065], [u + 0.004, 0.08, 0.07]);
  }
  box('blue', [-7.77, 1.49, backZ + 0.035], [-6.87, 1.91, backZ + 0.055], ['+z', '-x', '+x', '+y', '-y']);

  // levá strana: předsazené obložení, pilíře, závěsy a výsledková tabule
  panels(backZ, frontZ, (a, b) => box('plywood', [left - 0.03, 0, a], [left, PLYWOOD_TOP, b], ['+x'], fine, [a, b]));
  box('plywood', [left - T, PLYWOOD_TOP - 0.03, backZ], [left, PLYWOOD_TOP, frontZ], ['+x', '+y'], fine);
  for (let z = backZ + 2.6; z < frontZ; z += 4) {
    box('white', [left - T, PLYWOOD_TOP, z], [left - 0.02, height, z + 0.4], ['+x', '-z', '+z'], fine);
    box('dark', [left - T, 4.5, z + 0.6], [left - T + 0.02, 6.15, z + 3.8], ['+x'], 0.5);
    curtain(left - T + 0.16, z + 0.6, z + 3.45);
    // napínací lanka závěsu
    for (const y of [4.47, 6.22]) cylinder('steel', 0.004, [left - T + 0.16, y, z + 0.4], [left - T + 0.16, y, Math.min(z + 4, frontZ)], 5);
  }
  // protější čelo: pilíře, dveře, modrý rám nad druhým košem a zavěšená hrazda
  const front = frontZ - 0.035;
  const farPanel = (a: number, b: number) => box('plywood', [a, 0, front], [b, PLYWOOD_TOP, frontZ], ['-z', '+y'], 0.4, [a, b]);
  panels(left, FAR_DOOR - 0.5, farPanel);
  panels(FAR_DOOR + 0.5, TRIBUNE.x, farPanel);
  box('plywood', [FAR_DOOR - 0.5, doorTop + 0.05, front], [FAR_DOOR + 0.5, PLYWOOD_TOP, frontZ], ['-z', '+y'], 0.3, [FAR_DOOR - 0.5, FAR_DOOR + 0.5]);
  const farDoor = { x: FAR_DOOR, y: 0, z: frontZ, facing: '-z' } as const;
  mounted(farDoor, 'door', [-0.44, 0, 0], [0.44, doorTop, 0.02]);
  for (const u of [-0.5, 0.44]) mounted(farDoor, 'blue', [u, 0, 0], [u + 0.06, doorTop + 0.05, 0.05]);
  mounted(farDoor, 'blue', [-0.5, doorTop, 0], [0.5, doorTop + 0.05, 0.05]);
  mounted(farDoor, 'steel', [0.34, 0.9, 0.02], [0.38, 1.12, 0.027]);
  mounted(farDoor, 'steel', [0.24, 1.04, 0.06], [0.37, 1.06, 0.075]);
  for (const [a, b] of [[left, FAR_DOOR - 0.5], [FAR_DOOR + 0.5, TRIBUNE.x]]) box('curtain', [a, 0, front - 0.015], [b, 0.07, front], ['-z', '+y'], 0.5);
  for (const x of [-2.4, 2.4]) {
    box('white', [x - 0.18, PLYWOOD_TOP, frontZ - 0.17], [x + 0.18, height, frontZ], ['-z', '-x', '+x'], 0.3);
    box('plywood', [x - 0.19, 0, frontZ - 0.18], [x + 0.19, PLYWOOD_TOP, front], ['-z', '-x', '+x', '+y'], 0.3, [x - 0.8, x + 0.8]);
  }
  for (const x of [-0.65, 0.6]) box('blue', [x, 2.9, frontZ - 0.06], [x + 0.05, 6.6, frontZ]);
  for (const y of [2.9, 6.55]) box('blue', [-0.65, y, frontZ - 0.06], [0.65, y + 0.05, frontZ]);
  box('blue', [-6.6, 5.4, frontZ - 0.55], [-3.3, 5.48, frontZ - 0.47], ALL, 0.6);
  for (const x of [-6.4, -4.95, -3.5]) {
    cylinder('dark', 0.008, [x, 5.48, frontZ - 0.51], [x, 6.3, frontZ]);
    box('dark', [x - 0.04, 6.22, frontZ - 0.02], [x + 0.04, 6.38, frontZ]);
  }
  for (const x of [-6.55, -3.35]) cylinder('blue', 0.015, [x, 5.42, frontZ - 0.51], [x, 4.8, frontZ]);
  // sloupky na síť opřené v rohu u tribuny
  for (let i = 0; i < 4; i++) cylinder('blue', 0.035, [7.2 + i * 0.2, 0, frontZ - 0.35], [7.2 + i * 0.2, 2.7 - (i % 2) * 0.15, frontZ - 0.2], 10);

  // kabina časoměřičů s okny v modrých rámech
  {
    const { z0, z1, depth, height: top } = BOOTH;
    const x1 = left + depth;
    for (const [y0, y1] of [[0, 1.1], [2.1, top]]) {
      panels(z0, z1, (a, b) => box('plywood', [x1 - 0.04, y0, a], [x1, y1, b], ['+x', '-x', '+y', '-y'], fine, [a, b]));
      for (const [a, b] of [[z0, z0 + 0.04], [z1 - 0.04, z1]]) box('plywood', [left, y0, a], [x1 - 0.04, y1, b], ['+z', '-z', '+y', '-y'], fine, [left - 0.3, x1]);
    }
    // pult u okna: počítač, ovládání tabule, siréna, papíry a pití
    box('board', [x1 - 0.5, 1.02, z0 + 0.04], [x1 - 0.06, 1.06, z1 - 0.04], ['+y', '-x'], 0.3);
    const desk = (material: HallMaterial, z: number, x: number, w: number, d: number, h: number) =>
      box(material, [x1 - x - d, 1.06, z - w / 2], [x1 - x, 1.06 + h, z + w / 2], ALL, 0.5);
    desk('dark', z0 + 1.1, 0.2, 0.52, 0.03, 0.42);
    desk('dark', z0 + 1.1, 0.16, 0.2, 0.16, 0.015);
    desk('dark', z0 + 1.75, 0.14, 0.36, 0.24, 0.09);
    desk('red', z0 + 1.75, 0.22, 0.05, 0.05, 0.11);
    desk('board', z0 + 2.35, 0.14, 0.21, 0.3, 0.03);
    desk('blue', z0 + 0.45, 0.16, 0.3, 0.22, 0.12);
    bottle('water', [x1 - 0.2, 1.06, z0 + 2.7]);
    // opěradla židlí
    for (const z of [0.6, 1.4, 2.3]) {
      box('dark', [left + 0.2, 0.92, z0 + z - 0.2], [left + 0.23, 1.3, z0 + z + 0.2], ALL, 0.4);
    }
    box('dark', [left, top - 0.05, z0 + 0.04], [x1 - 0.04, top - 0.03, z1 - 0.04], ['-y'], 0.4);
    box('plywood', [left, top - 0.03, z0], [x1, top, z1], ['+y'], 0.4);
    for (let i = 0; i <= 4; i++) {
      const z = z0 + ((z1 - z0 - 0.06) * i) / 4;
      box('blue', [x1 - 0.055, 1.1, z], [x1 + 0.005, 2.1, z + 0.06], ['-x', '+x', '-z', '+z']);
    }
    for (const y of [1.08, 2.06]) {
      box('blue', [x1 - 0.055, y, z0], [x1 + 0.005, y + 0.05, z1]);
      for (const z of [z0 - 0.005, z1 - 0.045]) box('blue', [left, y, z], [x1, y + 0.05, z + 0.05]);
    }
  }
  // vchod se zavřenými posuvnými dveřmi: dvě křídla se překrývají v kolejnici
  {
    const { z0, z1 } = ENTRY;
    box('dark', [left, 0, z0], [left + 0.006, doorTop, z1], ['+x'], 0.4);
    for (const z of [z0 - 0.06, z1]) box('blue', [left, 0, z], [left + 0.05, doorTop + 0.05, z + 0.06], ['+x', '-z', '+z']);
    box('blue', [left, doorTop, z0], [left + 0.05, doorTop + 0.05, z1], ['+x', '-y', '+y']);
    const middle = (z0 + z1) / 2;
    for (const [a, b, out, grip] of [[z0, middle + 0.03, 0.018, z0 + 0.07], [middle - 0.03, z1, 0.034, z1 - 0.07]]) {
      box('sliding', [left, 0.012, a], [left + out, doorTop - 0.03, b], ['+x', '-z', '+z'], fine);
      // zapuštěné madlo
      box('steel', [left + out, 0.95, grip - 0.022], [left + out + 0.003, 1.13, grip + 0.022], ['+x']);
      box('dark', [left + out + 0.003, 0.965, grip - 0.012], [left + out + 0.004, 1.115, grip + 0.012], ['+x']);
    }
    box('steel', [left, doorTop - 0.035, z0], [left + 0.045, doorTop, z1], ['+x', '-y'], 0.4);
    box('steel', [left, 0, z0], [left + 0.045, 0.008, z1], ['+x', '+y'], 0.4);
    // pytle v drátěných koších a rámy vývěsek
    for (const z of BINS) {
      cylinder('dark', 0.17, [left + 0.21, 0.02, z], [left + 0.21, 0.63, z], 14);
    }
    for (const [z, y] of NOTICES) box('blue', [left, y - 0.2, z - 0.14], [left + 0.025, y + 0.2, z + 0.14], ['+x', '+y', '-y', '-z', '+z'], 0.4);
  }
  // lavice podél zdi s policí a konzolami
  for (const { z0, z1, depth, height: top } of SHELVES) {
    box('plywood', [left, 0.95, z0], [left + 0.12, 1.0, z1], ['+x', '+y', '-y', '-z', '+z'], 0.3);
    box('door', [left, top - 0.035, z0], [left + depth, top, z1], ['+x', '+y', '-y', '-z', '+z'], 0.3);
    box('blue', [left + depth, top - 0.04, z0], [left + depth + 0.012, top + 0.002, z1], ['+x', '+y', '-y'], 0.5);
    for (let z = z0 + 0.3; z < z1; z += 0.9) {
      box('dark', [left, top - 0.075, z], [left + depth - 0.05, top - 0.035, z + 0.04]);
      cylinder('dark', 0.016, [left, top - 0.36, z + 0.02], [left + depth - 0.1, top - 0.06, z + 0.02], 6);
    }
    for (const z of [z0 + 1, z1 - 1]) box('steel', [left, 0.1, z - 0.56], [left + 0.03, 0.24, z + 0.56], ['+x', '+y', '-z', '+z'], 0.6);
    // u každé lavice jiné: velká voda a sportovní láhev, nebo jen termoska
    if (z0 < MIDDLE) bottle('thermos', [left + 0.06, 1, z0 + 2.9]);
    else {
      bottle('water', [left + 0.06, 1, z0 + 3.25]);
      bottle('sport', [left + 0.065, 1, z0 + 3.42]);
    }
    // ručník na lavici
    {
      const [z, w] = [1.5, 0.34];
      box('board', [left + 0.08, top, z0 + z], [left + 0.33, top + 0.035, z0 + z + w], ['+x', '+y', '-z', '+z'], 0.4);
      box('board', [left + 0.1, top + 0.035, z0 + z + 0.03], [left + 0.29, top + 0.06, z0 + z + w - 0.05], ['+x', '+y', '-z', '+z'], 0.4);
    }
  }
  // výsledkové tabule v ochranném rámu
  for (const s of SCOREBOARDS) {
    const place = (min: number[], max: number[]) => mounted(s, 'dark', min, max);
    const [w, h, d] = [SCOREBOARD.width / 2, SCOREBOARD.height / 2, SCOREBOARD.depth];
    place([-w, -h, 0], [w, h, 0.1]);
    // siréna
    place([-0.045, h + 0.02, 0.08], [0.045, h + 0.11, 0.16]);
    for (const e of [-1, 1]) {
      const [x, y] = [e * (w + 0.07), e * (h + 0.07)];
      place([-w - 0.08, y - 0.01, d - 0.02], [w + 0.08, y + 0.01, d]);
      place([x - 0.01, -h - 0.08, d - 0.02], [x + 0.01, h + 0.08, d]);
      for (const c of [-0.5, 0.5]) place([c * w - 0.008, y - 0.008, 0], [c * w + 0.008, y + 0.008, d - 0.02]);
    }
  }
  // reproduktory a ventilátory
  const wall = left - T;
  for (const z of SPEAKERS) {
    const { x, y, width, height: h, depth } = SPEAKER;
    box('board', [x, y - h / 2, z - width / 2], [x + depth, y + h / 2, z + width / 2]);
    for (const dy of [-0.36, 0.36]) box('dark', [wall, y + dy - 0.03, z - 0.05], [x, y + dy + 0.03, z + 0.05], ['-y', '+y', '-z', '+z']);
    // kabel vzhůru za závěs
    box('board', [wall, y + h / 2, z - 0.01], [wall + 0.012, 4.5, z + 0.01], ['+x', '-z', '+z'], 0.6);
  }
  for (const z of FANS) box('blue', [wall, 6.3, z], [wall + 0.06, 6.85, z + 0.55]);
  // dres v bílém rámu
  {
    const { width, height: h } = JERSEY;
    const [w1, h1] = [width / 2, h / 2];
    mounted(JERSEY, 'dark', [-w1, -h1, 0], [w1, h1, 0.018]);
    for (const e of [-1, 1]) {
      mounted(JERSEY, 'board', [e * w1 - 0.018, -h1 - 0.018, 0], [e * w1 + 0.018, h1 + 0.018, 0.035]);
      mounted(JERSEY, 'board', [-w1, e * h1 - 0.018, 0], [w1, e * h1 + 0.018, 0.035]);
    }
  }
  function bottle(kind: 'water' | 'sport' | 'thermos', at: number[]) {
    // obrys [poloměr, výška]: tělo a víčko
    const shapes: Record<typeof kind, [HallMaterial, number[][]][]> = {
      water: [
        ['sliding', [[0, 0], [0.04, 0], [0.043, 0.02], [0.04, 0.09], [0.043, 0.1], [0.043, 0.2], [0.034, 0.245], [0.014, 0.28], [0.014, 0.29]]],
        ['blue', [[0.0445, 0.11], [0.0445, 0.17]]],
        ['blue', [[0.017, 0.288], [0.017, 0.305], [0, 0.306]]],
      ],
      sport: [
        ['red', [[0, 0], [0.036, 0], [0.037, 0.07], [0.031, 0.095], [0.037, 0.12], [0.036, 0.155]]],
        ['dark', [[0.038, 0.153], [0.038, 0.17], [0.014, 0.185], [0.01, 0.21], [0, 0.211]]],
      ],
      thermos: [
        ['steel', [[0, 0], [0.036, 0], [0.036, 0.17], [0.031, 0.185]]],
        ['dark', [[0.033, 0.183], [0.032, 0.235], [0, 0.238]]],
      ],
    };
    for (const [material, outline] of shapes[kind]) {
      const g = new LatheGeometry(outline.map(([r, y]) => new Vector2(r, y)), 14);
      g.translate(at[0], at[1], at[2]);
      add(material, g);
    }
  }
  function curtain(x: number, z0: number, z1: number) {
    const g = new PlaneGeometry(z1 - z0, 1.75, 72, 6);
    g.rotateY(Math.PI / 2);
    g.translate(x, 5.35, (z0 + z1) / 2);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i);
      p.setX(i, x + 0.045 * Math.sin(z * 21 + Math.sin(z * 3.1) * 2) * (0.6 + (7 - p.getY(i)) * 0.25));
    }
    g.computeVertexNormals();
    add('curtain', g, 0.1);
    occluders.push({ min: [x - 0.02, 4.475, z0], max: [x + 0.02, 6.225, z1], material: 'curtain' });
  }

  // tribuna s modrým zábradlím a lavicemi
  panels(backZ, frontZ, (a, b) => box('plywood', [TRIBUNE.x, 0, a], [TRIBUNE.x + 0.04, TRIBUNE.height - 0.06, b], ['-x'], fine, [a, b]));
  box('deck', [TRIBUNE.x + 0.02, 0, backZ], [right, TRIBUNE.height - 0.06, frontZ], ['+y'], 0.4);
  box('blue', [TRIBUNE.x, TRIBUNE.height - 0.06, backZ], [TRIBUNE.x + 0.3, TRIBUNE.height, frontZ], ['-x', '+y', '+x'], fine);
  const rail = new CylinderGeometry(0.03, 0.03, frontZ - backZ, 10, 40);
  rail.rotateX(Math.PI / 2);
  rail.translate(TRIBUNE.x + 0.12, TRIBUNE.height + 0.85, (frontZ + backZ) / 2);
  add('blue', rail);
  for (let z = backZ + 0.4; z < frontZ; z += 1.25) {
    const post = new CylinderGeometry(0.022, 0.022, 0.85, 8, 4);
    post.translate(TRIBUNE.x + 0.12, TRIBUNE.height + 0.425, z);
    add('blue', post);
  }
  // druhá řada stojí na stupni
  const deckY = TRIBUNE.height - 0.06;
  const { tier } = TRIBUNE;
  box('deck', [tier.x, deckY, backZ], [right, TRIBUNE.height + tier.height, frontZ], ['-x', '+y'], 0.4);
  box('blue', [tier.x - 0.004, TRIBUNE.height + tier.height - 0.04, backZ], [tier.x + 0.04, TRIBUNE.height + tier.height + 0.004, frontZ], ['-x', '+y', '+x'], 0.5);
  for (let z = backZ + 1.2; z < frontZ - 1.6; z += 1.75) {
    bench(8.72, deckY, z);
    bench(9.95, TRIBUNE.height + tier.height, z);
  }
  // obložení za horní řadou
  panels(backZ, frontZ, (a, b) => box('plywood', [right - 0.035, TRIBUNE.height, a], [right, PLYWOOD_TOP, b], ['-x', '+y'], 0.3, [a, b]));

  /** Lavice podle fotek: tmavá protiskluzová překližka se světlou hranou a šrouby, modré nohy do V. */
  function bench(x: number, y: number, z: number) {
    const length = 1.5;
    box('plywood', [x, y + 0.42, z], [x + 0.36, y + 0.436, z + length]);
    box('seat', [x + 0.002, y + 0.436, z + 0.002], [x + 0.358, y + 0.445, z + length - 0.002]);
    // opěradlo se zaklání od hřiště
    for (const [material, dx, thick] of [['seat', -0.007, 0.008], ['door', 0.004, 0.014]] as const) {
      const g = new BoxGeometry(thick, 0.27, length, 1, 1, 5);
      const p = g.getAttribute('position');
      const uv = g.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setXY(i, z + p.getZ(i), p.getY(i));
      g.translate(dx, 0, 0);
      g.rotateZ(-0.22);
      g.translate(x + 0.43, y + 0.73, z + length / 2);
      add(material, g);
    }
    occluders.push({ min: [x + 0.42, y + 0.6, z], max: [x + 0.44, y + 0.86, z + length], material: 'seat' });
    for (const dz of [0.22, length - 0.22]) {
      cylinder('blue', 0.018, [x + 0.2, y, z + dz], [x + 0.05, y + 0.42, z + dz]);
      cylinder('blue', 0.018, [x + 0.24, y, z + dz], [x + 0.485, y + 0.8, z + dz]);
      box('blue', [x + 0.03, y + 0.4, z + dz - 0.015], [x + 0.34, y + 0.42, z + dz + 0.015], ['-x', '+x', '-y', '-z', '+z'], 0.5);
      box('blue', [x + 0.12, y, z + dz - 0.03], [x + 0.28, y + 0.01, z + dz + 0.03], ['-x', '+x', '+y', '-z', '+z'], 0.5);
      for (const dx of [0.09, 0.27]) cylinder('steel', 0.011, [x + dx, y + 0.445, z + dz], [x + dx, y + 0.448, z + dz]);
    }
  }
  for (const z of [0, 4.5, 9]) box('dark', [TRIBUNE.x - 0.005, 0.5, z], [TRIBUNE.x + 0.01, 0.75, z + 0.25], ['-x']);
  // okna se svislými žaluziemi v hlubokém ostění; žaluzie kreslí textura
  for (let z = backZ + 0.7; z < frontZ - 2; z += 4) {
    const [y0, y1, z1] = [WINDOW.bottom, WINDOW.bottom + WINDOW.height, z + 3.1];
    box('window', [right - 0.02, y0, z], [right, y1, z1], ['-x'], 0.4);
    box('white', [right - 0.12, PLYWOOD_TOP, z + 3.3], [right, height, z + 3.7], ['-x', '-z', '+z'], 0.3);
    for (const e of [z - 0.05, z1]) box('board', [right - 0.09, y0 - 0.05, e], [right, y1 + 0.05, e + 0.05], ['-x', '-z', '+z']);
    box('board', [right - 0.09, y1, z], [right, y1 + 0.05, z1], ['-x', '-y', '+y']);
    // nosič žaluzií a parapet
    box('board', [right - 0.12, y1 - 0.05, z], [right - 0.05, y1, z1], ['-x', '-y']);
    box('board', [right - 0.2, y0 - 0.05, z - 0.08], [right, y0, z1 + 0.08], ['-x', '+y', '-y', '-z', '+z']);
  }
  // desky plakátů
  for (const z of [16.85, 18.6]) box('board', [wall, 2.79, z - 0.6], [wall + 0.025, 4.09, z + 0.6], ALL, 0.4);
  // nástěnná klimatizace: dole se zaobluje ke zdi, lišta s potrubím vede k pilíři
  {
    const { z0, z1, y, height: h, depth } = AIRCON;
    const g = new BoxGeometry(depth, h, z1 - z0, 1, 8, 1);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const low = Math.max(0, 0.35 - (p.getY(i) / h + 0.5)) / 0.35;
      if (p.getX(i) < 0) p.setX(i, p.getX(i) + depth * 0.6 * low * low);
    }
    g.computeVertexNormals();
    g.translate(right - depth / 2, y, (z0 + z1) / 2);
    add('board', g);
    occluders.push({ min: [right - depth, y - h / 2, z0], max: [right, y + h / 2, z1], material: 'board' });
    box('dark', [right - depth * 0.62, y - h / 2 - 0.002, z0 + 0.05], [right - 0.05, y - h / 2 + 0.004, z1 - 0.05], ['-y', '-x'], 0.5);
    box('curtain', [right - depth - 0.001, y - h * 0.12, z0 + 0.01], [right - depth, y - h * 0.12 + 0.004, z1 - 0.01], ['-x'], 0.5);
    box('board', [right - 0.06, y - h / 2, 1.5], [right, y - h / 2 + 0.07, z0], ['-x', '+y', '-y']);
  }
  // přenosný koš zaparkovaný v rohu u tribuny
  {
    const [x, z] = [6.5, frontZ - 0.5];
    cylinder('dark', 0.03, [x, 0.1, z], [x, 2.55, z], 10);
    box('dark', [x - 0.3, 0, z - 0.3], [x + 0.3, 0.14, z + 0.2]);
    box('board', [x - 0.5, 2.3, z - 0.16], [x + 0.5, 2.98, z - 0.13]);
    for (const y of [2.3, 2.95]) box('dark', [x - 0.5, y, z - 0.165], [x + 0.5, y + 0.03, z - 0.125]);
    for (const dx of [-0.5, 0.47]) box('dark', [x + dx, 2.3, z - 0.165], [x + dx + 0.03, 2.98, z - 0.125]);
    const ring = new TorusGeometry(0.2, 0.01, 6, 24);
    ring.rotateX(Math.PI / 2);
    ring.translate(x, 2.42, z - 0.38);
    add('red', ring);
  }
  // hasicí přístroj za pilířem
  {
    const { x, y, z } = EXTINGUISHER;
    cylinder('red', 0.08, [x, y, z], [x, y + 0.4, z], 20);
    const dome = new SphereGeometry(0.08, 20, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    dome.scale(1, 0.75, 1);
    dome.translate(x, y + 0.4, z);
    add('red', dome);
    cylinder('dark', 0.082, [x, y - 0.02, z], [x, y + 0.02, z], 20);
    cylinder('steel', 0.022, [x, y + 0.45, z], [x, y + 0.5, z], 10);
    // páky, manometr a hadice s hubicí
    cylinder('dark', 0.011, [x, y + 0.5, z - 0.03], [x, y + 0.53, z + 0.12]);
    cylinder('red', 0.011, [x, y + 0.53, z - 0.03], [x, y + 0.59, z + 0.12]);
    cylinder('board', 0.018, [x - 0.02, y + 0.48, z], [x - 0.035, y + 0.48, z], 12);
    const hose = [[0, 0.48, -0.02], [-0.02, 0.47, -0.09], [-0.03, 0.4, -0.115], [-0.03, 0.2, -0.105], [-0.03, 0.1, -0.1]].map(([a, b, c]) => [x + a, y + b, z + c]);
    for (let i = 1; i < hose.length; i++) cylinder('dark', i === 4 ? 0.016 : 0.01, hose[i - 1], hose[i]);
    box('dark', [x, y + 0.25, z - 0.03], [right, y + 0.29, z + 0.03], ['+y', '-y', '-z', '+z']);
  }
  // korková nástěnka v hliníkovém rámu, pod ní topení a koše na tříděný odpad
  {
    const { width, height: h } = CORKBOARD;
    const [w1, h1] = [width / 2, h / 2];
    mounted(CORKBOARD, 'door', [-w1, -h1, 0], [w1, h1, 0.014]);
    for (const e of [-1, 1]) {
      mounted(CORKBOARD, 'board', [e * w1 - 0.012, -h1, 0], [e * w1 + 0.012, h1, 0.025]);
      mounted(CORKBOARD, 'board', [-w1, e * h1 - 0.012, 0], [w1, e * h1 + 0.012, 0.025]);
      for (const f of [-1, 1]) mounted(CORKBOARD, 'curtain', [e * w1 - 0.02, f * h1 - 0.02, 0], [e * w1 + 0.02, f * h1 + 0.02, 0.028]);
    }
    const r = RADIATOR;
    mounted(r, 'board', [-r.width / 2, -r.height / 2, 0.03], [r.width / 2, r.height / 2, 0.11]);
    const valve = onWall(r, r.width / 2, r.height / 2 - 0.05, 0.07);
    cylinder('steel', 0.012, valve, [valve[0], valve[1], valve[2] + 0.05]);
    cylinder('board', 0.022, [valve[0], valve[1], valve[2] + 0.05], [valve[0], valve[1], valve[2] + 0.11], 12);
    cylinder('board', 0.01, [valve[0], valve[1], valve[2] + 0.04], [valve[0], TRIBUNE.height + TRIBUNE.tier.height, valve[2] + 0.04]);
    for (const z of WASTE) cylinder('dark', 0.15, [right - 0.23, TRIBUNE.height + TRIBUNE.tier.height, z], [right - 0.23, TRIBUNE.height + TRIBUNE.tier.height + 0.52, z], 14);
  }
  panels(TRIBUNE.x, right, (a, b) => box('plywood', [a, TRIBUNE.height - 0.06, backZ], [b, PLYWOOD_TOP, backZ + 0.035], ['+z', '+y'], fine, [a, b]));
  box('dark', [8.7, TRIBUNE.height - 0.06, backZ + 0.02], [9.7, 2.25, backZ + 0.05], ['+z']);

  // strop: podélné pruhy souměrné podle osy hřiště; střídají se tmavé lišty a bílé rámy s mřížkou,
  // v krajních pruzích jsou místo mřížek hladké panely
  const pitch = 1.3;
  for (let column = -6; column <= 8; column++) {
    const x0 = Math.max(left - T, column * pitch - 0.59);
    const x1 = Math.min(right, column * pitch + 0.59);
    if (column % 2 === 0) {
      for (let z = backZ + 0.35; z < frontZ; z += 0.95) {
        box('dark', [x0, height - 0.04, z], [x1, height, z + 0.035], ['-x', '+x', '-y', '-z', '+z'], 0.6);
      }
      continue;
    }
    const smooth = Math.abs(column) >= 5;
    for (let z = backZ + 0.6; z < frontZ - 0.5; z += 1.9) {
      const [z1, y] = [z + 0.5, height - (smooth ? 0.06 : 0.11)];
      const e = 0.035;
      if (smooth) {
        box('board', [x0, y, z], [x1, height, z1], ['-x', '+x', '-y', '-z', '+z'], 0.3);
      } else {
        for (const [a0, a1, b0, b1] of [[x0, x1, z, z + e], [x0, x1, z1 - e, z1], [x0, x0 + e, z + e, z1 - e], [x1 - e, x1, z + e, z1 - e]]) {
          box('board', [a0, y, b0], [a1, height, b1], ['-x', '+x', '-y', '-z', '+z'], 0.4);
        }
        box('louver', [x0 + e, y + 0.015, z + e], [x1 - e, y + 0.03, z1 - e], ['-y'], 0.25);
      }
    }
  }
  for (const l of LAMPS) {
    const [z0, z1] = [l.z - l.length / 2 - 0.04, l.z + l.length / 2 + 0.04];
    box('board', [l.x - 0.09, l.y + 0.04, z0], [l.x + 0.09, l.y + 0.08, z1], ALL, 0.4);
    for (const z of [z0, z1 - 0.03]) box('board', [l.x - 0.09, l.y - 0.02, z], [l.x + 0.09, l.y + 0.04, z + 0.03]);
    for (const dz of [-0.45, 0.45]) box('dark', [l.x - 0.02, l.y + 0.08, l.z + dz], [l.x + 0.02, height, l.z + dz + 0.03], ['-x', '+x', '-z', '+z']);
  }
  box('blue', [-0.6, height - 0.16, backZ + 0.68], [0.6, height - 0.11, backZ + 0.73]);
  for (const x of [-0.5, 0.46]) box('blue', [x, height - 0.11, backZ + 0.68], [x + 0.04, height, backZ + 0.72], ['-x', '+x', '-z', '+z']);

  // vedlejší koše: bílá deska s černým okrajem na modré konzole
  const s = SIDE_BOARD;
  for (const x of [-s.x, s.x]) {
    const [x0, x1, y0, y1] = [x - s.width / 2, x + s.width / 2, s.bottom, s.bottom + s.height];
    box('board', [x0, y0, s.front - 0.04], [x1, y1, s.front], ALL, fine);
    const line = (a: number, b: number, c: number, d: number) => box('dark', [a, b, s.front], [c, d, s.front + 0.002], ['+z']);
    line(x0, y0, x1, y0 + 0.05);
    line(x0, y1 - 0.05, x1, y1);
    line(x0, y0 + 0.05, x0 + 0.05, y1 - 0.05);
    line(x1 - 0.05, y0 + 0.05, x1, y1 - 0.05);
    line(x - 0.295, y0 + 0.15, x + 0.295, y0 + 0.19);
    line(x - 0.295, y0 + 0.56, x + 0.295, y0 + 0.6);
    line(x - 0.295, y0 + 0.19, x - 0.255, y0 + 0.56);
    line(x + 0.255, y0 + 0.19, x + 0.295, y0 + 0.56);
    for (const dx of [-0.6, 0.55]) {
      box('blue', [x + dx, y0 + 0.2, HALL.backZ], [x + dx + 0.05, y0 + 0.25, s.front - 0.04], ['-x', '+x', '-y', '+y']);
      box('blue', [x + dx, y1 + 0.1, HALL.backZ], [x + dx + 0.05, y1 + 0.15, s.front - 0.04], ['-x', '+x', '-y', '+y', '+z']);
    }
    box('blue', [x - 0.6, y1 + 0.1, s.front - 0.09], [x + 0.6, y1 + 0.15, s.front - 0.04]);
  }

  const parts = [...lists].map(([material, list]): [HallMaterial, BufferGeometry] => [material, mergeGeometries(list)]);
  return { parts, occluders };
}

/** Rozbalí předpočítané světlo: měřítko (float32) a 3 × uint16 na vrchol, uložená je odmocnina. */
export function applyLight(parts: Hall['parts'], data: ArrayBuffer): void {
  const scale = new Float32Array(data, 0, 1)[0];
  const packed = new Uint16Array(data, 4);
  const total = parts.reduce((n, [, g]) => n + g.getAttribute('position').count, 0);
  if (packed.length !== total * 3) throw new Error('Osvětlení neodpovídá geometrii haly, spusťte `npm run bake`.');
  let offset = 0;
  for (const [, g] of parts) {
    const count = g.getAttribute('position').count * 3;
    const light = new Float32Array(count);
    for (let i = 0; i < count; i++) light[i] = (packed[offset + i] / 65535) ** 2 * scale;
    offset += count;
    g.setAttribute('light', new BufferAttribute(light, 3));
    g.deleteAttribute('probe');
  }
}
