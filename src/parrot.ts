import {
  BufferAttribute, CatmullRomCurve3, CircleGeometry, Color, CylinderGeometry, DoubleSide, Group, InstancedMesh, LatheGeometry, MathUtils, Matrix4, Mesh, MeshStandardMaterial,
  PlaneGeometry, Quaternion, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3, type BufferGeometry, type Texture,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { inTurn } from './lines';
import type { Discovery } from './medals';
import { GALLERY, HALL } from './physics/constants';

// Správce haly pan Papoušek: ara, který občas přiletí na ochoz nad košem, chvíli kouká, jak se hází, a zase odletí.

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const between = ([low, high]: readonly [number, number]) => low + Math.random() * (high - low);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const limit = (value: number, most: number) => Math.min(most, Math.max(-most, value));

/** Za jak dlouho hraní přiletí poprvé a znovu a jak dlouho se zdrží [s]. */
const FIRST = [20, 50] as const;
const AGAIN = [60, 150] as const;
const STAY = [14, 26] as const;
/** O kolik odlet odloží, když ještě nic neřekl a čeká na další hod [s]. */
const PATIENCE = 20;
/** O kolik déle než hlas drží bublina [s]. */
const LINGER = 0.6;
export interface Saying {
  text: string;
  length: number;
  /** Začátky a konce slov [s], při nich dvakrát otevře zobák. */
  words: number[][];
  /** Zamává u toho křídlem. */
  wave?: boolean;
  /** Medaile za to, že to řekne. */
  medal?: Discovery;
}
/** Hlášky v pořadí nahrávek `sound_parrot.mp3`. První říká na kliknutí, další sám od sebe a na konci jsou odpovědi hráči. */
export const SAYINGS: Saying[] = [
  { text: 'Hudry, hudry!', length: 1.05, words: [[0.1, 0.63], [0.68, 0.97]] },
  { text: 'Hudry, hudry!', length: 1.1, words: [[0.1, 0.7], [0.76, 1.05]] },
  { text: 'Nedáš!', length: 0.9, words: [[0.1, 0.78]] },
  { text: 'Zhasínejte na tom záchodě!', length: 2.2, words: [[0.26, 0.6], [0.6, 0.95], [1, 1.18], [1.25, 1.62], [1.62, 2.05]] },
  { text: 'Dobrej!', length: 0.7, words: [[0.03, 0.55]], wave: true },
  { text: 'Pivo, né?', length: 0.8, words: [[0.02, 0.32], [0.34, 0.7]] },
  { text: 'Jelita si tady dali sraz!', length: 2.3, words: [[0.52, 0.9], [0.94, 1.12], [1.14, 1.38], [1.4, 1.62], [1.64, 2]], medal: 'mytinka' },
];
/** Odpovědi ve stejném pořadí, v jakém hráč zdraví (`GREETINGS`). */
export const REPLIES = SAYINGS.slice(4);
/** Průměrná rychlost letu [m/s] a počet mávnutí za vteřinu. */
const SPEED = 3.6;
const BEAT = 4.6;
/** Zamávání na pozdrav: kdy je křídlo nahoře, kdy ho začne skládat a kdy je složené [s], a počet mávnutí za vteřinu. */
const WAVE = { up: 0.35, down: 1.35, end: 1.8, rate: 2.6 };

/** Ara je z trestného hodu daleko, proto je o kus větší než ve skutečnosti. */
const SCALE = 1.6;
/** Kde na hraně ochozu může sedět: mimo hodiny a lanka, na kterých visí koš. */
const PERCHES = [-5.8, -5, -4.2, -3.4, -2.6, -1.8, -1.1, -0.7, 0.65, 1.2, 1.9, 2.6];
const LEDGE = GALLERY.sill + 0.04;
/** Výška těla nad hranou (před zvětšením) a jeho vzpřímení, když sedí [rad]. */
const SEAT = 0.15;
const UPRIGHT = 0.87;
/** O kolik jsou nohy před středem těla (před zvětšením). */
const LEGS = 0.02;
/** Cesty dovnitř, začínají schované: ve tmě za pootevřenými dveřmi u tribuny a dole na schodech vlevo od ochozu, odkud vyletí za květinami. */
const ROUTES = [
  [v(8.98, 1.35, HALL.backZ - 0.5), v(8.98, 1.6, HALL.backZ + 0.4), v(8.9, 2.6, -1.3), v(7.9, 4, 0.2), v(5.6, 5, 1.4), v(3.3, 5.5, 0.7)],
  [v(-7.15, 4.5, HALL.backZ - 3.5), v(-7.1, 5.8, HALL.backZ - 2.3), v(-6.3, 5.9, HALL.backZ - 1.7)],
];

const RED = '#c4120c';
const YELLOW = '#f0a800';
const BLUE = '#1457c4';
const TEAL = '#0c7f8c';
const SKY = '#3f93d8';

/** Pero křídla v rovině křídla: `s` od ramene ven, `c` dozadu, `turn` 0 míří ven a π/2 dozadu; vždy roztažené a složené. */
interface Feather {
  s: [number, number];
  c: [number, number];
  turn: [number, number];
  length: [number, number];
  width: number;
  /** Výška nad rovinou křídla [m]; krovky leží na letkách. */
  lift: number;
  color: string;
}
const WRIST = 0.2;
/** Křídlo vyrůstá až na povrchu vesty, aby jí pera nelezla skrz. */
const SHOULDER = 0.078;
const DEG = Math.PI / 180;
/** Natočení složených per, aby horní vždy krylo okraj spodního [rad]. */
const TILE = 0.25;
/** Řada `n` per; `at` dostane podíl 0 u těla až 1 u konce křídla. */
const row = (n: number, at: (t: number) => Feather) => Array.from({ length: n }, (_, i) => at(i / (n - 1)));
const WING: Feather[] = [
  ...row(10, (t) => ({
    s: [WRIST + 0.09 * t, 0.02 + 0.05 * t], c: [0, 0.04 + 0.05 * t], turn: [mix(82, 10, t) * DEG, (91 + 3 * t) * DEG],
    length: [0.2 + 0.11 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.62), 0.17 + 0.08 * t], width: 0.036, lift: -0.001 * t, color: BLUE,
  })),
  ...row(9, (t) => ({
    s: [0.01 + (WRIST - 0.02) * t, -0.015 + 0.075 * t], c: [0.005, 0.02 + 0.03 * t], turn: [mix(88, 84, t) * DEG, 92 * DEG],
    length: [0.19, 0.17], width: 0.038, lift: 0.002, color: BLUE,
  })),
  // krovky shora: modrozelené, žluté a u náběžné hrany červené
  ...row(10, (t) => ({
    s: [0.01 + 0.27 * t, -0.02 + 0.095 * t], c: [-0.004, 0.015 + 0.02 * t], turn: [mix(88, 45, t ** 2) * DEG, 92 * DEG],
    length: [0.115, 0.12], width: 0.042, lift: 0.006, color: TEAL,
  })),
  ...row(10, (t) => ({
    s: [0.01 + 0.26 * t, -0.02 + 0.095 * t], c: [-0.008, 0.004 + 0.01 * t], turn: [mix(88, 55, t ** 2) * DEG, 92 * DEG],
    length: [0.078, 0.09], width: 0.042, lift: 0.009, color: YELLOW,
  })),
  ...row(9, (t) => ({
    s: [0.005 + 0.26 * t, -0.02 + 0.095 * t], c: [-0.014, -0.008], turn: [mix(88, 60, t ** 2) * DEG, 92 * DEG],
    length: [0.05, 0.065], width: 0.046, lift: 0.012, color: RED,
  })),
  // zespodu je křídlo u těla červené
  ...row(10, (t) => ({
    s: [0.01 + 0.26 * t, 0.06 - 0.04 * t], c: [-0.012, 0], turn: [mix(88, 48, t ** 2) * DEG, 92 * DEG],
    length: [0.12, 0.08], width: 0.044, lift: -0.006, color: RED,
  })),
];
/** Ocas: délka, úhel do strany a barva. */
const TAIL = Array.from({ length: 9 }, (_, i) => {
  const side = (i - 4) / 4;
  return { length: 0.46 - 0.24 * Math.abs(side), side, color: Math.abs(side) > 0.6 ? BLUE : RED };
});

