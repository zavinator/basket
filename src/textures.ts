import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Texture } from 'three';
import { ENDLINE_Z, FREE_THROW_Z, HALL, MIDDLE, TRIBUNE } from './physics/constants';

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
  const teal = '#2f6461';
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

/** Cedule únikového východu nebo vývěska s nečitelným textem. */
export function sign(kind: 'exit' | 'notice'): Texture {
  const exit = kind === 'exit';
  const [c, ctx] = canvas(256, exit ? 171 : 358);
  ctx.fillStyle = '#f1f1ec';
  ctx.fillRect(0, 0, c.width, c.height);
  if (exit) {
    ctx.fillStyle = '#0d7a45';
    ctx.beginPath();
    ctx.roundRect(9, 9, 238, 153, 12);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 46px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ÚNIKOVÝ', 128, 80, 210);
    ctx.fillText('VÝCHOD', 128, 134, 210);
  } else {
    ctx.fillStyle = '#5b5f66';
    ctx.fillRect(60, 28, 136, 12);
    for (let y = 64; y < 320; y += 14) ctx.fillRect(28, y, y % 5 ? 200 : 120, 5);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Jemná zrnitost laků, textilu a plastu pro bump mapu. */
export function speckle(): Texture {
  const [c, ctx] = canvas(256, 256);
  const image = ctx.createImageData(256, 256);
  for (let i = 0; i < image.data.length; i += 4) {
    image.data[i] = image.data[i + 1] = image.data[i + 2] = 128 + (Math.random() - 0.5) * 120;
    image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  const t = new CanvasTexture(c);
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
  const t = new CanvasTexture(c);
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
  const t = new CanvasTexture(c);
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
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Prosvětlené svislé žaluzie; dlaždice 1 m × výška okna. */
export function blinds(): Texture {
  const [c, ctx] = canvas(512, 512);
  const sky = ctx.createLinearGradient(0, 0, 0, 512);
  sky.addColorStop(0, '#dfe9ee');
  sky.addColorStop(0.6, '#f4f8fa');
  sky.addColorStop(1, '#cfdad9');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 512, 512);
  const slat = 512 / 8;
  for (let i = 0; i < 8; i++) {
    const fold = ctx.createLinearGradient(i * slat, 0, (i + 1) * slat, 0);
    fold.addColorStop(0, 'rgba(52, 78, 84, 0.75)');
    fold.addColorStop(0.1, 'rgba(90, 120, 126, 0.3)');
    fold.addColorStop(0.35, 'rgba(255, 255, 255, 0)');
    fold.addColorStop(0.9, 'rgba(120, 148, 152, 0.22)');
    fold.addColorStop(1, 'rgba(255, 255, 255, 0.5)');
    ctx.fillStyle = fold;
    ctx.fillRect(i * slat, 0, slat, 512);
  }
  // spodní lem se závažím a řetízek
  ctx.fillStyle = 'rgba(38, 60, 62, 0.72)';
  ctx.fillRect(0, 478, 512, 34);
  ctx.fillStyle = 'rgba(38, 60, 62, 0.35)';
  ctx.fillRect(0, 470, 512, 3);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Drátěná síť před tabulí. */
export function wireGrid(columns: number, rows: number): Texture {
  const [c, ctx] = canvas(512, 320);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  for (let i = 0; i <= columns; i++) ctx.strokeRect(-1, -1, (i * 512) / columns, 322);
  for (let i = 0; i <= rows; i++) ctx.strokeRect(-1, -1, 514, (i * 320) / rows);
  const t = new CanvasTexture(c);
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
  made: number;
  missed: number;
  /** Zelené pole: hodiny, nebo odpočet. */
  time: string;
  /** Čtvrtina kola, 1 až 4. */
  period: number;
}

/**
 * Tabule Nisasport ze skutečné haly, číslice ze svítících bodů: vlevo koše, vpravo chyby, žlutě proměněné a
 * všechny hody, zeleně hodiny a čárky čtvrtiny.
 */
export class Scoreboard {
  readonly texture: Texture;
  private readonly ctx: CanvasRenderingContext2D;

  constructor() {
    const [c, ctx] = canvas(832, 512);
    this.ctx = ctx;
    this.texture = new CanvasTexture(c);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.show({ made: 0, missed: 0, time: '0:00', period: 1 });
  }

  show({ made, missed, time, period }: BoardState): void {
    const { ctx } = this;
    ctx.fillStyle = '#0b0c0e';
    ctx.fillRect(0, 0, 832, 512);
    const [pink, yellow, green] = ['#ff2f6d', '#ffcf1f', '#3df03a'];
    this.dots(String(made).padStart(3), 24, 24, 17, pink);
    this.dots(String(missed).padStart(3), 519, 24, 17, pink);
    for (let i = 0; i < period; i++) this.dots('|', 416 - period * 17 + 9.5 + i * 34, 32, 15, green);
    ctx.fillStyle = '#f0f0ec';
    ctx.font = 'bold 50px "Arial Narrow", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('DOMÁCÍ', 160, 200, 230);
    ctx.fillText('HOSTÉ', 680, 200, 200);
    const centered = (text: string, y: number, color: string) => {
      const width = [...text].reduce((w, char) => w + GLYPH_WIDTH(char) + 1, -1) * 17;
      this.dots(text, 416 - width / 2, y, 17, color);
    };
    centered(`${made}:${made + missed}`, 202, yellow);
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

  private dots(text: string, x: number, y: number, pitch: number, color: string): void {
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
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = pitch * 0.9;
    ctx.fillStyle = color;
    ctx.fill(all[1]);
    ctx.restore();
  }
}
