import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Texture } from 'three';
import { ENDLINE_Z, FREE_THROW_Z, HALL } from './physics/constants';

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
      color.data[k] = 188 * shade + 22 * groove;
      color.data[k + 1] = 84 * shade + 18 * groove;
      color.data[k + 2] = 34 * shade + 16 * groove;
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

/** Čáry a natřené vymezené území; průhledná vrstva nad parketami. */
export function courtLines(size: number): Texture {
  const width = HALL.halfWidth * 2;
  const depth = HALL.frontZ - HALL.backZ;
  const [c, ctx] = canvas(size, Math.round((size * depth) / width));
  const s = size / width;
  ctx.scale(s, s);
  ctx.translate(HALL.halfWidth, -HALL.backZ);
  const line = 0.05;
  const top = FREE_THROW_Z - line / 2;
  ctx.fillStyle = 'rgba(22, 62, 120, 0.9)';
  ctx.fillRect(-2.45, ENDLINE_Z, 4.9, top - ENDLINE_Z);
  ctx.strokeStyle = '#f4f2ea';
  ctx.lineWidth = line;
  ctx.strokeRect(-2.45 + line / 2, ENDLINE_Z, 4.9 - line, top - ENDLINE_Z);
  ctx.strokeRect(-7.5, ENDLINE_Z - line / 2, 15, 40);
  const arc = (x: number, z: number, r: number, from: number, to: number) => {
    ctx.beginPath();
    ctx.arc(x, z, r, from, to);
    ctx.stroke();
  };
  arc(0, top, 1.8 - line / 2, 0, Math.PI);
  arc(0, 0, 1.25 + line / 2, 0, Math.PI);
  // trojkový oblouk 6,75 m s rovnými úseky 0,9 m od postranní čáry
  const side = 6.6;
  const angle = Math.acos(side / 6.75);
  arc(0, 0, 6.75 - line / 2, angle, Math.PI - angle);
  for (const sign of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sign * (side - line / 2), ENDLINE_Z);
    ctx.lineTo(sign * (side - line / 2), Math.sin(angle) * 6.75);
    ctx.stroke();
    // značky doskoku podél vymezeného území
    ctx.fillStyle = '#f4f2ea';
    for (const d of [1.75, 3.0, 3.85, 4.7]) {
      ctx.fillRect(sign > 0 ? 2.45 : -2.55, ENDLINE_Z + d, 0.1, d === 3.0 ? 0.4 : line);
    }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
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

/** Omítka: jemně proměnlivá hrubost a tón. */
export function plaster(base: string): Texture {
  const [c, ctx] = canvas(256, 256);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9000; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.012)' : 'rgba(0,0,0,0.012)';
    ctx.beginPath();
    ctx.arc(Math.random() * 256, Math.random() * 256, 0.5 + Math.random() * 2.5, 0, 7);
    ctx.fill();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}