/** Obarví vrcholy, aby šly díly spojit do jedné geometrie. */
function paint<T extends BufferGeometry>(geometry: T, color: string): T {
  const { r, g, b } = new Color(color);
  const count = geometry.getAttribute('position').count;
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(count * 3).map((_, i) => [r, g, b][i % 3]), 3));
  return geometry;
}
const ball = (radius: number, color: string, at: number[], scale = [1, 1, 1]) =>
  paint(new SphereGeometry(radius, 18, 12), color).scale(scale[0], scale[1], scale[2]).translate(at[0], at[1], at[2]) as BufferGeometry;

/** Zahnutý zobák: zužující se roh ohnutý po oblouku dolů, s `up` nahoru; u kořene a zespodu tmavne. */
function horn(radius: number, bend: number, thick: number, color: string, up = false): BufferGeometry {
  const g = new CylinderGeometry(1, 1, 1, 12, 8);
  const p = g.getAttribute('position');
  paint(g, color);
  const tint = g.getAttribute('color');
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) + 0.5;
    if (t < 0.1 || (p.getZ(i) < -0.3 && t < 0.6)) tint.setXYZ(i, 0.01, 0.009, 0.008);
    const angle = t * bend;
    const size = thick * (1 - t) ** 0.6 + 0.001;
    const out = radius + p.getZ(i) * size;
    p.setXYZ(i, p.getX(i) * size * 0.75, (up ? -1 : 1) * (Math.cos(angle) * out - radius), Math.sin(angle) * out);
  }
  if (!up) g.setIndex(Array.from(g.getIndex()!.array).reverse());
  g.computeVertexNormals();
  return g;
}

/** Pero dlouhé 1 m podél -z, mírně prohnuté; kresbu mu dá textura. */
function featherShape(across: number, along: number): BufferGeometry {
  const g = new PlaneGeometry(1, 1, across, along).rotateX(-Math.PI / 2);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    // u špičky je síť hustší, aby byla kulatá
    const t = 1 - (0.5 + p.getZ(i)) ** 1.8;
    const width = Math.min(1, 0.45 + 2.2 * t) * Math.sqrt(Math.max(0.1, 1 - Math.max(0, (t - 0.72) / 0.28) ** 2));
    p.setXYZ(i, p.getX(i) * width, -0.05 * t * t, -t);
  }
  g.computeVertexNormals();
  return paint(g, '#ffffff');
}

/** Matice pera s kořenem v `at`, které míří podél `along` a lícem k `normal`; oba směry přitom srovná. */
const side = new Vector3();
function featherMatrix(m: Matrix4, at: Vector3, along: Vector3, normal: Vector3, length: number, width: number): Matrix4 {
  side.crossVectors(along, normal).normalize();
  normal.crossVectors(side, along);
  return m.makeBasis(side.multiplyScalar(width), normal.multiplyScalar(length), along.multiplyScalar(-length)).setPosition(at);
}

