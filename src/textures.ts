import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Texture } from 'three';
import { ENDLINE_Z, FREE_THROW_Z, HALL, TRIBUNE } from './physics/constants';

function canvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return [c, c.getContext('2d')!];
}

/** Barva a výškový reliéf míče v ekvirektangulární projekci. */
export function ballTextures(): { map: Texture; bump: Texture } {
  const w = 1024;
  const h = 512;
  const [colorCanvas, colorCtx] = canvas(w, h);
  const [bumpCanvas, bumpCtx] = canvas(w, h);
  const color = colorCtx.createImageData(w, h);
  const bump = bumpCtx.createImageData(w, h);
  const arcCenter = Math.cos(0.82);
  for (let j = 0; j < h; j++) {
    const theta = ((j + 0.5) / h) * Math.PI;
    for (let i = 0; i < w; i++) {
      const phi = ((i + 0.5) / w) * Math.PI * 2;
      const x = Math.sin(theta) * Math.cos(phi);
      const y = Math.cos(theta);
      const z = Math.sin(theta) * Math.sin(phi);
      // dvě hlavní kružnice a dva boční oblouky
      const seam = Math.min(Math.abs(x), Math.abs(y), Math.abs(Math.abs(x) - arcCenter) / 0.73);
      const groove = smooth(0.034, 0.018, seam);
      const pebble = Math.sin(x * 95 + y * 40) * Math.sin(y * 95 - z * 40) * Math.sin(z * 95 + x * 40);
      const blotch = Math.sin(x * 7 + 1) * Math.sin(y * 9 + z * 5) * 0.05;
      const shade = (1 + blotch + pebble * 0.1) * (1 - groove);
      const k = (j * w + i) * 4;
      // boční panely jsou střídavě krémové
      const [red, green, blue] = Math.abs(x) > arcCenter && x * y > 0 ? [226, 196, 146] : [196, 78, 30];
      color.data[k] = red * shade + 22 * groove;
      color.data[k + 1] = green * shade + 18 * groove;
      color.data[k + 2] = blue * shade + 16 * groove;
      const height = 170 + pebble * 60 * (1 - groove) - groove * 150;
      bump.data[k] = bump.data[k + 1] = bump.data[k + 2] = height;
      color.data[k + 3] = bump.data[k + 3] = 255;
    }
  }
  colorCtx.putImageData(color, 0, 0);
  bumpCtx.putImageData(bump, 0, 0);
  const map = new CanvasTexture(colorCanvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return { map, bump: new CanvasTexture(bumpCanvas) };
}

function smooth(edge0: number, edge1: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Mořené plochy a čáry všech sportů; kresbu dřeva přidává až shader podlahy. */
export function courtPaint(size: number): Texture {
  const width = TRIBUNE.x - HALL.left;
  const depth = HALL.frontZ - HALL.backZ;
  const [c, ctx] = canvas(size, Math.round((size * depth) / width));
  ctx.scale(size / width, size / width);
  ctx.translate(-HALL.left, -HALL.backZ);
  const line = 0.05;
  const far = HALL.frontZ + 1;
  const side = 7;
  /** Střed hřiště dlouhého 26 m. */
  const middle = ENDLINE_Z + 13;
  const top = FREE_THROW_Z - line / 2;
  const teal = '#3a6663';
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
  fill('#cba470', -side, ENDLINE_Z, side, far);
  fill('#c4662a', -4.5, middle - 9, 4.5, far);
  fill(teal, -2.45, ENDLINE_Z, 2.45, top);

  ctx.lineWidth = 0.04;
  // badminton, házená a volejbal
  ctx.strokeStyle = '#1f3f78';
  for (const x of [-3.05, -2.59, 2.59, 3.05]) path([x, middle - 6.7], [x, far]);
  path([-3.05, middle - 6.7], [3.05, middle - 6.7]);
  path([-3.05, middle - 5.94], [3.05, middle - 5.94]);
  path([-3.05, middle - 1.98], [3.05, middle - 1.98]);
  for (const s of [-1, 1]) {
    path([s * 4.9, 1.2], [s * 6.6, 1.2], [s * 6.6, 5.4], [s * 4.9, 5.4]);
    path([s * 5.7, 1.2], [s * 5.7, 5.4]);
  }
  ctx.strokeStyle = '#a3211f';
  path([-5.49, far], [-5.49, middle - 11.89], [5.49, middle - 11.89], [5.49, far]);
  path([-4.11, middle - 11.89], [-4.11, far]);
  path([4.11, middle - 11.89], [4.11, far]);
  path([-4.11, middle - 6.4], [4.11, middle - 6.4]);
  ctx.strokeStyle = '#d9b640';
  ctx.lineWidth = line;
  path([-4.5, far], [-4.5, middle - 9], [4.5, middle - 9], [4.5, far]);
  path([-4.5, middle - 3], [4.5, middle - 3]);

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
  for (const s of [-1, 1]) {
    path([s * corner, ENDLINE_Z], [s * corner, Math.sin(angle) * 6.75]);
    // značky doskoku podél vymezeného území
    for (const d of [1.75, 3.0, 3.85, 4.7]) {
      const x = s > 0 ? 2.45 : -2.55;
      fill('#e9e7de', x, ENDLINE_Z + d, x + 0.1, ENDLINE_Z + d + (d === 3.0 ? 0.4 : line));
    }
  }
  const t = new CanvasTexture(c);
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
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Dřevěný podhled: podélné palubky se spárami, dlaždice 1 × 2 m. */
export function ceilingBoards(): Texture {
  const [c, ctx] = canvas(512, 1024);
  const board = 512 / 8;
  for (let i = 0; i < 8; i++) {
    const tone = 0.9 + Math.random() * 0.14;
    ctx.fillStyle = `rgb(${204 * tone}, ${170 * tone}, ${128 * tone})`;
    ctx.fillRect(i * board, 0, board, 1024);
    for (let k = 0; k < 26; k++) {
      ctx.fillStyle = k % 2 ? 'rgba(90, 50, 20, 0.07)' : 'rgba(255, 235, 200, 0.07)';
      ctx.fillRect(i * board + Math.random() * board, 0, 1 + Math.random() * 3, 1024);
    }
    ctx.fillStyle = '#2a1c10';
    ctx.fillRect(i * board, 0, 6, 1024);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
