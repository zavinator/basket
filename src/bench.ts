import {
  BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry,
  RepeatWrapping, TorusGeometry, Vector3, type Texture,
} from 'three';
import { ParametricGeometry } from 'three/examples/jsm/geometries/ParametricGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BAG, HALL, SHELVES } from './physics/constants';
import { bagPrint, speckle, towelPrint, weave } from './textures';

// Věci hráče na bližší lavici: ručník přehozený přes hranu a sportovní taška.

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
/** Přední hrana lavice i s modrou lištou od zdi [m]. */
const EDGE = SHELVES[0].depth + 0.012;

const TOWEL = { z: 5.62, width: 0.42, flat: 0.33, hang: 0.31, bend: 0.006 };

/** Jedna vrstva přeloženého ručníku; spodní je o kousek delší, takže pod horní vykukuje. */
function towelLayer(lift: number, extra: number): BufferGeometry {
  const { width, flat, hang, bend } = TOWEL;
  const arc = (bend * Math.PI) / 2;
  const total = flat + arc + hang + extra;
  return new ParametricGeometry((u, t, out) => {
    const s = t * total;
    const angle = Math.min(Math.max((s - flat) / bend, 0), Math.PI / 2);
    const down = Math.max(0, s - flat - arc);
    const [nx, ny] = [Math.sin(angle), Math.cos(angle)];
    // kraje jsou oblé; dole se látka vlní do záhybů, na lavici je jen mírně pomačkaná
    const round = (1 - Math.abs(2 * u - 1) ** 12) * (1 - Math.abs(2 * t - 1) ** 60);
    const wave = 0.5 + 0.5 * Math.sin(u * 13 + 0.6 + 2.2 * t);
    const crease = 0.5 + 0.5 * Math.sin(u * 5 + s * 21) * Math.sin(s * 34 + u * 7);
    const off = 0.004 + round * (lift + (down / hang) * 0.026 * wave + (1 - angle / (Math.PI / 2)) * 0.007 * crease);
    const across = (u - 0.5) * (width + extra * 0.4) * (1 - (0.09 * down) / hang) + 0.03 * (t - 0.5);
    out.set(
      EDGE + 0.001 - bend - flat + Math.min(s, flat) + bend * nx + off * nx,
      bend * (ny - 1) - down * (1 + 0.05 * Math.sin(u * 6)) + off * ny,
      across,
    );
  }, 48, 56);
}

function towel(): Mesh {
  const grain = speckle();
  grain.wrapS = grain.wrapT = RepeatWrapping;
  grain.repeat.set(4, 7);
  const material = new MeshStandardMaterial({ map: towelPrint(), bumpMap: grain, bumpScale: 3, roughness: 1, side: DoubleSide });
  return new Mesh(mergeGeometries([towelLayer(0.016, 0), towelLayer(0.006, 0.028)]), material);
}

const power = (x: number, e: number) => Math.sign(x) * Math.abs(x) ** e;
/** Průřez tašky: zaoblený obdélník, `angle` 0 dole, čtvrt otáčky vpředu. */
const section = (angle: number): [x: number, y: number] => [
  (BAG.depth / 2) * power(Math.sin(angle), 0.62),
  (BAG.height / 2) * (1 - power(Math.cos(angle), 0.72)),
];
/** Bod na plášti: `along` od -1 do 1 po délce, `size` je zmenšení k uzavřenému konci. */
function shell(angle: number, along: number, size: number): Vector3 {
  const [x, y] = section(angle);
  const middle = BAG.height * 0.47;
  // nahoře mezi konci se látka prověsí a boky se vyboulí tím, co je uvnitř
  const slack = Math.max(0, -Math.cos(angle)) * 0.024 * (1 - along ** 2) + 0.004 * Math.sin(angle * 3 + along * 7) * Math.max(0, -Math.cos(angle * 0.9));
  const bulge = 1 + 0.05 * Math.sin(along * 5 + 1) * Math.sin(angle) ** 2;
  return v(x * size * bulge, middle + (y - slack - middle) * size, (along * BAG.length) / 2);
}

function bagBody(): BufferGeometry {
  const [around, along] = [72, 40];
  const g = new ParametricGeometry((u, t, out) => {
    const turn = (t - 0.5) * Math.PI;
    out.copy(shell(u * 2 * Math.PI, power(Math.sin(turn), 1 / 3), Math.max(0, Math.cos(turn)) ** (1 / 3)));
  }, around, along);
  // potisk se nesmí v zaoblení natahovat, proto jde po skutečné délce obvodu
  const lengths = [0];
  for (let i = 1; i <= around; i++) {
    const [[x0, y0], [x1, y1]] = [section(((i - 1) / around) * 2 * Math.PI), section((i / around) * 2 * Math.PI)];
    lengths.push(lengths[i - 1] + Math.hypot(x1 - x0, y1 - y0));
  }
  const [p, uv] = [g.getAttribute('position'), g.getAttribute('uv')];
  for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 - p.getZ(i) / BAG.length, lengths[i % (around + 1)] / lengths[around]);
  return g;
}