/** Drobná pírka, která se nehýbou, spojená do jedné geometrie. */
class Plumage {
  private readonly shape = featherShape(2, 4);
  private readonly parts: BufferGeometry[] = [];

  /** Pírko přiléhá k povrchu s normálou `normal` a míří co nejvíc podél `along`; `rise` zvedá jeho konec. */
  add(at: Vector3, along: Vector3, normal: Vector3, length: number, width: number, color: string, rise = 0.12): void {
    along.addScaledVector(normal, -along.dot(normal)).normalize().addScaledVector(normal, rise).normalize();
    const tone = `#${new Color(color).multiplyScalar(0.8 + 0.35 * Math.random()).getHexString()}`;
    this.parts.push(paint(this.shape.clone(), tone).applyMatrix4(featherMatrix(new Matrix4(), at, along, normal, length, width)));
  }

  build(): BufferGeometry {
    return mergeGeometries(this.parts);
  }
}

/** Rozsah vesty podél těla, na který je rozvinutá její kresba, a průramek: úhel od hrudi, místo a poloosy [rad, m]. */
export const VEST = { from: -0.08, to: 0.125 };
export const ARMHOLE = { angle: 1.99, z: 0.083, wide: 0.4, high: 0.026 };
/** Okraje vesty v úhlu `a` od hrudi: vpředu výstřih do V a kratší lem, pod kterým jsou nohy. */
export const neckline = (a: number) => mix(0.074, 0.114, Math.tanh(1.3 * Math.abs(a)));
export const hem = (a: number) => -0.064 + 0.014 * Math.cos(a);
/** Látka obepíná hřbet pod křídly a přes břicho volně visí. */
export const girth = (a: number, z: number) => 0.089 - 1.8 * (z - 0.02) ** 2 + 0.024 * Math.max(0, Math.cos(a)) * MathUtils.smoothstep(-z, -0.03, 0.05);
const onVest = (a: number, z: number, out = 0) => v(Math.sin(a) * (girth(a, z) + out), -Math.cos(a) * (girth(a, z) + out), z);

function vestCloth(): BufferGeometry {
  const [across, along] = [72, 16];
  const g = new PlaneGeometry(1, 1, across, along);
  const [p, uv] = [g.getAttribute('position'), g.getAttribute('uv')];
  for (let i = 0; i < p.count; i++) {
    const a = (uv.getX(i) - 0.5) * 2 * Math.PI;
    const z = mix(hem(a), neckline(a), uv.getY(i));
    const { x, y } = onVest(a, z);
    p.setXYZ(i, x, y, z);
    uv.setY(i, (z - VEST.from) / (VEST.to - VEST.from));
  }
  g.computeVertexNormals();
  // na zádech se kraje potkají, stín je nesmí oddělit
  const n = g.getAttribute('normal');
  for (let i = 0; i <= along; i++) for (const k of [0, across]) n.setXYZ(i * (across + 1) + k, 0, 1, n.getZ(i * (across + 1) + k));
  return g;
}
/** Oranžový lem kolem všech okrajů vesty. */
function vestPiping(): BufferGeometry {
  const loop = (at: (t: number) => Vector3) => new TubeGeometry(new CatmullRomCurve3(Array.from({ length: 40 }, (_, i) => at((i / 40) * 2 * Math.PI)), true), 56, 0.0024, 5, true);
  return mergeGeometries([
    loop((t) => onVest(t - Math.PI, hem(t - Math.PI))),
    loop((t) => onVest(t - Math.PI, neckline(t - Math.PI))),
    ...[-1, 1].map((x) => loop((t) => onVest(x * (ARMHOLE.angle + ARMHOLE.wide * Math.cos(t)), ARMHOLE.z + ARMHOLE.high * Math.sin(t)))),
  ]);
}

/** Obrys těla od ocasu ke krku: poloměr a místo na ose. */
const OUTLINE = [[0.02, -0.18], [0.036, -0.14], [0.058, -0.08], [0.073, 0], [0.074, 0.05], [0.062, 0.1], [0.048, 0.14], [0.02, 0.175]];

/** Délka pírka na těle [m]. */
const PLUME = 0.04;

function bodyPlumage(): BufferGeometry {
  const plumage = new Plumage();
  let odd = 0;
  for (let i = 1; i < OUTLINE.length; i++) {
    const [[r0, z0], [r1, z1]] = [OUTLINE[i - 1], OUTLINE[i]];
    const rows = Math.round((z1 - z0) / 0.015);
    for (let k = 0; k < rows; k++) {
      const z = mix(z0, z1, k / rows);
      const r = mix(r0, r1, k / rows);
      const n = Math.max(8, Math.round((2 * Math.PI * r) / 0.019));
      odd = 0.5 - odd;
      for (let j = 0; j < n; j++) {
        const a = ((j + odd + 0.3 * Math.random()) / n) * 2 * Math.PI;
        // pera schovaná pod vestou se nekreslí, vidět jsou jen ve výstřihu, v průramcích a pod lemem
        const turn = Math.atan2(Math.cos(a), -Math.sin(a));
        const sleeve = Math.hypot((Math.abs(turn) - ARMHOLE.angle) / ARMHOLE.wide, (z - PLUME / 2 - ARMHOLE.z) / ARMHOLE.high) < 2;
        if (z < neckline(turn) && z - PLUME > hem(turn) && !sleeve) continue;
        const normal = v(Math.cos(a) * (z1 - z0), Math.sin(a) * (z1 - z0), r0 - r1).normalize();
        // kostrč má ara světle modrou; pera z krku se zastrkují pod límec
        plumage.add(v(Math.cos(a) * r, Math.sin(a) * r, z), v(0, 0, -1), normal, PLUME, 0.027, z < -0.1 ? SKY : RED, z < 0.135 ? 0.12 : -0.05);
      }
    }
  }
  return plumage.build();
}

