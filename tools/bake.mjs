// Předpočítá osvětlení nehybné haly sledováním paprsků a uloží ho do src/hall_light.bin.
// npm run bake [paprsků na vrchol]
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';

const BOUNCES = 5;
/** Svítivost trubice na metr délky. */
const LAMP_POWER = 5.2;
/** Body na každé trubici, ze kterých se počítá přímé světlo. */
const LAMP_POINTS = 12;
/** Poloměr vyhlazení odraženého světla [m]; přímé světlo zůstává ostré. */
const SMOOTH = 0.4;

if (isMainThread) {
  const { createServer } = await import('vite');
  const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  const { buildHall, LAMPS, MATERIALS } = await server.ssrLoadModule('/src/hall.ts');
  const { parts, occluders: all } = buildHall();
  // tenké tyče a lišty světlu prakticky nebrání, jen by výpočet zdržovaly
  const occluders = all.filter(({ min, max }) => min.map((v, i) => max[i] - v).sort((a, b) => a - b)[1] > 0.05);
  await server.close();

  const count = parts.reduce((n, [, g]) => n + g.getAttribute('position').count, 0);
  const probe = new Float32Array(new SharedArrayBuffer(count * 12));
  const normal = new Float32Array(new SharedArrayBuffer(count * 12));
  // odražené světlo lamp a zvlášť světlo z oken, které se ve hře mění podle denní doby
  const light = new Float32Array(new SharedArrayBuffer(count * 12));
  const windows = new Float32Array(new SharedArrayBuffer(count * 12));
  let offset = 0;
  for (const [, g] of parts) {
    probe.set(g.getAttribute('probe').array, offset);
    normal.set(g.getAttribute('normal').array, offset);
    offset += g.getAttribute('probe').array.length;
  }
  const lamp = new Float32Array(new SharedArrayBuffer(count * 12));
  const boxes = Float32Array.from(occluders.flatMap((o) => [...o.min, ...o.max]));
  const albedo = Float32Array.from(occluders.flatMap((o) => MATERIALS[o.material].albedo));
  const emission = Float32Array.from(occluders.flatMap((o) => MATERIALS[o.material].emission ?? [0, 0, 0]));
  const next = new Int32Array(new SharedArrayBuffer(4));
  const data = { probe, normal, light, windows, lamp, boxes, albedo, emission, lamps: LAMPS, next, count, samples: +(process.argv[2] ?? 384) };
  const started = performance.now();
  // dvě jádra zůstanou volná pro ostatní práci
  const threads = Math.max(1, availableParallelism() - 2);
  await Promise.all(Array.from({ length: threads }, () => new Promise((resolve, reject) => {
    const w = new Worker(new URL(import.meta.url), { workerData: data });
    w.on('error', reject);
    w.on('exit', resolve);
  })));

  const visible = Array.from({ length: count }, (_, i) => light[i * 3] >= 0);
  smoothBounced(light);
  smoothBounced(windows);
  for (let i = 0; i < light.length; i++) light[i] += lamp[i];

  // body schované uvnitř jiných kvádrů převezmou světlo od nejbližšího platného souseda
  offset = 0;
  let hidden = 0;
  for (const [, g] of parts) {
    const n = g.getAttribute('position').count;
    const p = g.getAttribute('position').array;
    const m = g.getAttribute('normal').array;
    const valid = [];
    for (let i = 0; i < n; i++) if (visible[offset + i]) valid.push(i);
    for (let i = 0; i < n; i++) {
      if (visible[offset + i]) continue;
      hidden++;
      let best = -1;
      let distance = Infinity;
      for (const j of valid) {
        if (m[i * 3] * m[j * 3] + m[i * 3 + 1] * m[j * 3 + 1] + m[i * 3 + 2] * m[j * 3 + 2] < 0.9) continue;
        const d = (p[i * 3] - p[j * 3]) ** 2 + (p[i * 3 + 1] - p[j * 3 + 1]) ** 2 + (p[i * 3 + 2] - p[j * 3 + 2]) ** 2;
        if (d < distance) [distance, best] = [d, j];
      }
      for (const l of [light, windows]) for (let c = 0; c < 3; c++) l[(offset + i) * 3 + c] = best < 0 ? 0 : l[(offset + best) * 3 + c];
    }
    offset += n;
  }
  // odmocniny: lampy v 16 bitech, slabší a hladké světlo z oken v 8 bitech
  const [scale, windowScale] = [light, windows].map((l) => l.reduce((a, b) => Math.max(a, b), 0));
  const out = new ArrayBuffer(8 + count * 9);
  new Float32Array(out, 0, 2).set([scale, windowScale]);
  const packed = new Uint16Array(out, 8, count * 3);
  const packedWindows = new Uint8Array(out, 8 + count * 6);
  for (let i = 0; i < packed.length; i++) {
    packed[i] = Math.round(Math.sqrt(light[i] / scale) * 65535);
    packedWindows[i] = Math.round(Math.sqrt(windows[i] / windowScale) * 255);
  }
  writeFileSync('src/hall_light.bin', Buffer.from(out));

  offset = 0;
  const averages = parts.map(([name, g]) => {
    const n = g.getAttribute('position').count;
    const sum = [0, 0, 0];
    for (let i = 0; i < n * 3; i++) sum[i % 3] += (light[offset * 3 + i] + windows[offset * 3 + i]) / n;
    offset += n;
    return `${name} ${n}: ${sum.map((v) => v.toFixed(2)).join('/')}`;
  });
  console.log(`${count} vrcholů (${hidden} skrytých), ${occluders.length} kvádrů, ${((performance.now() - started) / 1000).toFixed(1)} s, maximum ${scale.toFixed(1)}`);
  console.log(averages.join('\n'));

  /** Průměr odraženého světla ze sousedů na stejně natočené ploše ve stejné rovině. */
  function smoothBounced(light) {
    const cells = new Map();
    const key = (x, y, z) => `${x},${y},${z}`;
    const cell = (i, c) => Math.floor(probe[i * 3 + c] / SMOOTH);
    for (let i = 0; i < count; i++) {
      if (!visible[i]) continue;
      const id = key(cell(i, 0), cell(i, 1), cell(i, 2));
      if (!cells.has(id)) cells.set(id, []);
      cells.get(id).push(i);
    }
    const raw = light.slice();
    for (let i = 0; i < count; i++) {
      if (!visible[i]) continue;
      const sum = [0, 0, 0];
      let total = 0;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
        for (const j of cells.get(key(cell(i, 0) + a, cell(i, 1) + b, cell(i, 2) + c)) ?? []) {
          let d = 0;
          let off = 0;
          let same = 0;
          for (let k = 0; k < 3; k++) {
            const delta = probe[j * 3 + k] - probe[i * 3 + k];
            d += delta * delta;
            off += delta * normal[i * 3 + k];
            same += normal[j * 3 + k] * normal[i * 3 + k];
          }
          if (d > SMOOTH * SMOOTH || same < 0.9 || Math.abs(off) > 0.05) continue;
          const w = 1 - d / (SMOOTH * SMOOTH);
          total += w;
          for (let k = 0; k < 3; k++) sum[k] += raw[j * 3 + k] * w;
        }
      }
      for (let k = 0; k < 3; k++) light[i * 3 + k] = sum[k] / total;
    }
  }
} else {
  const { probe, normal, light, windows, lamp, boxes, albedo, emission, lamps, next, count, samples } = workerData;
  const boxCount = boxes.length / 6;
  let seed = 1;
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let hitAxis = 0;
  let hitBox = -1;
  /** Vzdálenost k nejbližšímu kvádru; `any` skončí u první překážky blíž než `far`. */
  const trace = (ox, oy, oz, dx, dy, dz, far, any) => {
    const ix = 1 / dx;
    const iy = 1 / dy;
    const iz = 1 / dz;
    let nearest = far;
    hitBox = -1;
    for (let b = 0, k = 0; b < boxCount; b++, k += 6) {
      const x1 = (boxes[k] - ox) * ix;
      const x2 = (boxes[k + 3] - ox) * ix;
      const y1 = (boxes[k + 1] - oy) * iy;
      const y2 = (boxes[k + 4] - oy) * iy;
      let near = x1 < x2 ? x1 : x2;
      let exit = x1 < x2 ? x2 : x1;
      let axis = 0;
      const yn = y1 < y2 ? y1 : y2;
      const yf = y1 < y2 ? y2 : y1;
      if (yn > near) { near = yn; axis = 1; }
      if (yf < exit) exit = yf;
      if (near > exit) continue;
      const z1 = (boxes[k + 2] - oz) * iz;
      const z2 = (boxes[k + 5] - oz) * iz;
      const zn = z1 < z2 ? z1 : z2;
      const zf = z1 < z2 ? z2 : z1;
      if (zn > near) { near = zn; axis = 2; }
      if (zf < exit) exit = zf;
      if (near > exit || exit < 1e-4 || near >= nearest) continue;
      hitBox = b;
      hitAxis = axis;
      if (any) return near;
      nearest = near < 0 ? 0 : near;
    }
    return nearest;
  };
  const out = [0, 0, 0];
  const outside = [0, 0, 0];
  /**
   * Přímé světlo jedné trubice, vynásobené jejich počtem (stejný jas na všechny strany kolmo k ose).
   * `closest` omezuje jas míst těsně u trubice, která by jinak v odrazech dělala světlé skvrny.
   */
  const direct = (x, y, z, nx, ny, nz, closest, l = lamps[(random() * lamps.length) | 0], along = random()) => {
    const lx = l.x - x;
    const ly = l.y - y;
    const lz = l.z + (along - 0.5) * l.length - z;
    const d2 = lx * lx + ly * ly + lz * lz;
    const d = Math.sqrt(d2);
    const cos = (lx * nx + ly * ny + lz * nz) / d;
    if (cos <= 0) return 0;
    if (trace(x, y, z, lx / d, ly / d, lz / d, d - 0.02, true) < d - 0.02) return 0;
    const sin = Math.sqrt(1 - (lz / d) ** 2);
    return (LAMP_POWER * l.length * sin * cos * lamps.length) / Math.max(d2, closest);
  };
  const LAMP_COLOR = [1, 0.97, 0.9];
  const irradiance = (px, py, pz, nx0, ny0, nz0) => {
    out.fill(0);
    outside.fill(0);
    for (let s = 0; s < samples; s++) {
      let [x, y, z, nx, ny, nz] = [px, py, pz, nx0, ny0, nz0];
      let r = 1;
      let g = 1;
      let b = 1;
      for (let bounce = 0; ; bounce++) {
        const e = bounce ? direct(x, y, z, nx, ny, nz, 1) : 0;
        out[0] += r * e * LAMP_COLOR[0];
        out[1] += g * e * LAMP_COLOR[1];
        out[2] += b * e * LAMP_COLOR[2];
        if (bounce === BOUNCES) break;
        // kosinové rozdělení: normála + bod na kouli
        // (první odraz rovnoměrně rozprostřený, aby bylo méně šumu)
        const h = (bounce ? random() : (s + random()) / samples) * 2 - 1;
        const a = (bounce ? random() : (s * 0.618034) % 1) * 2 * Math.PI;
        const q = Math.sqrt(1 - h * h);
        let dx = nx + q * Math.cos(a);
        let dy = ny + q * Math.sin(a);
        let dz = nz + h;
        const len = Math.hypot(dx, dy, dz) || 1;
        dx = dx / len || 1e-9;
        dy = dy / len || 1e-9;
        dz = dz / len || 1e-9;
        const t = trace(x, y, z, dx, dy, dz, 1e9, false);
        if (hitBox < 0 || t < 1e-4) break;
        const m = hitBox * 3;
        outside[0] += r * emission[m] * Math.PI;
        outside[1] += g * emission[m + 1] * Math.PI;
        outside[2] += b * emission[m + 2] * Math.PI;
        r *= albedo[m];
        g *= albedo[m + 1];
        b *= albedo[m + 2];
        nx = hitAxis === 0 ? -Math.sign(dx) : 0;
        ny = hitAxis === 1 ? -Math.sign(dy) : 0;
        nz = hitAxis === 2 ? -Math.sign(dz) : 0;
        x += dx * t + nx * 1e-3;
        y += dy * t + ny * 1e-3;
        z += dz * t + nz * 1e-3;
      }
    }
  };
  const inside = (x, y, z) => {
    for (let k = 0; k < boxes.length; k += 6) {
      if (x > boxes[k] && x < boxes[k + 3] && y > boxes[k + 1] && y < boxes[k + 4] && z > boxes[k + 2] && z < boxes[k + 5]) return true;
    }
    return false;
  };
  const CHUNK = 64;
  for (;;) {
    const start = Atomics.add(next, 0, CHUNK);
    if (start >= count) break;
    for (let i = start; i < Math.min(count, start + CHUNK); i++) {
      const k = i * 3;
      seed = i * 7919;
      if (inside(probe[k], probe[k + 1], probe[k + 2])) {
        light[k] = -1;
        continue;
      }
      irradiance(probe[k], probe[k + 1], probe[k + 2], normal[k], normal[k + 1], normal[k + 2]);
      let e = 0;
      for (const l of lamps) {
        for (let s = 0; s < LAMP_POINTS; s++) {
          e += direct(probe[k], probe[k + 1], probe[k + 2], normal[k], normal[k + 1], normal[k + 2], 0.06, l, (s + 0.5) / LAMP_POINTS);
        }
      }
      for (let c = 0; c < 3; c++) {
        light[k + c] = out[c] / samples;
        windows[k + c] = outside[c] / samples;
        lamp[k + c] = (e / (LAMP_POINTS * lamps.length)) * LAMP_COLOR[c];
      }
    }
  }
  parentPort.close();
}
