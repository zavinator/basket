import { CanvasTexture, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, type Texture } from 'three';
import type { SignKind } from './hall';
import { ARMHOLE, VEST } from './parrot';
import { ENDLINE_Z, FREE_THROW_Z, HALL, MIDDLE, TRIBUNE } from './physics/constants';
import { DRAGONS, KICKER, SILHOUETTES, SINGER } from './silhouettes';

function canvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return [c, c.getContext('2d')!];
}

/** Kreslené textury a jak je nakreslit znovu. */
const redraws = new Map<Texture, () => Texture>();

/** Textura, jejíž plátno se po nahrání do grafické karty uvolní; nahrát znovu jde jen s novým plátnem. */
function printed(c: HTMLCanvasElement): Texture {
  const texture = new CanvasTexture(c);
  texture.onUpdate = () => {
    const spent = texture.image as HTMLCanvasElement;
    spent.width = spent.height = 0;
  };
  return texture;
}

export function drawn(c: HTMLCanvasElement, again: () => Texture): Texture {
  const texture = printed(c);
  redraws.set(texture, again);
  return texture;
}

/** Po pádu grafiky: plátna jsou už uvolněná, nakreslí se znovu. */
export function redrawTextures(): void {
  for (const [texture, again] of [...redraws]) {
    const fresh = again();
    redraws.delete(fresh);
    texture.image = fresh.image;
    texture.needsUpdate = true;
  }
}

/** Nápis molten; jednotkou je výška písmene bez dříku, počátek vlevo na účaří, y míří dolů. */
function wordmark(ctx: CanvasRenderingContext2D): void {
  const line = (d: string) => ctx.stroke(new Path2D(d));
  const fill = (d: string) => ctx.fill(new Path2D(d));
  ctx.lineWidth = 0.29;
  line('M.15 0V-.55A.29 .3 0 0 1 .73 -.55V0M.73 -.55A.29 .3 0 0 1 1.32 -.55V0');
  // o: plamen nad miskou
  fill('M1.86 -.2C1.4 -.36 1.5 -1.04 2.16 -1.03C2.3 -.9 1.86 -.76 1.8 -.5C1.78 -.36 1.8 -.28 1.86 -.2Z');
  fill('M2.24 -1.02C2.66 -.94 2.78 -.52 2.6 -.22H2.06C2 -.4 2.36 -.4 2.42 -.6C2.46 -.76 2.36 -.88 2.24 -1.02Z');
  fill('M1.68 -.13H2.54C2.36 .1 1.86 .1 1.68 -.13Z');
  line('M2.93 0V-1.26M3.36 -1.26V-.38Q3.36 -.145 3.6 -.145H3.74M3.36 -.86H3.74');
  line('M3.92 -.46H4.71A.395 .38 0 1 0 4.6 -.24');
  line('M5.08 0V-.55A.29 .3 0 0 1 5.66 -.55V0');
}

/** Potisk míče v ekvirektangulární projekci: krytí 0–255. */
function ballPrint(w: number, h: number): Uint8ClampedArray {
  const [, ctx] = canvas(w, h);
  const radian = w / (Math.PI * 2);
  // počátek ve středu dílu, měřítko v radiánech; k pólům se projekce vodorovně roztahuje
  const at = (side: number, latitude: number, draw: () => void) => {
    ctx.save();
    ctx.translate(w * side, h / 2);
    if (side > 0.5) ctx.rotate(Math.PI);
    ctx.scale(radian, radian);
    ctx.translate(0, -latitude);
    ctx.scale(1 / Math.cos(latitude), 1);
    draw();
    ctx.restore();
  };
  const text = (label: string, width: number, height: number) => () => {
    ctx.font = 'bold 100px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.scale(width / ctx.measureText(label).width, height / 72);
    ctx.fillText(label, 0, 36);
  };
  for (const side of [0.25, 0.75]) {
    at(side, 0.26, () => {
      ctx.scale(0.168, 0.168);
      ctx.translate(-2.9, 0);
      wordmark(ctx);
    });
    at(side, -0.27, text('FIBA', 0.44, 0.19));
    at(side, -0.44, text('APPROVED', 0.44, 0.075));
    at(side, -Math.PI / 4, text('BG4500', 0.4, 0.085));
  }
  return ctx.getImageData(0, 0, w, h).data.filter((_, i) => i % 4 === 3);
}

/** Kožený dezén: výška 0–1 podle vzdálenosti od hranice nepravidelných buněk na kouli. */
function pebbles(w: number, h: number): Float32Array {
  const spacing = 0.026;
  const count = Math.round((4 * Math.PI) / (spacing * spacing));
  const reach = spacing * 1.7;
  const first = new Float32Array(w * h).fill(9);
  const second = new Float32Array(w * h).fill(9);
  const cos = Float32Array.from({ length: w }, (_, i) => Math.cos(((i + 0.5) / w) * Math.PI * 2));
  const sin = Float32Array.from({ length: w }, (_, i) => Math.sin(((i + 0.5) / w) * Math.PI * 2));
  const jitter = () => (Math.random() - 0.5) * spacing * 0.7;
  for (let n = 0; n < count; n++) {
    // rovnoměrná spirála s náhodným posunem
    const polar = Math.acos(1 - (2 * n + 1) / count);
    const theta = Math.min(Math.PI - 0.001, Math.max(0.001, polar + jitter()));
    const phi = n * Math.PI * (3 - Math.sqrt(5)) + jitter() / Math.sin(theta);
    const [x, y, z] = [Math.sin(theta) * Math.cos(phi), Math.cos(theta), Math.sin(theta) * Math.sin(phi)];
    const middle = Math.floor((phi / (Math.PI * 2)) * w);
    const top = Math.max(0, Math.floor(((theta - reach) / Math.PI) * h));
    const bottom = Math.min(h - 1, Math.ceil(((theta + reach) / Math.PI) * h));
    for (let j = top; j <= bottom; j++) {
      const rowTheta = ((j + 0.5) / h) * Math.PI;
      const [ring, height] = [Math.sin(rowTheta), Math.cos(rowTheta)];
      const half = Math.min(w / 2, Math.ceil((reach / ring / (Math.PI * 2)) * w));
      for (let i = middle - half; i < middle + half; i++) {
        const column = ((i % w) + w) % w;
        const d = (ring * cos[column] - x) ** 2 + (height - y) ** 2 + (ring * sin[column] - z) ** 2;
        const k = j * w + column;
        if (d < first[k]) {
          second[k] = first[k];
          first[k] = d;
        } else if (d < second[k]) second[k] = d;
      }
    }
  }
  return first.map((d, k) => smooth(0, 0.32, (Math.sqrt(second[k]) - Math.sqrt(d)) / spacing));
}

/** Úhlová vzdálenost od švu kolem oválného dílu se středem na ose `u`; uvnitř dílu je kladná. */
function ovalSeam(u: number, v: number): number {
  // hyperbola odměřená z fotografie míče Molten BG4500
  const root = Math.sqrt(0.16 + 1.18 * v * v);
  const slope = (1.18 * v) / root;
  return (u - root) / Math.sqrt(1 + slope * slope - (u - slope * v) ** 2);
}

/** Barva a výškový reliéf míče Molten BG4500 (12 dílů) v ekvirektangulární projekci. */
export function ballTextures(w: number): { map: Texture; bump: Texture } {
  const h = w / 2;
  const [colorCanvas, colorCtx] = canvas(w, h);
  const [bumpCanvas, bumpCtx] = canvas(w, h);
  const color = colorCtx.createImageData(w, h);
  const bump = bumpCtx.createImageData(w, h);
  const print = ballPrint(w, h);
  const grain = pebbles(w, h);
  for (let j = 0; j < h; j++) {
    const theta = ((j + 0.5) / h) * Math.PI;
    const y = Math.abs(Math.cos(theta));
    for (let i = 0; i < w; i++) {
      const z = Math.abs(Math.sin(theta) * Math.sin(((i + 0.5) / w) * Math.PI * 2));
      // dvě hlavní kružnice a čtyři ovály; mezi ovály zbývá světlý pás
      const [front, top] = [ovalSeam(z, y), ovalSeam(y, z)];
      const seam = Math.min(y, z, Math.abs(front), Math.abs(top));
      const groove = smooth(0.026, 0.017, seam);
      const ink = (print[j * w + i] / 255) * (1 - groove);
      const pebble = grain[j * w + i];
      const shade = (0.9 + 0.1 * pebble) * (1 - ink) * (1 - groove);
      const [red, green, blue] = front < 0 && top < 0 ? [226, 218, 196] : [190, 62, 36];
      const k = (j * w + i) * 4;
      const dark = 24 * ink + 44 * groove;
      color.data[k] = red * shade + dark;
      color.data[k + 1] = green * shade + dark;
      color.data[k + 2] = blue * shade + dark * 0.9;
      // díly se ke švům oblí
      const height = 130 + 70 * smooth(0.02, 0.07, seam) + pebble * 45 * (1 - groove) - ink * 18;
      bump.data[k] = bump.data[k + 1] = bump.data[k + 2] = height;
      color.data[k + 3] = bump.data[k + 3] = 255;
    }
  }
  colorCtx.putImageData(color, 0, 0);
  bumpCtx.putImageData(bump, 0, 0);
  const bumpMap = printed(bumpCanvas);
  const map = drawn(colorCanvas, () => {
    const fresh = ballTextures(w);
    bumpMap.image = fresh.bump.image;
    bumpMap.needsUpdate = true;
    return fresh.map;
  });
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return { map, bump: bumpMap };
}