/** Plochý popruh vedený body `path`; `out` je v každém z nich směr od podkladu. */
function strap(path: Vector3[], out: Vector3[], width: number): BufferGeometry {
  const [curve, facing] = [new CatmullRomCurve3(path), new CatmullRomCurve3(out)];
  const steps = path.length * 6;
  const rings = Array.from({ length: steps + 1 }, (_, i) => {
    const at = curve.getPoint(i / steps);
    const ahead = curve.getTangent(i / steps);
    const up = facing.getPoint(i / steps);
    up.addScaledVector(ahead, -up.dot(ahead)).normalize();
    const side = ahead.cross(up).multiplyScalar(width / 2);
    up.multiplyScalar(0.0016);
    return [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => at.clone().addScaledVector(side, a).addScaledVector(up, b));
  });
  const points: Vector3[] = [];
  for (let i = 0; i < steps; i++) {
    for (let k = 0; k < 4; k++) {
      const [a, b, c, d] = [rings[i][k], rings[i][(k + 1) % 4], rings[i + 1][(k + 1) % 4], rings[i + 1][k]];
      points.push(a, b, c, a, c, d);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(points.flatMap((p) => p.toArray())), 3));
  g.computeVertexNormals();
  return g;
}

/** Ucho přišité k boku tašky, které se nad ní potká s druhým. */
function handle(side: 1 | -1): BufferGeometry {
  const seam = [0.12, 0.17, 0.22, 0.27, 0.32, 0.36].map((turn) => {
    const at = shell(turn * 2 * Math.PI, 0.42, 1);
    const [a, b] = [-1, 1].map((d) => section((turn + d * 0.01) * 2 * Math.PI));
    const out = v(b[1] - a[1], a[0] - b[0], 0).normalize();
    return { at: at.addScaledVector(out, 0.004), out };
  });
  const top = BAG.height;
  const free = [[0.075, 0.022, 0.108], [0.045, 0.06, 0.08], [0.02, 0.078, 0.04]].map(([x, y, z]) => ({ at: v(x, top + y, z), out: v(0.95, 0.3, 0) }));
  const half = [...seam, ...free];
  const all = [...half, { at: v(0.016, top + 0.081, 0), out: v(1, 0.2, 0) }, ...half.map(({ at, out }) => ({ at: at.clone().setZ(-at.z), out })).reverse()];
  const flip = (p: Vector3) => v(p.x * side, p.y, p.z);
  return strap(all.map(({ at }) => flip(at)), all.map(({ out }) => flip(out)), 0.034);
}

/** Popruh přes rameno leží před taškou a visí přes hranu lavice. */
function shoulderStrap(x: number): BufferGeometry {
  const [end, front] = [BAG.length / 2, EDGE - x];
  const half = [
    [[0, 0.17, end + 0.02], [0.1, 0, 1]], [[0.03, 0.09, end + 0.05], [0.2, 0.3, 1]], [[0.09, 0.012, end + 0.04], [0, 1, 0.2]], [[0.17, 0.005, end - 0.03], [0, 1, 0]],
    [[front, 0.004, end - 0.11], [0.7, 0.7, 0]], [[front + 0.008, -0.07, end - 0.16], [1, 0, 0]], [[front + 0.012, -0.15, 0.06], [1, 0, 0]],
  ].map((pair) => pair.map(([a, b, c]) => v(a, b, c)));
  // druhá polovina visí o kousek jinak, aby nebyla zrcadlová
  const other = half.map(([at, out], i) => [v(at.x, at.y + (i > 4 ? 0.02 : 0), -at.z * (i > 3 ? 0.85 : 1)), out.clone().setZ(-out.z)]).reverse();
  const all = [...half, ...other];
  return strap(all.map(([at]) => at), all.map(([, out]) => out), 0.036);
}

/** Měkký stín pod taškou. */
function contact(): Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.filter = 'blur(10px)';
  ctx.fillRect(24, 24, 80, 80);
  return new CanvasTexture(c);
}

function bag(): Group {
  const cloth = weave();
  cloth.repeat.set(22, 34);
  const group = new Group();
  const webbing = new MeshStandardMaterial({ color: '#33363c', roughness: 0.8 });
  const metal = new MeshStandardMaterial({ color: '#b9bcc0', metalness: 0.9, roughness: 0.3 });
  const x = BAG.x - HALL.left;
  const grip = new CylinderGeometry(0.02, 0.02, 0.1, 14).rotateX(Math.PI / 2).translate(0, BAG.height + 0.08, 0);
  const rings = [-1, 1].map((side) => new TorusGeometry(0.02, 0.003, 6, 18).rotateY(Math.PI / 2).translate(0, 0.18, side * (BAG.length / 2 + 0.008)));
  // jezdec zipu s poutkem
  const pull = new CylinderGeometry(0.004, 0.006, 0.03, 8).rotateX(Math.PI / 2).translate(0.006, BAG.height - 0.006, 0.19);
  const shade = new Mesh(new PlaneGeometry(BAG.depth * 1.5, BAG.length * 1.42).rotateX(-Math.PI / 2).translate(0, 0.0015, 0), new MeshBasicMaterial({ map: contact(), transparent: true, opacity: 0.6, depthWrite: false }));
  group.add(
    new Mesh(bagBody(), new MeshStandardMaterial({ map: bagPrint(), normalMap: cloth, roughness: 0.78, side: DoubleSide })),
    new Mesh(mergeGeometries([handle(1), handle(-1), shoulderStrap(x)]), webbing),
    new Mesh(grip, new MeshStandardMaterial({ color: '#d2622c', roughness: 0.75 })),
    new Mesh(mergeGeometries([...rings, pull]), metal),
    shade,
  );
  group.position.set(BAG.x, SHELVES[0].height, BAG.z);
  return group;
}

export function belongings(): Group {
  const cloth = towel();
  cloth.position.set(HALL.left, SHELVES[0].height, TOWEL.z);
  return new Group().add(cloth, bag());
}