/** Hladká větev podél `path`; `radius` je tloušťka a `color` barva podle vzdálenosti 0–1 od kořene. */
function stalk(path: Vector3[], rings: number, radius: (t: number) => number, color: (ring: number) => string): BufferGeometry {
  const curve = new CatmullRomCurve3(path);
  const sides = 8;
  const g = paint(new TubeGeometry(curve, rings, 1, sides), '#ffffff');
  const [p, tint] = [g.getAttribute('position'), g.getAttribute('color')];
  const at = new Vector3();
  for (let i = 0; i < p.count; i++) {
    const ring = Math.floor(i / (sides + 1));
    const middle = curve.getPointAt(ring / rings);
    at.fromBufferAttribute(p, i).sub(middle).multiplyScalar(radius(ring / rings)).add(middle);
    p.setXYZ(i, at.x, at.y, at.z);
    const { r, g: green, b } = new Color(color(ring));
    tint.setXYZ(i, r, green, b);
  }
  g.computeVertexNormals();
  return g;
}

/** Jak daleko před běháky je hrana ochozu, přes kterou se ohýbají přední prsty [m před zvětšením]. */
const GRIP = 0.026;

/** Krátké šupinaté běháky; papoušek má dva prsty dopředu a dva dozadu, s kloubky a zahnutými drápy. */
function feet(): BufferGeometry {
  const scales = (ring: number) => (ring % 2 ? '#75706b' : '#4b4744');
  const parts: BufferGeometry[] = [];
  for (const x of [-1, 1]) {
    const foot = [stalk([v(0, 0.06, -0.006), v(0, 0.035, -0.003), v(0, 0.01, 0)], 10, (t) => 0.0095 + 0.0025 * Math.abs(2 * t - 1) ** 3, scales)];
    for (const [turn, length] of [[-0.12, 0.044], [0.42, 0.05], [Math.PI - 0.4, 0.042], [Math.PI + 0.3, 0.032]]) {
      const front = Math.abs(turn) < 1;
      const edge = GRIP / Math.cos(turn + 0.15) + 0.007;
      const toe = stalk(front
        ? [v(0, 0.011, 0), v(0, 0.0125, edge * 0.55), v(0, 0.006, edge - 0.001), v(0, -0.006, edge + 0.0015), v(0, edge - length, edge)]
        : [v(0, 0.011, 0), v(0, 0.0125, length * 0.4), v(0, 0.0085, length * 0.75), v(0, 0.008, length)], 12,
        (t) => mix(0.0088, 0.0055, t) * (1 + 0.13 * Math.cos(t * 6 * Math.PI)), scales);
      const claw = stalk(front
        ? [v(0, edge - length + 0.003, edge), v(0, edge - length - 0.007, edge + 0.0015), v(0, edge - length - 0.015, edge - 0.002), v(0, edge - length - 0.017, edge - 0.006)]
        : [v(0, 0.0085, length - 0.003), v(0, 0.0095, length + 0.007), v(0, 0.005, length + 0.015), v(0, -0.001, length + 0.017)], 6,
        (t) => 0.0043 * (1 - t) ** 0.7 + 0.0002, () => '#171412');
      foot.push(toe.rotateY(x * turn), claw.rotateY(x * turn));
    }
    parts.push(...foot.map((g) => g.rotateY(x * 0.15).translate(x * 0.03, 0, 0)));
  }
  return mergeGeometries(parts);
}

/** Opeřená stehna, ze kterých koukají jen běháky. */
function thighPlumage(): BufferGeometry {
  const plumage = new Plumage();
  for (const x of [-1, 1]) {
    for (let line = 1; line < 5; line++) {
      const down = 0.5 + line * 0.5;
      for (let i = 0; i < 10; i++) {
        const a = ((i + (line % 2) / 2 + 0.3 * Math.random()) / 10) * 2 * Math.PI;
        const normal = v(Math.cos(a) * Math.sin(down), Math.cos(down), Math.sin(a) * Math.sin(down));
        const at = normal.clone().multiply(v(0.021, 0.036, 0.025)).add(v(x * 0.031, 0.083, -0.008));
        plumage.add(at, v(0, -1, 0), normal, 0.03, 0.019, RED, 0.02);
      }
    }
  }
  return plumage.build();
}

const FACE = { radius: 0.0325, x: 0.0135, y: -0.004, z: 0.013 };

/** Ploché kolečko oka přiložené k tváři na straně `x`, o `rise` nad jejím povrchem. */
function eye(x: number, size: number, color: string, rise: number): BufferGeometry {
  const normal = v(x * 0.86, 0.36, 0.36).normalize();
  const at = normal.clone().multiply(v(1, 0.95, 1.1)).multiplyScalar(FACE.radius).add(v(x * FACE.x, FACE.y, FACE.z)).addScaledVector(normal, rise);
  return ball(size, color, [0, 0, 0], [1, 1, 0.3]).applyQuaternion(new Quaternion().setFromUnitVectors(v(0, 0, 1), normal)).translate(at.x, at.y, at.z);
}