function smooth(edge0: number, edge1: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Mořené plochy a čáry všech sportů na bližší polovině hřiště; kresbu dřeva přidává až shader podlahy. */
export function courtPaint(size: number): Texture {
  const width = TRIBUNE.x - HALL.left;
  const depth = MIDDLE - HALL.backZ;
  const [c, ctx] = canvas(size, Math.round((size * depth) / width));
  ctx.scale(size / width, size / width);
  ctx.translate(-HALL.left, -HALL.backZ);
  const line = 0.05;
  const far = MIDDLE + 1;
  const side = 7;
  const middle = MIDDLE;
  const top = FREE_THROW_Z - line / 2;
  const teal = '#28585a';
  const fill = (color: string, x0: number, z0: number, x1: number, z1: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(x0, z0, x1 - x0, z1 - z0);
  };
  const path = (...points: [number, number][]) => {
    ctx.beginPath();
    points.forEach(([x, z]) => ctx.lineTo(x, z));
    ctx.stroke();
  };
  fill(teal, HALL.left, HALL.backZ, TRIBUNE.x, far);
  fill('#c49c66', -side, ENDLINE_Z, side, far);
  fill('#b85a20', -4.5, middle - 9, 4.5, far);
  fill(teal, -2.45, ENDLINE_Z, 2.45, top);

  ctx.lineWidth = 0.04;
  // badminton: na každé polovině jedno hřiště napříč halou, 13,4 x 6,1 m
  ctx.strokeStyle = '#1f3f78';
  const badminton = middle - 6.1;
  for (const z of [-3.05, -2.59, 2.59, 3.05]) path([-6.7, badminton + z], [6.7, badminton + z]);
  for (const s of [-1, 1]) {
    for (const x of [1.98, 5.94, 6.7]) path([s * x, badminton - 3.05], [s * x, badminton + 3.05]);
    path([s * 1.98, badminton], [s * 6.7, badminton]);
  }
  // tenis
  ctx.strokeStyle = '#a3211f';
  path([-5.49, far], [-5.49, middle - 11.89], [5.49, middle - 11.89], [5.49, far]);
  path([-4.11, middle - 11.89], [-4.11, far]);
  path([4.11, middle - 11.89], [4.11, far]);
  // volejbal a podélná čára, která vede i přes znak
  ctx.strokeStyle = '#d9b640';
  ctx.lineWidth = line;
  path([-4.5, far], [-4.5, middle - 9], [4.5, middle - 9], [4.5, far]);
  for (const z of [3, 6.3]) path([-4.5, middle - z], [4.5, middle - z]);
  path([0, middle - 6.3], [0, middle]);

  // basketbal
  ctx.strokeStyle = '#e9e7de';
  ctx.strokeRect(-2.45 + line / 2, ENDLINE_Z, 4.9 - line, top - ENDLINE_Z);
  path([-side, far], [-side, ENDLINE_Z - line / 2], [side, ENDLINE_Z - line / 2], [side, far]);
  const arc = (r: number, z: number, from: number, to: number) => {
    ctx.beginPath();
    ctx.arc(0, z, r, from, to);
    ctx.stroke();
  };
  arc(1.8 - line / 2, top, 0, Math.PI);
  arc(1.25 + line / 2, 0, 0, Math.PI);
  // trojkový oblouk 6,75 m s rovnými úseky 0,9 m od postranní čáry
  const corner = side - 0.9 - line / 2;
  const angle = Math.acos(corner / (6.75 - line / 2));
  arc(6.75 - line / 2, 0, angle, Math.PI - angle);
  // středový kruh a půlicí čára
  ctx.beginPath();
  ctx.arc(0, middle, 1.8 - line / 2, 0, 7);
  ctx.fillStyle = teal;
  ctx.fill();
  ctx.stroke();
  path([-side, middle], [side, middle]);
  for (const s of [-1, 1]) {
    path([s * corner, ENDLINE_Z], [s * corner, Math.sin(angle) * 6.75]);
    // značky doskoku podél vymezeného území
    for (const d of [1.75, 3.0, 3.85, 4.7]) {
      const x = s > 0 ? 2.45 : -2.55;
      fill('#e9e7de', x, ENDLINE_Z + d, x + 0.1, ENDLINE_Z + d + (d === 3.0 ? 0.4 : line));
    }
  }
  const t = drawn(c, () => courtPaint(size));
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}

export function boardMarkings(): Texture {
  const [c, ctx] = canvas(1024, 597);
  const s = 1024 / 1.8;
  ctx.scale(s, s);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 0.05;
  ctx.strokeRect(0.025, 0.025, 1.75, 1.0);
  // vnitřní obdélník 0,59 x 0,45 m, spodní hrana v úrovni obruče
  ctx.strokeRect(0.9 - 0.295 + 0.025, 1.05 - 0.15 - 0.45 + 0.025, 0.54, 0.4);
  const t = drawn(c, () => boardMarkings());
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Obrázek na zeď: cedule, vývěska, dres, taktická tabule, kryty reproduktorů a větráků, siluety. */
export function sign(kind: SignKind): Texture {
  const [c, ctx] = canvas(...SIGN_SIZE[kind]);
  const { width: w, height: h } = c;
  const fill = (color: string, x: number, y: number, width: number, height: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, width, height);
  };
  const disc = (color: string, x: number, y: number, r: number) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  if (kind === 'exit') {
    fill('#f1f1ec', 0, 0, w, h);
    ctx.fillStyle = '#0d7a45';
    ctx.beginPath();
    ctx.roundRect(9, 9, 238, 153, 12);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 46px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ÚNIKOVÝ', 128, 80, 210);
    ctx.fillText('VÝCHOD', 128, 134, 210);
  } else if (kind === 'notice') {
    fill('#f1f1ec', 0, 0, w, h);
    fill('#5b5f66', 60, 28, 136, 12);
    for (let y = 64; y < 320; y += 14) ctx.fillRect(28, y, y % 5 ? 200 : 120, 5);
  } else if (kind === 'jersey') {
    drawJersey(ctx, w, h);
  } else if (kind === 'tactics') {
    fill('#ecebe4', 0, 0, w, h);
    ctx.strokeStyle = '#4b5560';
    ctx.lineWidth = 3;
    ctx.strokeRect(22, 22, w - 44, h - 44);
    ctx.beginPath();
    ctx.moveTo(w / 2, 22);
    ctx.lineTo(w / 2, h - 22);
    ctx.stroke();
    const arc = (x: number, r: number, a: number, b: number) => {
      ctx.beginPath();
      ctx.arc(x, h / 2, r, a, b);
      ctx.stroke();
    };
    arc(w / 2, 34, 0, Math.PI * 2);
    for (const [x, side] of [[22, 1], [w - 22, -1]]) {
      ctx.strokeRect(x, h / 2 - 46, side * 104, 92);
      arc(x + side * 104, 34, 0, Math.PI * 2);
      arc(x + side * 28, 122, side > 0 ? -Math.PI / 2 : Math.PI / 2, side > 0 ? Math.PI / 2 : Math.PI * 1.5);
    }
    // magnety a zbytky nákresu fixem
    [['#c22a20', 70, 48], ['#c22a20', 92, 62], ['#c22a20', 66, 78], ['#1f4aa0', 110, 46], ['#1f4aa0', 128, 66], ['#1c1c1c', 350, 190]].forEach(([color, x, y]) => disc(color as string, +x, +y, 7));
    ctx.strokeStyle = '#b23a2e';
    ctx.beginPath();
    ctx.moveTo(330, 90);
    ctx.quadraticCurveTo(390, 60, 440, 120);
    ctx.moveTo(300, 210);
    ctx.quadraticCurveTo(360, 240, 420, 180);
    ctx.stroke();
  } else if (kind === 'speaker') {
    fill('#0b0c0d', 0, 0, w, h);
    // měniče prosvítající za děrovaným krytem
    for (let i = 0; i < 6; i++) {
      disc('#1d1f21', w / 2, 62 + i * 78, 38);
      disc('#101112', w / 2, 62 + i * 78, 28);
      disc('#27292b', w / 2, 62 + i * 78, 11);
    }
    ctx.fillStyle = 'rgba(120,124,128,0.33)';
    for (let y = 4; y < h; y += 6) for (let x = 4 + (y % 12 ? 3 : 0); x < w; x += 6) ctx.fillRect(x, y, 3, 3);
    fill('#b9bdc0', w / 2 - 14, h - 16, 28, 7);
  } else if (kind === 'fan') {
    fill('#1a3f86', 0, 0, w, h);
    disc('#07080a', w / 2, h / 2, 112);
    ctx.fillStyle = '#3a3e43';
    for (let i = 0; i < 5; i++) {
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate((i * Math.PI * 2) / 5);
      ctx.beginPath();
      ctx.ellipse(16, -58, 24, 46, 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    disc('#6a6f74', w / 2, h / 2, 22);
    ctx.strokeStyle = '#8a9096';
    ctx.lineWidth = 2;
    for (const r of [45, 70, 95, 111]) {
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (kind === 'vent') {
    fill('#aeb9c0', 0, 0, w, h);
    for (let x = 14; x < w - 10; x += 12) fill('#2b3238', x, 12, 6, h - 24);
  } else if (kind === 'corkboard') {
    drawCorkboard(ctx, w, h);
  } else if (kind === 'radiator') {
    fill('#e9e7e1', 0, 0, w, h);
    for (let x = 14; x < w - 10; x += 17) {
      fill('#bdbab2', x, 20, 5, h - 40);
      fill('#fbfaf6', x + 5, 20, 4, h - 40);
    }
    fill('#c9c6be', 0, 11, w, 3);
  } else if (kind === 'waste') {
    ctx.textAlign = 'center';
    ctx.font = 'bold 38px Arial, sans-serif';
    ['S M Ě S', 'P L A S T'].forEach((text, i) => {
      fill('#f3f3f0', i * 336, 8, 160, 112);
      ctx.fillStyle = '#3a3f4a';
      ctx.fillText(text, i * 336 + 80, 78, 124);
    });
  } else if (kind === 'fire') {
    fill('#c4161c', 0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.fill(new Path2D('M30 44 Q30 32 42 32 Q54 32 54 44 V112 H30 Z M36 20 H56 V28 H36 Z M54 22 L70 34 L64 40 L52 29 Z M86 112 Q66 100 74 78 Q80 84 82 88 Q80 62 98 46 Q96 66 108 80 Q118 100 98 112 Q104 98 94 88 Q94 100 86 112 Z'));
  } else if (kind === 'label') {
    fill('#b3150f', 0, 0, w, h);
    ctx.fillStyle = '#f2eee8';
    ctx.textAlign = 'center';
    ctx.font = 'bold 21px Arial, sans-serif';
    ctx.fillText('HASICÍ', 64, 34, 112);
    ctx.fillText('PŘÍSTROJ', 64, 58, 112);
    for (let i = 0; i < 3; i++) {
      ctx.fillRect(12, 76 + i * 50, 40, 40);
      for (let y = 0; y < 4; y++) ctx.fillRect(60, 80 + i * 50 + y * 9, y % 2 ? 44 : 56, 4);
    }
    for (let y = 240; y < 340; y += 10) ctx.fillRect(12, y, y % 20 ? 104 : 84, 4);
  } else if (kind === 'plant') {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    // fíkus: převislé větvičky se špičatými listy, vzadu tmavší, mezi nimi prosvítá zeď
    ctx.lineCap = 'round';
    const twigs = 150;
    for (let i = 0; i < twigs; i++) {
      const [a, r] = [random() * Math.PI * 2, Math.sqrt(random())];
      let x = w / 2 + Math.cos(a) * r * w * 0.36;
      let y = h * 0.5 + Math.sin(a) * r * h * 0.36;
      let angle = random() * Math.PI * 2;
      const light = 0.45 + (i / twigs) * 0.75;
      for (let n = 0; n < 9; n++) {
        const [x0, y0] = [x, y];
        x += Math.cos(angle) * 9;
        y += Math.sin(angle) * 9;
        // větvička se vahou ohýbá dolů
        angle += Math.cos(angle) * 0.2;
        ctx.strokeStyle = '#2c2a1c';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x, y);
        ctx.stroke();
        const shade = light * (0.7 + random() * 0.6);
        ctx.fillStyle = `rgb(${30 * shade},${60 * shade},${28 * shade})`;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle + (n % 2 ? 0.8 : -0.8) + (random() - 0.5) * 0.5);
        ctx.fill(new Path2D('M0 0Q9 -7 23 0Q9 7 0 0Z'));
        ctx.restore();
      }
    }
  } else if (kind === 'anniversary') {
    fill('#f3f3f1', 0, 0, w, h);
    ctx.fillStyle = '#ecd9b8';
    ctx.beginPath();
    ctx.ellipse(20, h - 60, 110, 150, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ctx.strokeStyle = '#1d2530';
    // obrys města s kostelem a zvonicí
    ctx.lineWidth = 6;
    ctx.stroke(new Path2D('M92 176 H420 M128 172 V160 H146 V110 L142 104 L164 74 V60 V74 L186 104 L182 110 V160 H206 M206 172 L226 152 L262 146 L276 162 L296 140 L318 128 V84 L312 78 L338 50 V24 V50 L364 78 L358 84 V128 L384 144 V172'));
    ctx.textAlign = 'center';
    ctx.font = '900 118px system-ui, sans-serif';
    ctx.fillStyle = '#c2551f';
    ctx.fillText('90 LET', w / 2, 284, 326);
    ctx.fillStyle = '#1d2530';
    ctx.font = '900 56px system-ui, sans-serif';
    ctx.fillText('BASKETBALU', w / 2, 340, 326);
    ctx.fillRect(92, 352, 328, 7);
    ctx.stroke(new Path2D('M126 360 A130 116 0 0 0 386 360 M150 362 Q250 420 362 362 M200 362 Q196 430 226 466 M300 362 Q256 400 262 472'));
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText('1932 · V ČESKÉM BRODĚ · 2022', w / 2, 516, 326);
  } else if (kind === 'dragons') {
    fill('#11151f', 0, 0, w, h);
    ctx.fillStyle = '#d2622c';
    ctx.fill(new Path2D(DRAGONS.orange), 'evenodd');
    ctx.fillStyle = '#eeeef2';
    ctx.fill(new Path2D(DRAGONS.white), 'evenodd');
  } else {
    ctx.scale(2, 2);
    ctx.fillStyle = '#5f7c98';
    ctx.fill(smoothed(SILHOUETTES[kind].path), 'evenodd');
  }
  const t = drawn(c, () => sign(kind));
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Vyhladí schodky obkresleného obrysu; dlouhé rovné hrany a jejich rohy zůstanou. */
function smoothed(path: string): Path2D {
  const out = new Path2D();
  for (const part of path.split('Z')) {
    const points = [...part.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    if (points.length < 3) continue;
    const at = (i: number) => points[(i + points.length) % points.length];
    const gap = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const soft = points.map((p, i) => (Math.max(gap(p, at(i - 1)), gap(p, at(i + 1))) < 14 ? [0, 1].map((k) => (at(i - 1)[k] + 2 * p[k] + at(i + 1)[k]) / 4) : p));
    soft.forEach((p, i) => {
      const towards = (q: number[]) => {
        const t = Math.min(0.5, 4 / gap(p, q));
        return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t] as const;
      };
      out.lineTo(...towards(soft[(i + soft.length - 1) % soft.length]));
      out.quadraticCurveTo(p[0], p[1], ...towards(soft[(i + 1) % soft.length]));
    });
    out.closePath();
  }
  return out;
}

const SIGN_SIZE: Record<SignKind, [number, number]> = {
  exit: [256, 171], notice: [256, 358], jersey: [512, 687], tactics: [512, 307], speaker: [96, 512], fan: [256, 256], vent: [512, 64], reach: [SILHOUETTES.reach.width * 2, 1024],
  spike: [SILHOUETTES.spike.width * 2, 1024], badminton: [SILHOUETTES.badminton.width * 2, 1024],
  plant: [512, 460], anniversary: [512, 546], dragons: [512, 512],
  corkboard: [1536, 1097], radiator: [1024, 323], waste: [496, 128], fire: [128, 128], label: [128, 361],
};

/** Znak a název oddílu ve středovém kruhu; průhledný obrázek 3,6 × 3,6 m. */
export function centreEmblem(): Texture {
  const [c, ctx] = canvas(1024, 1024);
  const white = '#e4e4dc';
  const [navy, red, gold, black] = ['#1c4074', '#b0301f', '#d9b95c', '#14161a'];
  ctx.translate(512, 512);
  ctx.fillStyle = white;
  ctx.font = 'bold 138px Rockwell, "Roboto Slab", Georgia, serif';
  ctx.textAlign = 'center';
  // text po oblouku: nahoře čte po směru hodin, dole proti
  const around = (text: string, radius: number, top: boolean) => {
    const widths = [...text].map((s) => ctx.measureText(s).width + 10);
    const total = widths.reduce((a, b) => a + b, 0);
    let at = -total / 2;
    [...text].forEach((s, i) => {
      const angle = (at + widths[i] / 2) / (radius + (top ? 45 : -45));
      ctx.save();
      ctx.rotate(top ? angle : -angle);
      ctx.fillText(s, 0, top ? -radius : radius);
      ctx.restore();
      at += widths[i];
    });
  };
  around('TJ Slavoj', 345, true);
  around('Český Brod', 445, false);

  const rect = (color: string, x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  const draw = (color: string, d: string, width = 0) => {
    if (width) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke(new Path2D(d));
    } else {
      ctx.fillStyle = color;
      ctx.fill(new Path2D(d));
    }
  };
  /** Spáry zdiva s vazbou na půl cihly. */
  const bricks = (x0: number, y0: number, x1: number, y1: number, w: number, h: number) => {
    for (let y = y0, row = 0; y < y1; y += h, row++) {
      draw(black, `M${x0} ${y}H${x1}`, 1.6);
      for (let x = x0 + (row % 2 ? w / 2 : w); x < x1; x += w) draw('#a9a9ae', `M${x} ${y}V${Math.min(y + h, y1)}`, 1.6);
    }
  };
  // městský znak podle podlahy v hale: věž s hodinami mezi dvěma štíty nad hradbou s otevřenou bránou
  ctx.lineCap = ctx.lineJoin = 'round';
  const shield = new Path2D('M-170 -229H170V30C170 130 100 201 0 201C-100 201 -170 130 -170 30Z');
  ctx.save();
  ctx.clip(shield);
  rect(navy, -170, -229, 340, 430);
  for (const x of [-22, 22]) draw(white, `M${x} -208h.1`, 13);
  draw(red, 'M-23 -197H23L31 -170H-31Z');
  for (const y of [-190, -183.5, -177]) draw(black, `M${-24 - (y + 197) * 0.3} ${y}H${24 + (y + 197) * 0.3}`, 1.8);
  rect(red, -43, -170, 86, 39);
  draw(black, 'M-23 -197H23L31 -170H43V-131H-43V-170H-31Z', 2);
  for (const x of [-26, 0, 26]) for (const y of [-160, -154, -148]) draw(black, `M${x - 3} ${y}h6`, 2.4);
  rect(white, -37, -131, 74, 166);
  bricks(-37, -118, 37, 34, 26, 13);
  draw(black, 'M-37 -131V34M37 -131V34', 2);
  rect(white, -20, -100, 40, 58);
  draw(black, 'M-20 -100H20V-42H-20Z', 2);
  for (const x of [-15, 2]) for (const y of [-95, -69]) rect(black, x, y, 13, 22);
  draw(white, 'M-21 -12a21 21 0 1 0 42 0a21 21 0 1 0 -42 0Z');
  draw('#6d6f72', 'M-21 -12a21 21 0 1 0 42 0a21 21 0 1 0 -42 0Z', 3);
  // hradba s cimbuřím
  rect(white, -170, 55, 340, 150);
  for (let x = -161; x < 170; x += 37) {
    rect(white, x, 34, 25, 24);
    rect(red, x, 34, 25, 8);
  }
  bricks(-170, 80, 170, 201, 34, 15);
  draw(black, 'M-170 66H170M-170 71H170', 1.8);
  draw(black, 'M-36 205V112Q-32 84 0 69Q32 84 36 112V205Z');
  draw(white, 'M-18 84V128M0 72V128M18 84V128M-32 92H32M-35 106H35M-35 120H35', 4.5);
  for (const s of [-1, 1]) {
    ctx.save();
    ctx.scale(s, 1);
    const leaf = 'M36 120Q50 92 76 74L72 190L33 199Z';
    draw('#c3a257', leaf);
    draw(black, `${leaf}M38 128L64 117M36 180L63 168`, 2);
    draw(black, 'M39 128L62 118M37 180L61 169', 5);
    ctx.restore();
  }
  for (const [x, color] of [[-107, gold], [107, red]] as const) {
    ctx.save();
    ctx.translate(x, -52);
    const small = 'M-58 -73H58V14C58 48 32 73 0 73C-32 73 -58 48 -58 14Z';
    draw(color, small);
    draw(black, small, 3);
    if (color === gold) {
      // dvouhlavá orlice: pera křídel, ocas, tělo a hlavy se zlatými zobáky
      for (const s of [-1, 1]) {
        ctx.save();
        ctx.scale(s, 1);
        for (const [tx, ty] of [[51, -62], [53, -45], [52, -29], [50, -12], [45, 4], [31, 12]]) draw(black, `M13 -26Q${tx * 0.55} ${ty * 0.45 - 14} ${tx} ${ty}`, 7.5);
        draw(black, 'M6 -30Q8 -48 15 -54', 9);
        draw(black, 'M15 -54h.1', 13);
        draw(gold, 'M20 -56h.1', 3);
        draw('#c3a257', 'M23 -51Q27 -46 23 -41', 4);
        draw(black, 'M7 6Q18 16 14 26', 7);
        draw(white, 'M14 28L30 32M14 28L26 38M14 28L12 38', 2.6);
        draw(black, 'M3 26Q10 42 20 54M1 26L6 62', 7);
        ctx.restore();
      }
      draw(black, 'M0 -42C20 -40 20 -8 0 18C-20 -8 -20 -40 0 -42Z');
    } else {
      // český lev ve skoku
      draw(white, 'M12 22C46 24 42 -6 29 -12C18 -22 24 -52 40 -50Q50 -44 40 -38', 6);
      draw(white, 'M-4 -18Q-22 -28 -30 -42L-36 -54M-4 -6Q-20 4 -40 0', 9);
      draw(white, 'M-40 -56L-34 -60M-30 -58L-36 -54M-46 -4L-40 0L-46 6', 4);
      draw(white, 'M2 -22C-6 -4 4 6 9 22', 21);
      draw(white, 'M4 24Q-14 26 -14 38L-28 50M14 24Q24 38 8 48L-2 60', 9);
      draw(white, 'M-34 48L-26 54M-8 60L4 62', 5);
      draw(white, 'M2 -38h.1', 24);
      draw(white, 'M-10 -38L-16 -34', 6);
      draw(gold, 'M-8 -50L-6 -58L0 -52L4 -60L8 -52L14 -57L13 -49Z');
      draw(red, 'M-3 -41h.1', 3.5);
      draw(red, 'M8 -30Q14 -20 10 -10M-2 -22Q4 -14 2 -4', 1.6);
    }
    ctx.restore();
  }
  ctx.restore();
  ctx.strokeStyle = black;
  ctx.lineWidth = 6;
  ctx.stroke(shield);
  // podélná žlutá čára vede i přes znak
  rect('#d9b640', -500, -7, 1000, 14);
  const t = drawn(c, () => centreEmblem());
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}

/** Korková nástěnka s plakáty podle fotografie; kreslí se v jejích rozměrech 1536 × 1097, drobný text je jen naznačený. */
function drawCorkboard(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.fillStyle = '#a97e52';
  ctx.fillRect(0, 0, w, h);
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 16000; i++) {
    const [tone, size] = [random(), 1 + random() * random() * 6];
    ctx.fillStyle = tone < 0.5 ? 'rgba(96,58,26,0.32)' : tone < 0.97 ? 'rgba(206,154,100,0.32)' : 'rgba(38,20,8,0.7)';
    ctx.fillRect(random() * w, random() * h, size, size * (0.5 + random()));
  }
  /** List papíru se stínem; `draw` kreslí v jeho vlastních souřadnicích. */
  const sheet = (x: number, y: number, width: number, height: number, color: string, tilt: number, draw: () => void) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 9;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
    draw();
    // papír je nepatrně prohnutý, světlo po něm klouže
    const sheen = ctx.createLinearGradient(0, 0, width, height);
    sheen.addColorStop(0, 'rgba(255,255,255,0.08)');
    sheen.addColorStop(0.5, 'rgba(0,0,0,0.03)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.12)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  };
  const fill = (color: string, x: number, y: number, width: number, height: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, width, height);
  };
  const lines = (color: string, x: number, y: number, width: number, count: number, step: number) => {
    for (let i = 0; i < count; i++) fill(color, x, y + i * step, width * (0.6 + 0.4 * random()), step * 0.3);
  };
  const text = (value: string, x: number, y: number, size: number, color: string, max: number, weight = 'bold') => {
    ctx.fillStyle = color;
    ctx.font = `${weight} ${size}px system-ui, sans-serif`;
    ctx.fillText(value, x, y, max);
  };
  const dragon = (x: number, y: number, size: number, letters: string, body: string) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 512, size / 512);
    ctx.fillStyle = letters;
    ctx.fill(new Path2D(DRAGONS.white), 'evenodd');
    ctx.fillStyle = body;
    ctx.fill(new Path2D(DRAGONS.orange), 'evenodd');
    ctx.restore();
  };
  const [black, orange, berry] = ['#17181b', '#dd7a2a', '#a53a5c'];

  sheet(55, 183, 536, 348, '#b04468', 0, () => {
    text('Další oblasti, se kterými Vám', 23, 36, 13, '#f3dfe6', 180);
    text('dokážeme pomoci:', 23, 52, 13, '#f3dfe6', 120);
    lines('#d9aebd', 38, 78, 190, 5, 17.5);
    ['SPOLUPRÁCE', 'TJ SLAVOJ ČESKÝ BROD', 'S ŘEDITELSTVÍM'].forEach((row, i) => text(row, 308, 38 + i * 23, 19, '#ffffff', 212, '600'));
    fill('#c07f94', 307, 144, 1, 184);
    fill('#c07f94', 307, 327, 84, 1);
    lines('#d9aebd', 17, 270, 130, 3, 18);
    ctx.fillStyle = '#2c5fa6';
    ctx.beginPath();
    ctx.arc(497, 326, 20, 0, 7);
    ctx.fill();
    text('TJ SLAVOJ', 480, 319, 7, '#f2d34a', 34);
    fill('#e8e8ea', 490, 322, 14, 12);
  });
  sheet(53, 535, 536, 354, '#efeef0', 0.003, () => {
    fill('#c2b9bf', 8, 6, 520, 338);
    text('POJIŠTĚNÍ', 22, 40, 25, berry, 130);
    text('PRO SPORTOVCE', 22, 61, 25, black, 198);
    lines('#6d666c', 27, 74, 72, 7, 8);
    text('PRO KLUB JE DŮLEŽITÉ', 318, 34, 14, black, 152);
    text('SE KOMPLEXNĚ POSTARAT', 318, 50, 14, berry, 178);
    text('O SVÉ HRÁČE.', 318, 66, 14, berry, 96);
    lines('#77707a', 318, 82, 194, 8, 7.6);
    lines(berry, 316, 238, 128, 2, 12);
    lines(berry, 316, 276, 172, 3, 11);
    ctx.save();
    ctx.translate(40, 117);
    ctx.fillStyle = black;
    ctx.fill(new Path2D(KICKER), 'evenodd');
    ctx.restore();
    for (const [x, y] of [[184, 153], [262, 158], [105, 176], [276, 194], [270, 226], [256, 262], [212, 296], [112, 304]]) {
      lines('#4a444b', x, y, 46, 2, 7);
      fill(berry, x + 6, y + 14, 28, 2.4);
    }
  });
  sheet(628, 184, 189, 492, '#ab979d', 0, () => {
    // světlé záhlaví s vlnou a listy
    ctx.fillStyle = '#e9e4e4';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(189, 0);
    ctx.lineTo(189, 62);
    ctx.bezierCurveTo(130, 40, 120, 74, 70, 72);
    ctx.bezierCurveTo(40, 72, 20, 88, 0, 74);
    ctx.fill();
    const branch = (x: number, y: number, size: number, turn: number, color: string) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(turn);
      ctx.fillStyle = color;
      for (let i = 0; i < 9; i++) {
        ctx.beginPath();
        ctx.ellipse((i % 2 ? 1 : -1) * size * 0.42, -i * size * 0.42, size * 0.45, size * 0.2, i % 2 ? -0.6 : 0.6, 0, 7);
        ctx.fill();
      }
      ctx.restore();
    };
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, 189, 492);
    ctx.clip();
    branch(186, 60, 25, -0.15, '#3b3038');
    branch(172, 128, 25, -0.7, '#3b3038');
    branch(12, 214, 24, 0.35, '#b5a0a5');
    ctx.restore();
    text('wellness', 13, 41, 31, '#3c3439', 132, '300');
    for (const [title, y, rows] of [['PRAVIDELNÉ ČASY', 94, 5], ['INDIVIDUÁLNÍ VSTUP', 158, 7]] as const) {
      text(title, 20, y, 8.5, '#ffffff', 80);
      for (let i = 0; i < rows; i++) {
        fill('#cfc3c6', 18, y + 18 + i * 7.2, 150, 0.8);
        lines('#d9cfd2', 20, y + 14 + i * 7.2, 24, 1, 7);
        lines('#d9cfd2', 88, y + 14 + i * 7.2, 40, 1, 7);
      }
    }
    for (const y of [248, 296, 338, 386, 430]) {
      lines('#ffffff', 8, y, 130, 1, 9);
      for (let i = 0; i < 4; i++) {
        fill('#c3b6ba', 8, y + 8 + i * 8.6, 172, 0.8);
        for (let k = 0; k < 5; k++) lines('#d9cfd2', 10 + k * 35, y + 11 + i * 8.6, 20, 1, 6);
      }
    }
  });
  sheet(1127, 93, 382, 510, '#e9e7e9', 0.003, () => {
    text('KLUBOVÝ E-SHOP OTEVŘEN', 6, 46, 26, black, 366, '800');
    text('POZOR, JEN NA 221 DNÍ!', 206, 62, 12, orange, 150);
    dragon(112, 42, 160, black, orange);
    // paprsky a hvězdičky kolem znaku
    ctx.strokeStyle = orange;
    ctx.lineWidth = 2;
    for (const [x, y, dx, dy] of [[26, 82, 26, 24], [38, 78, 18, 26], [28, 98, 24, 10], [352, 74, -28, 22], [354, 90, -26, 12], [340, 74, -16, 18], [306, 142, 48, 34], [322, 140, 36, 24], [34, 190, 22, -36], [48, 188, 20, -32]]) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + dx, y + dy);
      ctx.stroke();
    }
    ctx.fillStyle = black;
    for (const [x, y, r] of [[344, 118, 9], [61, 80, 4], [18, 116, 3], [33, 161, 4], [362, 150, 3]]) {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) ctx.lineTo(x + Math.sin(i * Math.PI / 5) * (i % 2 ? r * 0.42 : r), y - Math.cos(i * Math.PI / 5) * (i % 2 ? r * 0.42 : r));
      ctx.fill();
    }
    /** Mikina nebo tričko; výkres 78 × 96. */
    const hoodie = new Path2D('M26 8Q39 -4 52 8L62 14Q72 18 75 36L78 90L66 92L64 96H14L12 92L0 90L3 36Q6 18 16 14Z');
    const shirt = new Path2D('M24 4Q39 14 54 4L68 10L78 34L64 40L62 92H16L14 40L0 34L10 10Z');
    const tank = new Path2D('M24 4Q39 12 54 4L62 8V92H16V8Z');
    const wear = (shape: Path2D, color: string, x: number, y: number, size: number, letters: string, body: string) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(size, size);
      ctx.fillStyle = color;
      ctx.fill(shape);
      ctx.strokeStyle = 'rgba(120,120,128,0.45)';
      ctx.lineWidth = 0.8;
      ctx.stroke(shape);
      ctx.fillStyle = 'rgba(0,0,0,0.14)';
      ctx.fillRect(18, 40, 2.4, 50);
      ctx.fillRect(58, 40, 2.4, 50);
      dragon(20, 26, 38, letters, body);
      ctx.restore();
    };
    wear(hoodie, '#141416', 27, 174, 1, '#f1f1ef', orange);
    wear(hoodie, orange, 151, 174, 1, black, black);
    wear(hoodie, '#e6e4e8', 276, 170, 1, '#a9a7ac', orange);
    fill(orange, 4, 281, 374, 1.4);
    text('LETOŠNÍ NOVINKY', 134, 304, 11.5, black, 116);
    wear(shirt, '#dcdade', 40, 322, 0.72, '#8b8a90', orange);
    wear(tank, '#d4622a', 162, 322, 0.72, black, black);
    wear(shirt, '#141416', 288, 322, 0.72, '#f1f1ef', orange);
    for (const x of [22, 148, 272]) lines('#55565b', x, 408, 84, 1, 10);
    text('Objednávky končí', 22, 447, 16, black, 162, '800');
    text('29. října', 22, 465, 16, black, 72, '800');
    lines('#55565b', 22, 480, 120, 1, 11);
    fill(orange, 222, 433, 70, 12);
    // jen vzor připomínající čtvercový kód
    ctx.fillStyle = black;
    for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) if (random() < 0.5) ctx.fillRect(300 + i * 2.9, 427 + j * 2.9, 2.9, 2.9);
    for (const [x, y] of [[300, 427], [341, 427], [300, 468]]) {
      fill(black, x, y, 17, 17);
      fill('#e9e7e9', x + 3, y + 3, 11, 11);
      fill(black, x + 5.5, y + 5.5, 6, 6);
    }
    // přehyb papíru
    fill('rgba(0,0,0,0.05)', 0, 255, 382, 3);
  });
  sheet(1204, 629, 272, 326, '#ecebe7', 0.004, () => {
    ctx.translate(6, 5);
    ctx.scale(260 / 256, 315 / 316);
    fill('#dcae14', 0, 0, 256, 316);
    for (const [color, path] of SINGER) {
      ctx.fillStyle = color;
      ctx.fill(new Path2D(path), 'evenodd');
    }
  });
  // ocelové a barevné připínáčky s odleskem a stínem
  const steel: [number, number][] = [[64, 192], [344, 185], [580, 188], [57, 531], [335, 532], [581, 534], [54, 885], [350, 884], [582, 885], [636, 190], [811, 190], [631, 425], [808, 425], [630, 667], [808, 669], [1208, 633], [1469, 636], [1206, 948], [1467, 951]];
  const colored: [string, number, number][] = [['#d9a81c', 1131, 92], ['#dcd9dc', 1505, 90], ['#c23320', 1130, 599], ['#1d4c43', 1428, 44], ['#1f5fc0', 888, 855], ['#d8d2cc', 90, 157]];
  for (const [color, x, y] of [...steel.map(([x, y]) => ['#aaa69e', x, y] as const), ...colored]) {
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.arc(x + 2, y + 3, 7, 0, 7);
    ctx.fill();
    const dome = ctx.createRadialGradient(x - 2, y - 3, 0.5, x, y, 7.5);
    dome.addColorStop(0, '#ffffff');
    dome.addColorStop(0.35, color);
    dome.addColorStop(1, 'rgba(40,36,32,0.9)');
    ctx.fillStyle = dome;
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, 7);
    ctx.fill();
  }
}

