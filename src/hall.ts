import { BufferAttribute, BufferGeometry, CylinderGeometry, PlaneGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HALL, SIDE_BOARD, TRIBUNE } from './physics/constants';

// Nehybná hala podle sportovní haly v Českém Brodě. Soubor popisuje jen tvar a odrazivost,
// protože ho používá i `tools/bake.mjs`, který předem spočítá osvětlení každého vrcholu.
// Po každé změně geometrie, barev nebo lamp je potřeba spustit `npm run bake`.

/** Lineární odrazivost pro výpočet světla; u oken je `emission` jejich vlastní jas. */
export const MATERIALS = {
  floor: { albedo: [0.45, 0.22, 0.1] },
  white: { albedo: [0.72, 0.71, 0.68] },
  plywood: { albedo: [0.52, 0.31, 0.13] },
  ceiling: { albedo: [0.5, 0.36, 0.22] },
  dark: { albedo: [0.05, 0.05, 0.05] },
  blue: { albedo: [0.015, 0.06, 0.25] },
  curtain: { albedo: [0.07, 0.1, 0.085] },
  door: { albedo: [0.33, 0.16, 0.06] },
  deck: { albedo: [0.4, 0.1, 0.03] },
  seat: { albedo: [0.05, 0.07, 0.07] },
  board: { albedo: [0.75, 0.75, 0.73] },
  green: { albedo: [0.01, 0.25, 0.08] },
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
for (const x of [-4.4, 4.4]) {
  for (let z = HALL.backZ + 1.2; z < HALL.frontZ; z += 2.1) LAMPS.push({ x, y: HALL.height - 0.28, z, length: 1.5 });
}

export const PLYWOOD_TOP = 2.75;
export const GALLERY = { right: 3.2, sill: 4.95, depth: 2.2 };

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
  const face = (material: HallMaterial, min: number[], max: number[], f: Face, step: number, shift: number) => {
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
        uv[k * 2] = a + shift;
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

  const ALL: Face[] = ['-x', '+x', '-y', '+y', '-z', '+z'];
  const box = (material: HallMaterial, min: number[], max: number[], faces: Face[] = ALL, step = 0.3) => {
    const shift = material === 'plywood' || material === 'door' ? random() * 5 : 0;
    for (const f of faces) face(material, min, max, f, step, shift);
    occluders.push({ min, max, material });
  };

  const { left, right, backZ, frontZ, height } = HALL;
  const T = 0.4;
  const fine = 0.16;

  // plášť: podlaha, strop a stěny jako tlusté kvádry, aby světlo nikudy neuniklo
  box('floor', [left - T, -T, backZ - T], [TRIBUNE.x, 0, frontZ + T], ['+y'], fine);
  box('ceiling', [left - 1, height, backZ - GALLERY.depth - T], [right + T, height + T, frontZ + T], ['-y'], 0.25);
  box('white', [left - T - T, 0, backZ - GALLERY.depth - T], [left - T, height, frontZ + T], ['+x'], fine);
  box('white', [right, 0, backZ - T], [right + T, height, frontZ + T], ['-x'], 0.25);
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
  for (const x of [-4.4, 0.6]) {
    box('board', [x - 0.6, 6.55, deep], [x + 0.6, 6.85, deep + 0.05], ['+z', '-y'], 0.25);
    for (let y = 6.59; y < 6.84; y += 0.05) box('dark', [x - 0.55, y, deep + 0.05], [x + 0.55, y + 0.018, deep + 0.056], ['+z'], 0.4);
  }
  box('blue', [left - T, GALLERY.sill, backZ - 0.12], [GALLERY.right, GALLERY.sill + 0.04, backZ + 0.02], ['+y', '+z', '-y'], 0.25);

  // obložení březovou překližkou, mezi deskami tmavá spára
  const panels = (from: number, to: number, place: (a: number, b: number) => void) => {
    const n = Math.round((to - from) / 1.25);
    const w = (to - from) / n;
    for (let i = 0; i < n; i++) place(from + i * w + 0.003, from + (i + 1) * w - 0.003);
  };
  const doorX = -6.3;
  const doorTop = 2.1;
  box('dark', [left, 0, backZ], [TRIBUNE.x, PLYWOOD_TOP - 0.01, backZ + 0.012], ['+z'], 0.5);
  panels(left, doorX - 0.5, (a, b) => box('plywood', [a, 0, backZ], [b, PLYWOOD_TOP, backZ + 0.035], ['+z', '+y'], fine));
  panels(doorX + 0.5, TRIBUNE.x, (a, b) => box('plywood', [a, 0, backZ], [b, PLYWOOD_TOP, backZ + 0.035], ['+z', '+y'], fine));
  box('plywood', [doorX - 0.5, doorTop + 0.05, backZ], [doorX + 0.5, PLYWOOD_TOP, backZ + 0.035], ['+z', '+y'], fine);
  box('door', [doorX - 0.44, 0, backZ], [doorX + 0.44, doorTop, backZ + 0.02], ['+z'], fine);
  for (const x of [doorX - 0.5, doorX + 0.44]) box('blue', [x, 0, backZ], [x + 0.06, doorTop + 0.05, backZ + 0.05], ['+z', '-x', '+x'], fine);
  box('blue', [doorX - 0.5, doorTop, backZ], [doorX + 0.5, doorTop + 0.05, backZ + 0.05], ['+z', '-y'], fine);
  box('dark', [doorX + 0.32, 1.02, backZ + 0.02], [doorX + 0.38, 1.12, backZ + 0.07]);
  // nouzové osvětlení, cedule východu a rámečky s řády
  box('green', [doorX - 0.16, 2.45, backZ + 0.035], [doorX + 0.16, 2.61, backZ + 0.05], ['+z']);
  box('board', [doorX - 0.2, 2.24, backZ + 0.035], [doorX + 0.2, 2.4, backZ + 0.12]);
  for (const x of [-7.75, -7.42, -7.09]) {
    box('blue', [x, 1.5, backZ + 0.035], [x + 0.29, 1.88, backZ + 0.05], ['+z']);
    box('board', [x + 0.02, 1.52, backZ + 0.035], [x + 0.27, 1.86, backZ + 0.055], ['+z']);
  }

  // levá strana: předsazené obložení, pilíře, závěsy a výsledková tabule
  box('dark', [left - T, 0, backZ], [left - 0.012, PLYWOOD_TOP - 0.01, frontZ], ['+x'], 0.5);
  panels(backZ, frontZ, (a, b) => box('plywood', [left - 0.03, 0, a], [left, PLYWOOD_TOP, b], ['+x'], fine));
  box('plywood', [left - T, PLYWOOD_TOP - 0.03, backZ], [left, PLYWOOD_TOP, frontZ], ['+x', '+y'], fine);
  for (let z = backZ + 2.6; z < frontZ; z += 4) {
    box('white', [left - T, PLYWOOD_TOP, z], [left - 0.02, height, z + 0.4], ['+x', '-z', '+z'], fine);
    curtain(left - T + 0.16, z + 0.75, z + 3.65);
  }
  box('dark', [left - T, 3.3, 1.7], [left - T + 0.12, 4.05, 2.9]);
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
  panels(backZ, frontZ, (a, b) => box('plywood', [TRIBUNE.x, 0, a], [TRIBUNE.x + 0.04, TRIBUNE.height - 0.06, b], ['-x'], fine));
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
  for (let z = backZ + 0.9; z < 7; z += 1.5) {
    for (const x of [8.9, 10.1]) {
      const y = TRIBUNE.height - 0.06;
      box('seat', [x, y + 0.42, z], [x + 0.35, y + 0.46, z + 1.3]);
      box('seat', [x + 0.4, y + 0.6, z], [x + 0.43, y + 0.85, z + 1.3]);
      for (const dz of [0.15, 1.1]) box('blue', [x + 0.1, y, z + dz], [x + 0.42, y + 0.42, z + dz + 0.05], ALL, 0.5);
    }
  }
  for (const z of [0, 4.5, 9]) box('dark', [TRIBUNE.x - 0.005, 0.5, z], [TRIBUNE.x + 0.01, 0.75, z + 0.25], ['-x']);
  // okna s roletami nad tribunou
  for (let z = backZ + 0.7; z < frontZ - 2; z += 4) {
    box('window', [right - 0.02, 4.5, z], [right, 6.3, z + 3.1], ['-x'], 0.4);
    box('white', [right - 0.12, PLYWOOD_TOP, z + 3.3], [right, height, z + 3.7], ['-x', '-z', '+z'], 0.3);
    for (const dz of [-0.05, 1.5, 3.1]) box('board', [right - 0.06, 4.45, z + dz], [right, 6.35, z + dz + 0.06], ['-x', '-z', '+z']);
    for (const y of [4.45, 6.3]) box('board', [right - 0.08, y, z], [right, y + 0.06, z + 3.1], ['-x', '+y', '-y']);
  }
  box('plywood', [TRIBUNE.x, TRIBUNE.height - 0.06, backZ], [right, PLYWOOD_TOP, backZ + 0.035], ['+z', '+y'], fine);
  box('dark', [8.7, TRIBUNE.height - 0.06, backZ + 0.02], [9.7, 2.5, backZ + 0.05], ['+z']);
  box('green', [9.05, 2.55, backZ + 0.035], [9.35, 2.69, backZ + 0.05], ['+z']);

  // strop: příčné lišty a šachovnicově rozmístěné bílé mřížky
  for (let column = 0, x = left - 0.2; x < right; x += 1.3, column++) {
    for (let row = 0, z = backZ - 0.2; z < frontZ - 0.4; z += 0.55, row++) {
      const lampRow = LAMPS.some((l) => l.x > x - 0.2 && l.x < x + 1.3);
      if ((row + column * 2) % 4 === 0 && !lampRow) {
        box('board', [x + 0.05, height - 0.11, z], [x + 1.15, height - 0.03, z + 0.34], ['-x', '+x', '-y', '-z', '+z'], 0.4);
        for (let d = 0.05; d < 0.3; d += 0.06) {
          box('dark', [x + 0.1, height - 0.113, z + d], [x + 1.1, height - 0.11, z + d + 0.014], ['-y'], 0.6);
        }
      } else {
        box('dark', [x, height - 0.05, z + 0.15], [x + 1.18, height, z + 0.19], ['-x', '+x', '-y', '-z', '+z'], 0.6);
      }
    }
  }
  for (const l of LAMPS) {
    box('board', [l.x - 0.11, l.y + 0.05, l.z - l.length / 2 - 0.03], [l.x + 0.11, l.y + 0.1, l.z + l.length / 2 + 0.03], ALL, 0.4);
  }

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