function headPlumage(): BufferGeometry {
  const plumage = new Plumage();
  /** Rovnoměrně pokryje kouli pírky mířícími dozadu a dolů, obličej a zobák nechá volné. */
  const cover = (n: number, center: Vector3, size: Vector3) => {
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * (i + 0.5)) / n;
      const a = i * 2.39996;
      const normal = v(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y));
      const at = normal.clone().multiply(size).add(center);
      const x = Math.abs(at.x);
      if ((at.z > 0.043 && at.y < 0.022) || at.z > 0.051 || Math.hypot(x - FACE.x, at.y - FACE.y, at.z - FACE.z) < FACE.radius * 1.08) continue;
      // ani pírko od čela nesmí přesahovat přes oko
      if (Math.hypot(x - 0.038, at.y - 0.012, at.z - 0.034) < 0.023) continue;
      plumage.add(at, v(0, -0.45, -1), normal, 0.024, 0.015, RED);
    }
  };
  cover(230, v(0, 0.004, 0), v(0.0447, 0.047, 0.0526));
  cover(150, v(0, -0.03, -0.004), v(0.0475, 0.05, 0.0475));
  // tvář je holá, jen s řádky drobných tmavých pírek
  for (const x of [-1, 1]) {
    for (let line = 0; line < 4; line++) {
      for (let i = 0; i < 7; i++) {
        const normal = v(x, -0.12 - 0.24 * line, -0.35 + 0.16 * i + 0.05 * line).normalize();
        plumage.add(v(x * FACE.x, FACE.y, FACE.z).addScaledVector(normal, FACE.radius * 1.01), v(0, 0.25, -1), normal, 0.0075, 0.0022, '#5a0f0a', 0.03);
      }
    }
  }
  return plumage.build();
}

/** Kulaté brýle správce: střed skla a kam je natočené (před zvětšením), poloměr skla a tloušťka obroučky. */
const GLASSES = { x: 0.038, y: 0.014, z: 0.06, turn: 0.5, radius: 0.0225, wire: 0.0028 };

/** Přesune díl do roviny skla na straně `x`. */
const inFrame = (g: BufferGeometry, x: number) => g.rotateY(x * GLASSES.turn).translate(x * GLASSES.x, GLASSES.y, GLASSES.z);

function frames(): BufferGeometry {
  const { x: out, y, z, turn, radius, wire } = GLASSES;
  const color = '#0d0b0a';
  const tube = (path: Vector3[]) => paint(new TubeGeometry(new CatmullRomCurve3(path), 12, wire * 0.85, 8), color);
  const [dx, dz] = [radius * Math.cos(turn), radius * Math.sin(turn)];
  return mergeGeometries([
    // můstek přes kořen zobáku a nožičky podél hlavy
    tube([v(dx - out, y + 0.006, z + dz), v(0, y + 0.024, z + dz + 0.004), v(out - dx, y + 0.006, z + dz)]),
    ...[-1, 1].flatMap((x) => [
      inFrame(paint(new TorusGeometry(radius, wire, 8, 32), color), x),
      tube([v(x * (out + dx), y + 0.004, z - dz), v(x * 0.055, y + 0.007, 0.02), v(x * 0.04, y + 0.004, -0.02)]),
    ]),
  ]);
}

export class Parrot {
  readonly root = new Group();
  /** Zavolá se, když začne mluvit, s pořadím nahrávky a medailí za ni. */
  onTalk: ((take: number, medal?: Discovery) => void) | null = null;
  /** Zavolá se, když si sedne na ochoz. */
  onSeated: (() => void) | null = null;
  /** Zavolá se, když zmizí za dveřmi nebo na schodech. */
  onLeft: (() => void) | null = null;
  /** Která místa na ochozu jsou teď na obrazovce vidět; sedne si na některé z nich. */
  inView: (place: Vector3) => boolean = () => true;
  /** Kde má hlavu; podle toho se na něj kliká a kreslí se bublina. */
  readonly head = new Vector3();

  /** Kudy naposled odletěl. */
  private exit = ROUTES[1][1];
  private state: 'away' | 'arriving' | 'watching' | 'leaving' = 'away';
  /** Kolik zbývá do příletu nebo odletu [s]. */
  private wait = between(FIRST);
  /** Kolik času před odletem se může ozvat sám [s]; za návštěvu právě jednou a v její druhé půlce, null, když už mluvil. Kliknutí se nepočítá. */
  private chat: number | null = null;
  private path = new CatmullRomCurve3([v(0, 0, 0), v(0, 0, 1)]);
  private flown = 0;
  private flight = 1;
  /** Čas od začátku hlášky [s]; null, když mlčí. */
  private spoken: number | null = null;
  /** Kterou nahrávkou právě mluví. */
  private saying = SAYINGS[0];
  private readonly nextSaying = inTurn(SAYINGS.slice(1, 4));

  private readonly torso = new Group();
  private readonly skull = new Group();
  private readonly jaw: Mesh;
  private readonly legs = new Group();
  private readonly feathers: InstancedMesh;
  private yaw = 0;
  /** 0 roztažená křídla, 1 složená. */
  private fold = 1;
  private upright = 0;
  private bank = 0;
  private beat = 0;
  /** Čas od začátku zamávání [s]; null, když nemává. */
  private waved: number | null = null;
  private strength = 1;
  private look = new Vector3();
  private lookGoal = new Vector3();
  private nextLook = 0;

  private readonly m = new Matrix4();
  private readonly spot = new Vector3();
  private readonly ahead = new Vector3();
  private readonly along = new Vector3();
  private readonly normal = new Vector3();
  private readonly outward = new Vector3();