/** Bílý dres George s číslem 4 na tmavém podkladu. */
function drawJersey(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.fillStyle = '#1d2233';
  ctx.fillRect(0, 0, w, h);
  const shape = new Path2D('M150 62 Q168 58 184 50 Q256 108 328 50 Q344 58 362 62 Q352 190 424 262 L432 618 Q256 650 80 618 L88 262 Q160 190 150 62 Z');
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = '#e9e9e7';
  ctx.fill(shape);
  ctx.restore();
  ctx.save();
  ctx.clip(shape);
  // sklady látky
  ctx.filter = 'blur(9px)';
  for (const [x0, y0, x1, y1, color] of [
    [120, 300, 170, 640, '#c3c5c9'], [400, 280, 350, 640, '#c9cbce'], [240, 430, 215, 650, '#d2d3d6'], [300, 460, 318, 650, '#fbfbfa'], [170, 150, 200, 260, '#d3d4d7'], [345, 140, 318, 250, '#d3d4d7'],
  ] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  ctx.filter = 'none';
  ctx.strokeStyle = '#c9cace';
  ctx.lineWidth = 12;
  ctx.stroke(shape);
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#c0202a';
  ctx.font = 'bold 46px "Arial Narrow", Arial, sans-serif';
  ctx.fillText('GEORGE', w / 2, 200, 176);
  ctx.font = 'bold 190px "Arial Narrow", Arial, sans-serif';
  ctx.lineWidth = 9;
  ctx.strokeStyle = '#f7f7f5';
  ctx.strokeText('4', w / 2, 376);
  ctx.fillText('4', w / 2, 376);
}

/** Jemná zrnitost laků, textilu a plastu pro bump mapu. */
/** Normálová mapa z výšky v bodě (u, v od 0 do 1); obrázek se opakuje bez švu, pokud se opakuje i `height`. */
function normals(width: number, rows: number, depth: number, height: (u: number, v: number) => number): Texture {
  const [c, ctx] = canvas(width, rows);
  const image = ctx.createImageData(width, rows);
  const heights = Float32Array.from({ length: width * rows }, (_, i) => height((i % width) / width, Math.floor(i / width) / rows));
  const at = (x: number, y: number) => heights[((y + rows) % rows) * width + ((x + width) % width)];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < width; x++) {
      const nx = (at(x - 1, y) - at(x + 1, y)) * depth;
      // řádky plátna jdou shora dolů, souřadnice v zdola nahoru
      const ny = (at(x, y + 1) - at(x, y - 1)) * depth;
      const length = Math.hypot(nx, ny, 1);
      const i = (y * width + x) * 4;
      image.data[i] = (nx / length / 2 + 0.5) * 255;
      image.data[i + 1] = (ny / length / 2 + 0.5) * 255;
      image.data[i + 2] = (1 / length / 2 + 0.5) * 255;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const t = drawn(c, () => normals(width, rows, depth, height));
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Pletený provázek síťky: dva prameny se střídavě kříží kolem dokola. */
export function twine(): Texture {
  const strands = 3;
  return normals(96, 96, 5, (u, v) => {
    const [a, b] = [(u * strands + v * 2) % 1, (u * strands - v * 2 + 2) % 1];
    const [one, two] = [a, b].map((s) => Math.sqrt(Math.max(0, 1 - (2 * s - 1) ** 2)));
    // pramen je nahoře vždy v každém druhém křížení
    const over = Math.sin((u * strands + v * 2) * Math.PI * 2) > 0;
    return Math.max(one * (over ? 1 : 0.55), two * (over ? 0.55 : 1)) + 0.08 * Math.sin((u * 24 + v * 40) * Math.PI * 2);
  });
}

/** Mikrostruktura laku (pomerančová kůra): vyhlazený šum ve dvou měřítkách, opakuje se bez švu. */
export function lacquer(): Texture {
  const size = 256;
  const noise = (radius: number) => {
    let field = Float32Array.from({ length: size * size }, () => Math.random() - 0.5);
    // dvojí průměr po řádcích i sloupcích se blíží Gaussovu rozmazání
    for (const step of [1, size, 1, size]) {
      const from = field;
      field = from.map((_, i) => {
        let sum = 0;
        for (let k = -radius; k <= radius; k++) {
          sum += step === 1 ? from[i - (i % size) + ((i + k + size) % size)] : from[(i + k * size + size * size) % (size * size)];
        }
        return sum / (2 * radius + 1);
      });
    }
    return field.map((v) => v * (2 * radius + 1));
  };
  const [fine, coarse] = [noise(2), noise(6)];
  return normals(size, size, 1, (u, v) => {
    const i = Math.round(v * size) * size + Math.round(u * size);
    return fine[i] * 0.45 + coarse[i] * 0.9;
  });
}

/** Plátno závěsů: osnova a útek. */
export function weave(): Texture {
  return normals(64, 64, 1.6, (u, v) => {
    const [a, b] = [u * 8, v * 8].map((x) => Math.abs(Math.sin(x * Math.PI)));
    return (Math.floor(u * 8) + Math.floor(v * 8)) % 2 ? a : b;
  });
}

/** Froté ručník s oranžovými pruhy u obou konců. */
export function towelPrint(): Texture {
  const [w, h] = [256, 512];
  const [c, ctx] = canvas(w, h);
  ctx.fillStyle = '#e9e7e1';
  ctx.fillRect(0, 0, w, h);
  for (const end of [0, 1]) {
    const band = (color: string, from: number, size: number) => {
      ctx.fillStyle = color;
      ctx.fillRect(0, end ? h - from - size : from, w, size);
    };
    band('#d4d1c8', 0, 7);
    band('#d2622c', 40, 34);
    band('#23262d', 80, 9);
    band('#d2622c', 95, 9);
  }
  // smyčky froté
  for (let i = 0; i < 9000; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(255, 255, 255, 0.16)' : 'rgba(40, 34, 28, 0.1)';
    ctx.fillRect(Math.random() * w, Math.random() * h, 1.6, 1.6);
  }
  const t = drawn(c, () => towelPrint());
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Plášť sportovní tašky rozvinutý do roviny: vodorovně délka, svisle obvod; dole je dno, ve třech čtvrtinách výšky přední strana a uprostřed zip. */
export function bagPrint(): Texture {
  const [w, h] = [768, 1280];
  const [c, ctx] = canvas(w, h);
  ctx.fillStyle = '#1d2026';
  ctx.fillRect(0, 0, w, h);
  const stitch = (x0: number, y0: number, x1: number, y1: number) => {
    ctx.strokeStyle = '#80858e';
    ctx.lineWidth = 2;
    ctx.setLineDash([9, 6]);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  // dno z pevnější látky
  ctx.fillStyle = '#101216';
  for (const y of [0, h - 130]) ctx.fillRect(0, y, w, 130);
  // barevné konce s lemem
  for (const [from, edge, inner] of [[0, 112, 124], [w - 112, w - 112, w - 124]]) {
    ctx.fillStyle = '#d2622c';
    ctx.fillRect(from, 0, 112, h);
    ctx.fillStyle = '#eeeef2';
    ctx.fillRect(edge - 5, 0, 10, h);
    stitch(inner, 0, inner, h);
  }
  // zip s krycí páskou
  ctx.fillStyle = '#0b0c0f';
  ctx.fillRect(60, h / 2 - 17, w - 120, 34);
  ctx.fillStyle = '#9a9fa6';
  for (let x = 66; x < w - 66; x += 7) ctx.fillRect(x, h / 2 - 4 + ((x / 7) % 2 < 1 ? 0 : 3), 4, 5);
  for (const y of [-24, 24]) stitch(60, h / 2 + y, w - 60, h / 2 + y);
  // znak oddílu na přední straně
  ctx.translate(w / 2 - 118, h * 0.735 - 118);
  ctx.scale(236 / 512, 236 / 512);
  ctx.fillStyle = '#d2622c';
  ctx.fill(new Path2D(DRAGONS.orange), 'evenodd');
  ctx.fillStyle = '#eeeef2';
  ctx.fill(new Path2D(DRAGONS.white), 'evenodd');
  const t = drawn(c, () => bagPrint());
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Reflexní vesta správce rozvinutá do roviny; hruď je uprostřed, záda na krajích. */
export function vest(): Texture {
  const [w, h] = [1024, 384];
  const [c, ctx] = canvas(w, h);
  ctx.fillStyle = '#d2ff1f';
  ctx.fillRect(0, 0, w, h);
  // zvlnění látky
  for (let i = 0; i < 26; i++) {
    const x = ((i + 0.6 * Math.random()) / 26) * w;
    const fold = ctx.createLinearGradient(x - 16, 0, x + 16, 0);
    for (const [at, tone] of [[0, 'rgba(70, 110, 0, 0)'], [0.45, 'rgba(70, 110, 0, 0.22)'], [0.6, 'rgba(250, 255, 190, 0.3)'], [1, 'rgba(250, 255, 190, 0)']] as const) fold.addColorStop(at, tone);
    ctx.fillStyle = fold;
    ctx.fillRect(x - 16, 0, 32, h);
  }
  const y = (z: number) => ((VEST.to - z) / (VEST.to - VEST.from)) * h;
  // dva reflexní pruhy s oranžovým lemem kolem dokola
  for (const z of [0.058, -0.02]) {
    const [top, height] = [y(z), y(z - 0.016) - y(z)];
    ctx.fillStyle = '#ff5a00';
    ctx.fillRect(0, top - 6, w, height + 12);
    const shine = ctx.createLinearGradient(0, top, 0, top + height);
    for (const [at, tone] of [[0, '#c9d0d4'], [0.45, '#ffffff'], [1, '#c4cbd0']] as const) shine.addColorStop(at, tone);
    ctx.fillStyle = shine;
    ctx.fillRect(0, top, w, height);
  }
  // mezi nimi nápis na hrudi a na zádech
  ctx.fillStyle = '#10151c';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  for (const middle of [0, w / 2, w]) {
    ctx.save();
    ctx.translate(middle, y(-0.01));
    ctx.font = '900 100px "Arial Black", Arial, sans-serif';
    ctx.scale(300 / ctx.measureText('SPRÁVCE').width, (y(-0.01) - y(0.036)) / ctx.measureText('Á').actualBoundingBoxAscent);
    ctx.fillText('SPRÁVCE', 0, 0);
    ctx.restore();
  }
  // průramky
  ctx.globalCompositeOperation = 'destination-out';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(w / 2 + (side * ARMHOLE.angle * w) / (2 * Math.PI), y(ARMHOLE.z), (ARMHOLE.wide * w) / (2 * Math.PI), (ARMHOLE.high / (VEST.to - VEST.from)) * h, 0, 0, 2 * Math.PI);
    ctx.fill();
  }
  const t = drawn(c, () => vest());
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Kresba pera: světlý brk, od něj šikmé větvičky a tmavší okraj; konec pera je nahoře. */
export function featherVane(): Texture {
  const [w, h] = [128, 256];
  const [c, ctx] = canvas(w, h);
  const middle = w / 2;
  const edge = ctx.createLinearGradient(0, 0, w, 0);
  for (const [at, tone] of [[0, 165], [0.12, 225], [0.5, 245], [0.88, 225], [1, 165]]) edge.addColorStop(at, `rgb(${tone}, ${tone}, ${tone})`);
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, w, h);
  for (const side of [-1, 1]) {
    for (let y = -10; y < h + 60; y += 3) {
      const dark = Math.random() < 0.05;
      ctx.strokeStyle = `rgba(0, 0, 0, ${dark ? 0.4 : 0.07 + Math.random() * 0.14})`;
      ctx.lineWidth = dark ? 1.8 : 1.2;
      ctx.beginPath();
      ctx.moveTo(middle, y);
      ctx.quadraticCurveTo(middle + side * w * 0.25, y - 14, middle + side * middle, y - 48);
      ctx.stroke();
    }
  }
  // k brku je peří ve stínu sousedních per
  const base = ctx.createLinearGradient(0, h, 0, h * 0.5);
  base.addColorStop(0, 'rgba(0, 0, 0, 0.35)');
  base.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.fillRect(middle - 1, h * 0.08, 2, h);
  const t = drawn(c, () => featherVane());
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function speckle(): Texture {
  const [c, ctx] = canvas(256, 256);
  const image = ctx.createImageData(256, 256);
  for (let i = 0; i < image.data.length; i += 4) {
    image.data[i] = image.data[i + 1] = image.data[i + 2] = 128 + (Math.random() - 0.5) * 120;
    image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  const t = drawn(c, () => speckle());
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** Podhled z děrovaných béžových lamel; dlaždice 1 × 1 m. */
export function ceilingBoards(): Texture {
  const size = 1024;
  const [c, ctx] = canvas(size, size);
  const board = size / 8;
  for (let i = 0; i < 8; i++) {
    const tone = 0.96 + Math.random() * 0.06;
    ctx.fillStyle = `rgb(${232 * tone}, ${212 * tone}, ${178 * tone})`;
    ctx.fillRect(i * board, 0, board, size);
    ctx.fillStyle = 'rgba(70, 45, 20, 0.3)';
    for (let x = 14; x < board - 6; x += 12.8) {
      for (let y = 6.4; y < size; y += 12.8) {
        ctx.beginPath();
        ctx.arc(i * board + x, y, 2.6, 0, 7);
        ctx.fill();
      }
    }
    // zaoblená hrana lamely a tmavá spára
    ctx.fillStyle = 'rgba(80, 55, 30, 0.35)';
    ctx.fillRect(i * board, 0, 13, size);
    ctx.fillStyle = '#3a2f24';
    ctx.fillRect(i * board + 2, 0, 8, size);
  }
  const t = drawn(c, () => ceilingBoards());
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 16;
  return t;
}

/** Bílá mřížka starých svítidel; dlaždice 0,25 × 0,25 m se 6 × 6 oky. */
export function louverGrid(): Texture {
  const [c, ctx] = canvas(256, 256);
  ctx.fillStyle = '#efeeea';
  ctx.fillRect(0, 0, 256, 256);
  const cell = 256 / 6;
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 6; j++) {
      const shade = ctx.createLinearGradient(0, j * cell, 0, (j + 1) * cell);
      shade.addColorStop(0, '#8d7f69');
      shade.addColorStop(1, '#c9baa0');
      ctx.fillStyle = shade;
      ctx.fillRect(i * cell + 6, j * cell + 6, cell - 12, cell - 12);
    }
  }
  const t = drawn(c, () => louverGrid());
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 16;
  return t;
}

/** Tmavý protiskluzový laminát lavic; dlaždice 0,5 × 0,5 m. */
export function seatLaminate(): Texture {
  const [c, ctx] = canvas(512, 512);
  ctx.fillStyle = '#4b5354';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) {
    const light = Math.random();
    ctx.fillStyle = light > 0.55 ? `rgba(150, 160, 160, ${0.1 + Math.random() * 0.25})` : `rgba(18, 22, 24, ${0.15 + Math.random() * 0.35})`;
    const length = 2 + Math.random() * 7;
    const [x, y] = [Math.random() * 512, Math.random() * 512];
    // šmouhy přes okraj pokračují na druhé straně
    for (const dx of [0, -512]) ctx.fillRect(x + dx, y, length, 1 + Math.random());
  }
  const t = drawn(c, () => seatLaminate());
  t.colorSpace = SRGBColorSpace;
  return t;
}

/**
 * Podlaha tribuny: silný lesklý nátěr na překližkových deskách, ošlapaný a s tmavými spárami; dlaždice 2,5 × 2,5 m.
 * Barva je odstín nátěru, modrý kanál zároveň říká, kde je lak ještě lesklý.
 */
export function deckPaint(): Texture {
  const size = 512;
  const [c, ctx] = canvas(size, size);
  ctx.fillStyle = '#f0e4dc';
  ctx.fillRect(0, 0, size, size);
  const wrap = (x: number, y: number, r: number, draw: (x: number, y: number) => void) => {
    for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) if (x + dx > -r && x + dx < size + r && y + dy > -r && y + dy < size + r) draw(x + dx, y + dy);
  };
  // nestejnoměrně natřené a ošlapané plochy
  for (let i = 0; i < 90; i++) {
    const r = 20 + Math.random() * 70;
    const color = Math.random() < 0.6 ? '150, 92, 70' : '255, 246, 236';
    wrap(Math.random() * size, Math.random() * size, r, (x, y) => {
      const spot = ctx.createRadialGradient(x, y, 0, x, y, r);
      spot.addColorStop(0, `rgba(${color}, 0.2)`);
      spot.addColorStop(1, `rgba(${color}, 0)`);
      ctx.fillStyle = spot;
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    });
  }
  // škrábance a šmouhy od podrážek
  ctx.lineCap = 'round';
  for (let i = 0; i < 90; i++) {
    const [angle, length] = [Math.random() * Math.PI, 5 + Math.random() * 38];
    ctx.strokeStyle = Math.random() < 0.7 ? `rgba(90, 48, 34, ${0.08 + Math.random() * 0.16})` : 'rgba(255, 240, 228, 0.35)';
    ctx.lineWidth = 0.6 + Math.random() * 1.6;
    const bow = (Math.random() - 0.5) * 12;
    wrap(Math.random() * size, Math.random() * size, 45, (x, y) => {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + Math.cos(angle) * length / 2 + bow, y + Math.sin(angle) * length / 2, x + Math.cos(angle) * length, y + Math.sin(angle) * length);
      ctx.stroke();
    });
  }
  // spáry desek 1,25 × 2,5 m, druhá řada o půl desky posunutá
  ctx.fillStyle = 'rgba(48, 20, 12, 0.85)';
  for (const y of [0, size / 2]) ctx.fillRect(0, y, size, 1.6);
  ctx.fillRect(size * 0.25, 0, 1.6, size / 2);
  ctx.fillRect(size * 0.75, size / 2, 1.6, size / 2);
  const t = drawn(c, () => deckPaint());
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Prosvětlené svislé žaluzie; dlaždice 1 m × výška okna. */
export function blinds(): Texture {
  const [c, ctx] = canvas(512, 512);
  const sky = ctx.createLinearGradient(0, 0, 0, 512);
  sky.addColorStop(0, '#e2e7e8');
  sky.addColorStop(0.6, '#f1f3f2');
  sky.addColorStop(0.86, '#d3dbd8');
  sky.addColorStop(1, '#a9b9b4');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 512, 512);
  const slat = 512 / 8;
  for (let i = 0; i < 8; i++) {
    const fold = ctx.createLinearGradient(i * slat, 0, (i + 1) * slat, 0);
    fold.addColorStop(0, 'rgba(62, 74, 76, 0.85)');
    fold.addColorStop(0.1, 'rgba(98, 112, 114, 0.45)');
    fold.addColorStop(0.35, 'rgba(255, 255, 255, 0)');
    fold.addColorStop(0.9, 'rgba(120, 134, 136, 0.35)');
    fold.addColorStop(1, 'rgba(255, 255, 255, 0.5)');
    ctx.fillStyle = fold;
    ctx.fillRect(i * slat, 0, slat, 512);
  }
  // spodní lem se závažím a řetízek
  ctx.fillStyle = 'rgba(38, 60, 62, 0.72)';
  ctx.fillRect(0, 478, 512, 34);
  ctx.fillStyle = 'rgba(38, 60, 62, 0.35)';
  ctx.fillRect(0, 470, 512, 3);
  const t = drawn(c, () => blinds());
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Jedno oko drátěné sítě. */
export function wireCell(): Texture {
  const [c, ctx] = canvas(64, 64);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 6;
  ctx.strokeRect(0, 0, 64, 64);
  const t = drawn(c, () => wireCell());
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Znaky 5 × 7 bodů, řádky shora jako pětibitová čísla. */
const GLYPHS: Record<string, number[]> = {
  '0': [14, 17, 17, 17, 17, 17, 14],
  '1': [2, 6, 10, 18, 2, 2, 2],
  '2': [14, 17, 1, 2, 4, 8, 31],
  '3': [30, 1, 1, 14, 1, 1, 30],
  '4': [2, 6, 10, 18, 31, 2, 2],
  '5': [31, 16, 16, 30, 1, 1, 30],
  '6': [14, 16, 16, 30, 17, 17, 14],
  '7': [31, 1, 2, 4, 8, 8, 8],
  '8': [14, 17, 17, 14, 17, 17, 14],
  '9': [14, 17, 17, 15, 1, 1, 14],
  ':': [0, 0, 1, 0, 1, 0, 0],
  '|': [1, 1, 1, 1, 1, 1, 1],
  ' ': [0, 0, 0, 0, 0, 0, 0],
};

const GLYPH_WIDTH = (char: string) => (':|'.includes(char) ? 1 : 5);

export interface BoardState {
  /** Levé a pravé číslo: koše a chyby, v souboji koše domácích a hostů. */
  home: number;
  away: number;
  /** Zelené pole: hodiny, nebo odpočet. */
  time: string;
}

/** Které úseky číslice svítí: vodorovné shora dolů, pak levé a pravé svislé, vždy horní a dolní. */
const SEGMENTS: Record<string, number[]> = { '1': [5, 6], '2': [0, 1, 2, 5, 4], '3': [0, 1, 2, 5, 6], '4': [1, 3, 5, 6] };
/** Úsek číslice, jejíž levý horní roh má vodorovnou souřadnici `x`; každý má dvě řady diod. */
const segment = (x: number, i: number) => [-7, 7].map((d) => (i < 3 ? `M${x} ${67 + 116 * i + d}h116` : `M${x + (i > 4 ? 116 : 0) + d} ${i % 2 ? 67 : 183}v116`)).join('');

/** Svítící číslice měřiče 24 vteřin; `show` s prázdným textem ho zhasne. */
export class ShotClock {
  readonly material = new MeshStandardMaterial({ map: shotClock(), roughness: 0.22, emissive: '#ffffff', emissiveIntensity: 0 });
  private readonly ctx: CanvasRenderingContext2D;

  constructor() {
    const [c, ctx] = canvas(512, 366);
    this.ctx = ctx;
    ctx.fillRect(0, 0, 512, 366);
    this.material.emissiveMap = new CanvasTexture(c);
    this.material.emissiveMap.colorSpace = SRGBColorSpace;
    this.material.emissiveMap.anisotropy = 8;
  }

  show(text: string): void {
    this.material.emissiveIntensity = text ? 2.5 : 0;
    if (!text) return;
    const { ctx } = this;
    // nastavuje se pokaždé, pád grafiky ho vrátí na výchozí
    ctx.lineCap = 'round';
    ctx.lineWidth = 12;
    ctx.setLineDash([0, 14.5]);
    ctx.shadowBlur = 0;
    ctx.fillRect(0, 0, 512, 366);
    ctx.strokeStyle = ctx.shadowColor = '#ff2413';
    ctx.shadowBlur = 16;
    [...text.padStart(2)].forEach((digit, i) => {
      for (const s of SEGMENTS[digit] ?? []) ctx.stroke(new Path2D(segment([97, 299][i], s)));
    });
    this.material.emissiveMap!.needsUpdate = true;
  }
}

/** Čelo vypnutého měřiče 24 vteřin: tmavě rudé plexisklo, za kterým sotva prosvítají zhasnuté diody dvou číslic. */
function shotClock(): Texture {
  const [c, ctx] = canvas(512, 366);
  ctx.fillStyle = '#6b1c27';
  ctx.fillRect(0, 0, 512, 366);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
  for (let y = 6; y < 366; y += 17) ctx.fillRect(0, y, 512, 6);
  // číslice osmičky ze dvou řad diod
  ctx.strokeStyle = '#7d2630';
  ctx.lineCap = 'round';
  ctx.lineWidth = 11;
  ctx.setLineDash([0, 14.5]);
  for (const x of [97, 299]) for (const d of [-7, 7]) ctx.stroke(new Path2D(`M${x} ${67 + d}h116M${x} ${183 + d}h116M${x} ${299 + d}h116M${x + d} 67v232M${x + 116 + d} 67v232`));
  const texture = drawn(c, () => shotClock());
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/**
 * Tabule Nisasport ze skutečné haly, číslice ze svítících bodů: po stranách skóre (nejvýš 999), dole hodiny.
 * Pole čtvrtiny a faulů hra nepoužívá, zůstávají zhasnutá.
 */
export class Scoreboard {
  readonly texture: Texture;
  private readonly ctx: CanvasRenderingContext2D;
  private state!: BoardState;

  constructor() {
    const [c, ctx] = canvas(832, 512);
    c.addEventListener('contextrestored', () => this.show(this.state));
    this.ctx = ctx;
    this.texture = new CanvasTexture(c);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.show({ home: 0, away: 0, time: '0:00' });
  }

  show(state: BoardState): void {
    this.state = state;
    const { home, away, time } = state;
    const { ctx } = this;
    ctx.fillStyle = '#0b0c0e';
    ctx.fillRect(0, 0, 832, 512);
    const [pink, green] = ['#ff2f6d', '#3df03a'];
    this.dots(String(Math.min(home, 999)).padStart(3), 24, 24, 17, pink);
    this.dots(String(Math.min(away, 999)).padStart(3), 519, 24, 17, pink);
    for (let i = 0; i < 4; i++) this.dots('|', 357.5 + i * 34, 32, 15, null);
    ctx.fillStyle = '#f0f0ec';
    ctx.font = 'bold 50px "Arial Narrow", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('DOMÁCÍ', 160, 200, 230);
    ctx.fillText('HOSTÉ', 680, 200, 200);
    const centered = (text: string, y: number, color: string | null) => {
      const width = [...text].reduce((w, char) => w + GLYPH_WIDTH(char) + 1, -1) * 17;
      this.dots(text, 416 - width / 2, y, 17, color);
    };
    centered('8:8', 202, null);
    centered(time, 366, green);
    // štítek výrobce
    ctx.strokeStyle = ctx.fillStyle = '#b3a24a';
    ctx.lineWidth = 4;
    ctx.strokeRect(588, 246, 36, 62);
    ctx.font = 'bold 44px Arial, sans-serif';
    ctx.fillText('N', 606, 293, 26);
    ctx.textAlign = 'left';
    ctx.font = 'bold 29px Arial, sans-serif';
    ctx.fillText('NISASPORT', 634, 272, 170);
    ctx.fillText('ELEKTRONIK', 634, 305, 170);
    this.texture.needsUpdate = true;
  }

  /** Text z bodů; bez barvy jsou všechny zhasnuté. */
  private dots(text: string, x: number, y: number, pitch: number, color: string | null): void {
    const { ctx } = this;
    const all = [false, true].map((lit) => {
      const path = new Path2D();
      let at = 0;
      for (const char of text) {
        const width = GLYPH_WIDTH(char);
        GLYPHS[char].forEach((bits, row) => {
          for (let column = 0; column < width; column++) {
            if (((bits >> (width - 1 - column)) & 1) !== +lit) continue;
            const [cx, cy] = [x + (at + column + 0.5) * pitch, y + (row + 0.5) * pitch];
            path.moveTo(cx, cy);
            path.arc(cx, cy, pitch * 0.43, 0, 7);
          }
        });
        at += width + 1;
      }
      return path;
    });
    ctx.fillStyle = '#1d1f22';
    ctx.fill(all[0]);
    if (!color) {
      ctx.fill(all[1]);
      return;
    }
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = pitch * 0.9;
    ctx.fillStyle = color;
    ctx.fill(all[1]);
    ctx.restore();
  }
}