  /** `vane` je kresba pera, `vest` rozvinutá vesta. */
  constructor(vane: Texture, vest: Texture) {
    const skin = new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
    const plume = new MeshStandardMaterial({ vertexColors: true, map: vane, bumpMap: vane, bumpScale: 1.5, roughness: 0.5, side: DoubleSide });
    // peří prosvítá, proto není rub křídel proti světlu černý
    plume.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += 0.3 * diffuseColor.rgb;');
    };

    const body = paint(new LatheGeometry(OUTLINE.map(([r, y]) => new Vector2(r, y)), 20), RED).rotateX(Math.PI / 2);
    this.torso.add(new Mesh(body, skin), new Mesh(bodyPlumage(), plume));
    this.torso.add(
      new Mesh(vestCloth(), new MeshStandardMaterial({ map: vest, emissiveMap: vest, emissive: '#ffffff', emissiveIntensity: 0.28, roughness: 0.5, side: DoubleSide, alphaTest: 0.5 })),
      new Mesh(vestPiping(), new MeshStandardMaterial({ color: '#ff5a00', emissive: '#ff5a00', emissiveIntensity: 0.2, roughness: 0.6 })),
    );

    const face = [-1, 1].flatMap((x) => [
      ball(FACE.radius, '#efe8df', [x * FACE.x, FACE.y, FACE.z], [1, 0.95, 1.1]),
      ...[[0.0082, '#2a2320', 0.0002], [0.0072, '#ead77c', 0.0009], [0.0043, '#050505', 0.0022]].map(([size, color, rise]) => eye(x, size as number, color as string, rise as number)),
    ]);
    const beak = horn(0.036, 1.95, 0.03, '#eadfc4').translate(0, 0.004, 0.045);
    this.skull.add(new Mesh(mergeGeometries([ball(0.047, RED, [0, 0.004, 0], [0.95, 1, 1.12]), ball(0.05, RED, [0, -0.03, -0.004], [0.95, 1, 0.95]), ...face, beak]), skin), new Mesh(headPlumage(), plume));
    this.jaw = new Mesh(horn(0.03, 0.95, 0.02, '#1a1816', true), skin);
    this.jaw.position.set(0, -0.024, 0.04);
    this.skull.add(this.jaw);
    const lenses = mergeGeometries([-1, 1].map((x) => inFrame(new CircleGeometry(GLASSES.radius, 24), x)));
    this.skull.add(
      new Mesh(frames(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.3 })),
      new Mesh(lenses, new MeshStandardMaterial({ color: '#dfeeff', roughness: 0.08, transparent: true, opacity: 0.16, side: DoubleSide, depthWrite: false })),
    );

    this.legs.add(new Mesh(feet(), skin), new Mesh(thighPlumage(), plume));

    this.feathers = new InstancedMesh(featherShape(4, 7), plume, WING.length * 2 + TAIL.length);
    this.feathers.frustumCulled = false;
    [...WING, ...WING, ...TAIL].forEach(({ color }, i) => this.feathers.setColorAt(i, new Color(color).multiplyScalar(0.9 + 0.2 * ((i * 0.618) % 1))));
    this.torso.add(this.feathers);

    this.root.add(this.torso, this.skull, this.legs);
    this.root.scale.setScalar(SCALE);
    this.root.visible = false;
    this.root.rotation.order = 'YXZ';
  }

  /** Je v hale vidět. */
  get here(): boolean {
    return this.state !== 'away';
  }

  get seated(): boolean {
    return this.state === 'watching';
  }

  /** Kam se dívat, když na něj někdo volá: na něj, nebo kudy odletěl. */
  get whereabouts(): Vector3 {
    return this.here ? this.head : this.exit;
  }

  get talking(): boolean {
    return this.spoken !== null;
  }

  /** Je právě slyšet; bublina drží o chvíli déle. */
  get audible(): boolean {
    return this.spoken !== null && this.spoken < this.saying.length;
  }

  /** Co právě říká, nebo řekl naposled. */
  get text(): string {
    return this.saying.text;
  }

  /** Na kliknutí řekne svou obvyklou hlášku, pokud zrovna nemluví. */
  talk(saying = SAYINGS[0]): void {
    if (!this.here || this.talking) return;
    this.spoken = 0;
    this.saying = saying;
    if (saying.wave) this.wave();
    this.onTalk?.(SAYINGS.indexOf(saying), saying.medal);
  }

  /** Zamává na pozdrav pravým křídlem; jen vsedě. */
  private wave(): void {
    if (this.seated) this.waved = 0;
  }

  /** Hned zmizí a příště přiletí zase až za čas. */
  dismiss(): void {
    this.state = 'away';
    this.wait = between(FIRST);
    this.spoken = this.waved = null;
    this.root.visible = false;
  }

  /** Hráč právě hodil: v druhé půlce návštěvy ho jednou popíchne, pokaždé jinak. */
  tease(): void {
    if (this.state !== 'watching' || this.talking || this.chat === null || this.wait > this.chat) return;
    this.chat = null;
    this.talk(this.nextSaying());
  }

  /** `watched` je míč; `invited` dovolí nový přílet. Hlas běží i při zpomaleném záběru normálně, podle `real`. */
  update(dt: number, watched: Vector3, invited: boolean, real = dt): void {
    // domluví, i když mezitím zmizel
    if (this.spoken !== null && (this.spoken += real) > this.saying.length + LINGER) this.spoken = null;
    if (this.state === 'away') {
      if (!invited || (this.wait -= dt) > 0) return;
      this.arrive();
    }
    if (this.state === 'watching') {
      this.wait -= dt;
      if (this.wait < (this.chat === null ? 0 : -PATIENCE) && !this.talking && this.waved === null) this.leave();
    }
    this.fly(dt);
    if (this.here) this.pose(dt, watched);
  }

  private arrive(): void {
    const places = PERCHES.map((x) => v(x, LEDGE + SEAT * SCALE, HALL.backZ + 0.02 - (GRIP + LEGS) * SCALE));
    const visible = places.filter(this.inView);
    const choice = visible.length ? visible : places;
    const perch = choice[Math.floor(Math.random() * choice.length)];
    const gate = Math.floor(Math.random() * ROUTES.length);
    // z haly přilétá na ochoz zepředu, od schodů zezadu
    const approach = gate === 0 ? v(perch.x + 0.3, LEDGE + 0.5, -1.5) : v((perch.x - 6.3) / 2, LEDGE + 0.7, HALL.backZ - 1.1);
    this.take([...ROUTES[gate], approach, perch], 'arriving');
    this.path.getTangent(0, this.ahead);
    this.yaw = Math.atan2(this.ahead.x, this.ahead.z);
    this.fold = 0.7;
    this.upright = 0;
    this.root.visible = true;
  }

  private leave(): void {
    const from = this.root.position.clone();
    const gate = Math.floor(Math.random() * ROUTES.length);
    const start = gate === 0 ? v(from.x + 0.3, LEDGE + 0.45, -1.6) : v((from.x - 6.3) / 2, LEDGE + 0.7, HALL.backZ - 1.1);
    this.exit = ROUTES[gate][1];
    this.take([from, start, ...[...ROUTES[gate]].reverse()], 'leaving');
  }

  private take(points: Vector3[], state: 'arriving' | 'leaving'): void {
    this.path = new CatmullRomCurve3(points, false, 'centripetal');
    this.flight = this.path.getLength() / SPEED;
    this.flown = 0;
    this.state = state;
  }

  /** Posune ho po dráze letu; na ochoz dosedá zvolna a stejně zvolna z něj odlétá. */
  private fly(dt: number): void {
    const { position } = this.root;
    let heading = Math.atan2(-position.x, 12);
    if (this.state !== 'watching') {
      this.flown = Math.min(1, this.flown + dt / this.flight);
      const arriving = this.state === 'arriving';
      const share = arriving ? 1 - (1 - this.flown) ** 1.6 : this.flown ** 1.6;
      this.path.getPointAt(share, position);
      this.path.getTangentAt(share, this.ahead);
      heading = Math.atan2(this.ahead.x, this.ahead.z);
      if (this.flown === 1) {
        if (arriving) {
          this.state = 'watching';
          this.wait = between(STAY);
          this.chat = this.wait * between([0.15, 0.5]);
          this.onSeated?.();
        } else {
          this.state = 'away';
          this.wait = between(AGAIN);
          this.root.visible = false;
          this.onLeft?.();
        }
      }
    }
    const turn = Math.atan2(Math.sin(heading - this.yaw), Math.cos(heading - this.yaw));
    const turned = limit(turn, 7 * dt);
    this.yaw += turned;
    this.bank += (limit((-turned / Math.max(dt, 1e-3)) * 0.35, 0.7) * (1 - this.fold) - this.bank) * (1 - Math.exp(-6 * dt));
  }

  private pose(dt: number, watched: Vector3): void {
    const { root, torso, state } = this;
    const ease = (rate: number) => 1 - Math.exp(-rate * dt);
    const length = this.path.getLength();
    const perched = state === 'watching';
    // vzdálenost od místa na ochozu a ode dveří [m]
    const fromPerch = perched ? 0 : root.position.distanceTo(this.path.getPoint(state === 'arriving' ? 1 : 0));
    const fromGate = perched ? length : root.position.distanceTo(this.path.getPoint(state === 'arriving' ? 0 : 1));
    // dveřmi proletí s přitaženými křídly, při hlášce je sedící nadzvedne
    const talk = this.voice();
    const fold = perched ? 1 - 0.22 * talk : fromGate < 0.9 ? 0.6 : 0;
    this.fold += (fold - this.fold) * ease(perched ? 7 : 14);
    this.upright += ((perched ? UPRIGHT : fromPerch < 0.8 ? 0.95 : 0.12 + 0.5 * this.ahead.y) - this.upright) * ease(8);
    // když klesá ke dveřím, plachtí
    const effort = perched ? 0 : fromPerch < 1 ? 1 : this.ahead.y < -0.25 ? 0.25 : 0.8;
    this.strength += (effort - this.strength) * ease(8);
    this.beat += dt * BEAT * 2 * Math.PI;
    if (this.waved !== null && (this.waved += dt) > WAVE.end) this.waved = null;

    const lift = 0.012 * Math.sin(this.beat - 1) * this.strength + 0.012 * talk;
    root.rotation.y = this.yaw;
    torso.position.y = lift;
    torso.rotation.set(-this.upright, 0, this.bank);
    this.legs.visible = perched || fromPerch < 0.5;
    this.legs.position.set(0, -SEAT, perched ? LEGS : 0.05);
    // nohy drží kolmo na hranu, ke střelci se natáčí jen tělo
    const twist = (perched ? -this.yaw : 0) - this.legs.rotation.y;
    this.legs.rotation.y += Math.atan2(Math.sin(twist), Math.cos(twist)) * ease(10);
    this.wings();
    this.tail();
    this.gaze(dt, watched, perched, talk);
  }

  /** Jak moc má otevřený zobák 0–1. */
  private voice(): number {
    if (this.spoken === null) return 0;
    const word = this.saying.words.find(([from, to]) => this.spoken! > from && this.spoken! < to);
    return word ? Math.min(1, 0.45 + 0.75 * Math.abs(Math.sin(((this.spoken - word[0]) / (word[1] - word[0])) * 2 * Math.PI))) : 0.1;
  }

  /** Každé pero má polohu roztaženou a složenou; mávání ohýbá křídlo v zápěstí. */
  private wings(): void {
    const { strength } = this;
    const waved = this.waved ?? 0;
    const swing = Math.sin((waved - WAVE.up) * WAVE.rate * 2 * Math.PI);
    let i = 0;
    for (const side of [1, -1]) {
      const hello = side < 0 ? MathUtils.smoothstep(waved, 0, WAVE.up) * (1 - MathUtils.smoothstep(waved, WAVE.down, WAVE.end)) : 0;
      const fold = mix(this.fold, 0.1, hello);
      const open = 1 - fold;
      const arm = mix(0.12 + 0.72 * strength * Math.sin(this.beat), -1.36, fold) + hello * (0.8 + 0.2 * swing) + 0.7 * Math.sin(hello * Math.PI);
      const hand = arm + open * 0.55 * strength * Math.sin(this.beat - 1.1) + hello * (0.15 + 0.4 * swing);
      for (const f of WING) {
        const [s, c, turn, length] = [f.s, f.c, f.turn, f.length].map(([a, b]) => mix(a, b, fold));
        const near = Math.min(s, WRIST);
        const angle = mix(arm, hand, Math.min(1, s / WRIST) ** 2);
        this.spot.set(side * (SHOULDER + near * Math.cos(arm) + (s - near) * Math.cos(hand)), 0.035 + near * Math.sin(arm) + (s - near) * Math.sin(hand), 0.085 - c);
        // pero leží v rovině křídla, vějíř míří ven a dozadu
        this.along.set(side * Math.cos(turn) * Math.cos(angle), Math.cos(turn) * Math.sin(angle), -Math.sin(turn));
        this.normal.set(-side * Math.sin(angle), Math.cos(angle), 0);
        this.spot.addScaledVector(this.normal, f.lift * open);
        // složené křídlo obepíná tělo i s vestou; pera se kryjí jako tašky na střeše a vzadu se sbíhají
        const girth = 0.09 * Math.sqrt(Math.max(0, 1 - ((this.spot.z - 0.03) / 0.12) ** 2));
        const round = Math.asin(limit(this.spot.y / 0.09, 1));
        const out = girth + 0.008 + 0.8 * f.lift;
        this.spot.x = mix(this.spot.x, side * Math.cos(round) * out, fold);
        this.spot.y = mix(this.spot.y, Math.sin(round) * out, fold);
        this.normal.lerp(this.outward.set(side * Math.cos(round + TILE), Math.sin(round + TILE), 0), fold).normalize();
        this.along.addScaledVector(this.normal, -0.1 * fold).normalize();
        this.place(i++, length, f.width);
      }
    }
  }

  private tail(): void {
    // na ochozu ocas leží za ním po hraně, za letu pokračuje v ose těla
    const rise = this.upright * this.fold - 0.03;
    TAIL.forEach(({ length, side, color }, i) => {
      const spread = side * mix(0.3, 0.1, this.fold);
      this.spot.set(side * 0.018, -0.002 * Math.abs(side) + (color === RED ? 0.003 : 0), -0.15);
      this.along.set(Math.sin(spread), Math.sin(rise), -Math.cos(spread) * Math.cos(rise)).normalize();
      this.normal.set(0, Math.cos(rise), Math.sin(rise));
      this.place(WING.length * 2 + i, length, 0.034);
    });
    this.feathers.instanceMatrix.needsUpdate = true;
  }

  /** Umístí pero podle `spot`, `along` a `normal`. */
  private place(index: number, length: number, width: number): void {
    this.feathers.setMatrixAt(index, featherMatrix(this.m, this.spot, this.along, this.normal, length, width));
  }

  /** Kouká za míčem ptačím způsobem: trhnutím hlavy, občas ji nakloní na stranu. */
  private gaze(dt: number, watched: Vector3, perched: boolean, talk: number): void {
    const { root, torso, skull } = this;
    skull.position.set(0, 0.012, 0.155).applyEuler(torso.rotation).add(torso.position);
    skull.position.y += perched ? 0.012 : 0;
    root.updateMatrixWorld();
    root.localToWorld(this.head.copy(skull.position));
    if ((this.nextLook -= dt) < 0) {
      this.nextLook = 0.12 + 0.35 * Math.random();
      const to = root.worldToLocal(this.spot.copy(watched)).sub(skull.position);
      const idle = perched ? 1 : 0;
      this.lookGoal.set(
        idle * limit(-Math.atan2(to.y, Math.hypot(to.x, to.z)), 0.7),
        idle * limit(Math.atan2(to.x, to.z), 1.3),
        idle * (Math.random() < 0.12 ? (Math.random() - 0.5) * 1.1 : this.lookGoal.z * (Math.random() < 0.7 ? 1 : 0)),
      );
    }
    this.look.lerp(this.lookGoal, 1 - Math.exp(-18 * dt));
    skull.rotation.set(this.look.x - 0.35 * talk, this.look.y, this.look.z, 'YXZ');
    this.jaw.rotation.x = 0.75 * talk;
  }
}
