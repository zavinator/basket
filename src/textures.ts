import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Texture } from 'three';
import type { SignKind } from './hall';
import { ENDLINE_Z, FREE_THROW_Z, HALL, MIDDLE, TRIBUNE } from './physics/constants';
import { DRAGONS, SILHOUETTES, SINGER } from './silhouettes';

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
  path([0, middle - 6.2], [0, middle]);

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
    for (let i = 0; i < 520; i++) {
      const [a, r] = [random() * Math.PI * 2, Math.sqrt(random())];
      const shade = 0.5 + random() * 0.9;
      ctx.fillStyle = `rgb(${34 * shade},${62 * shade},${30 * shade})`;
      ctx.beginPath();
      ctx.ellipse(w / 2 + Math.cos(a) * r * w * 0.43, h * 0.5 + Math.sin(a * 3) * 14 + Math.sin(a) * r * h * 0.4, 12, 6, random() * 3, 0, Math.PI * 2);
      ctx.fill();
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
    ctx.fillStyle = '#5f7c98';
    ctx.fill(new Path2D(SILHOUETTES[kind].path), 'evenodd');
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const SIGN_SIZE: Record<SignKind, [number, number]> = {
  exit: [256, 171], notice: [256, 358], jersey: [512, 687], tactics: [512, 307], speaker: [96, 512], fan: [256, 256], vent: [512, 64], reach: [SILHOUETTES.reach.width, 512],
  spike: [SILHOUETTES.spike.width, 512], badminton: [SILHOUETTES.badminton.width, 512],
  plant: [384, 282], anniversary: [512, 546], dragons: [512, 512],
  corkboard: [1024, 731], radiator: [1024, 323], waste: [496, 128], fire: [128, 128], label: [128, 361],
};

/** Znak a název oddílu ve středovém kruhu; průhledný obrázek 3,6 × 3,6 m. */
export function centreEmblem(): Texture {
  const [c, ctx] = canvas(1024, 1024);
  const white = '#e4e4dc';
  const [navy, red, gold, black] = ['#1d3a70', '#a5281f', '#d9b95c', '#14161a'];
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
  // městský znak: věž s červenou střechou mezi dvěma štíty nad hradbou s bránou
  const shield = new Path2D('M-170 -270 H170 V60 Q170 230 0 290 Q-170 230 -170 60 Z');
  ctx.save();
  ctx.clip(shield);
  rect(navy, -170, -270, 340, 560);
  rect(white, -170, 52, 340, 240);
  for (let x = -170; x < 170; x += 34) rect(white, x, 30, 20, 24);
  rect(red, -170, 14, 340, 10);
  rect(white, -34, -150, 68, 210);
  ctx.fillStyle = red;
  ctx.fill(new Path2D('M-46 -150 L-20 -205 V-240 H20 V-205 L46 -150 Z'));
  ctx.strokeStyle = '#8b8d8c';
  ctx.lineWidth = 3;
  for (let y = 80; y < 290; y += 28) {
    ctx.strokeRect(-180, y, 360, 28);
    for (let x = -170 + ((y / 28) % 2 ? 0 : 24); x < 170; x += 48) ctx.strokeRect(x, y, 48, 28);
  }
  for (let y = -140; y < 40; y += 26) ctx.strokeRect(-34, y, 68, 26);
  ctx.fillStyle = gold;
  ctx.fill(new Path2D('M-52 300 V150 Q-52 96 0 92 Q52 96 52 150 V300 Z'));
  ctx.fillStyle = black;
  ctx.fill(new Path2D('M-36 300 V156 Q-36 112 0 110 Q36 112 36 156 V300 Z'));
  ctx.strokeStyle = gold;
  ctx.lineWidth = 5;
  for (const x of [-18, 0, 18]) ctx.strokeRect(x, 100, 0.1, 200);
  for (const [x, color] of [[-100, gold], [100, red]] as const) {
    ctx.save();
    ctx.translate(x, -70);
    ctx.fillStyle = color;
    const small = new Path2D('M-52 -62 H52 V14 Q52 58 0 74 Q-52 58 -52 14 Z');
    ctx.fill(small);
    ctx.strokeStyle = black;
    ctx.lineWidth = 4;
    ctx.stroke(small);
    if (color === gold) {
      // orlice
      ctx.fillStyle = black;
      ctx.fill(new Path2D('M0 -50 L10 -38 L8 -24 Q30 -46 44 -40 L38 -28 L44 -20 L34 -14 L38 -4 L26 0 L26 12 L12 10 L18 30 L6 34 L0 54 L-6 34 L-18 30 L-12 10 L-26 12 L-26 0 L-38 -4 L-34 -14 L-44 -20 L-38 -28 L-44 -40 Q-30 -46 -8 -24 L-10 -38 Z'));
    } else {
      // lev ve skoku
      ctx.fillStyle = white;
      ctx.fill(new Path2D('M-24 -48 L-8 -52 L2 -40 L-4 -28 Q14 -20 14 2 L30 20 L24 44 L14 42 L18 26 L2 14 L-10 28 L-6 46 L-18 46 L-22 22 L-10 4 L-14 -8 L-32 2 L-36 -6 L-16 -20 L-36 -22 L-34 -30 L-18 -30 Z M16 6 Q40 0 32 -22 Q24 -40 40 -46 Q28 -58 20 -38 Q14 -22 24 -12 Z'));
    }
    ctx.restore();
  }
  ctx.restore();
  ctx.strokeStyle = black;
  ctx.lineWidth = 6;
  ctx.stroke(shield);
  // podélná žlutá čára vede i přes znak
  rect('#d9b640', -500, -7, 1000, 14);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}

/** Korková nástěnka s plakáty; drobný text je jen naznačený. */
function drawCorkboard(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.fillStyle = '#9a6330';
  ctx.fillRect(0, 0, w, h);
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 9000; i++) {
    ctx.fillStyle = random() < 0.5 ? 'rgba(70,38,14,0.35)' : 'rgba(196,140,82,0.35)';
    ctx.fillRect(random() * w, random() * h, 1 + random() * 3, 1 + random() * 3);
  }
  /** List papíru se stínem; `draw` kreslí v jeho vlastních souřadnicích. */
  const sheet = (x: number, y: number, width: number, height: number, color: string, tilt: number, draw: () => void) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
    draw();
    ctx.restore();
  };
  const lines = (color: string, x: number, y: number, width: number, count: number, step: number) => {
    ctx.fillStyle = color;
    for (let i = 0; i < count; i++) ctx.fillRect(x, y + i * step, width * (0.6 + 0.4 * random()), step * 0.35);
  };
  const text = (value: string, x: number, y: number, size: number, color: string, max: number) => {
    ctx.fillStyle = color;
    ctx.font = `bold ${size}px system-ui, sans-serif`;
    ctx.fillText(value, x, y, max);
  };
  const dragon = (x: number, y: number, size: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 512, size / 512);
    ctx.fillStyle = '#17181b';
    ctx.fill(new Path2D(DRAGONS.white), 'evenodd');
    ctx.fillStyle = '#d2622c';
    ctx.fill(new Path2D(DRAGONS.orange), 'evenodd');
    ctx.restore();
  };

  sheet(16, 98, 372, 250, '#a32a61', 0.004, () => {
    text('SPOLUPRÁCE', 212, 34, 18, '#ffffff', 150);
    text('TJ SLAVOJ ČESKÝ BROD', 212, 56, 18, '#ffffff', 150);
    text('S ŘEDITELSTVÍM', 212, 78, 18, '#ffffff', 150);
    lines('#dba6c0', 24, 28, 160, 9, 13);
    lines('#dba6c0', 24, 200, 110, 3, 12);
    ctx.fillStyle = '#8b1f50';
    ctx.fillRect(196, 0, 2, 250);
    ctx.fillStyle = '#2f6fb5';
    ctx.beginPath();
    ctx.arc(350, 226, 13, 0, 7);
    ctx.fill();
  });
  sheet(414, 92, 136, 344, '#8f7d92', 0, () => {
    ctx.fillStyle = '#ece6ea';
    ctx.fillRect(0, 0, 136, 58);
    text('wellness', 12, 34, 25, '#7b6a80', 90);
    ctx.fillStyle = '#4b3f57';
    for (const [x, y] of [[112, 12], [122, 28], [108, 38], [124, 50]]) {
      ctx.beginPath();
      ctx.ellipse(x, y, 13, 6, -0.7, 0, 7);
      ctx.fill();
    }
    lines('#d9ced9', 12, 76, 112, 22, 11.5);
  });
  sheet(748, 24, 268, 344, '#f6f5f3', -0.012, () => {
    text('KLUBOVÝ E-SHOP OTEVŘEN', 14, 32, 20, '#17181b', 240);
    lines('#8b8c90', 72, 42, 130, 1, 10);
    dragon(72, 40, 118);
    // mikiny a dresy
    const top = new Path2D('M12 6 L22 0 H34 L44 6 L56 22 L46 30 L42 24 V60 H14 V24 L10 30 L0 22 Z');
    [['#1b1c20', 24, 136, 1], ['#e0761f', 106, 136, 1], ['#f0efec', 194, 140, 0.9], ['#e4e2ea', 30, 218, 0.8], ['#dd4f22', 112, 218, 0.8], ['#1b1c20', 196, 218, 0.8]].forEach(([color, x, y, size]) => {
      ctx.save();
      ctx.translate(+x, +y);
      ctx.scale(+size, +size);
      ctx.fillStyle = color as string;
      ctx.fill(top);
      ctx.strokeStyle = '#c9c8c4';
      ctx.stroke(top);
      ctx.restore();
    });
    lines('#a8a9ad', 90, 206, 90, 1, 8);
    text('Objednávky končí', 16, 298, 18, '#17181b', 130);
    text('29. října', 16, 318, 18, '#17181b', 130);
    lines('#77787c', 16, 328, 110, 1, 9);
    ctx.fillStyle = '#e58a2c';
    ctx.fillRect(160, 284, 46, 12);
    // jen vzor připomínající čtvercový kód
    ctx.fillStyle = '#17181b';
    for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) if (random() < 0.5) ctx.fillRect(212 + i * 3.2, 284 + j * 3.2, 3.2, 3.2);
    for (const [x, y] of [[212, 284], [244, 284], [212, 316]]) {
      ctx.fillStyle = '#17181b';
      ctx.fillRect(x, y, 11, 11);
      ctx.fillStyle = '#f6f5f3';
      ctx.fillRect(x + 2, y + 2, 7, 7);
      ctx.fillStyle = '#17181b';
      ctx.fillRect(x + 4, y + 4, 3, 3);
    }
  });
  sheet(774, 398, 42, 98, '#f4f4f4', 0.03, () => lines('#a9abb2', 5, 16, 32, 13, 5.5));
  sheet(824, 388, 196, 240, '#f5f4ef', -0.01, () => {
    ctx.translate(5, 5);
    ctx.scale(186 / 256, 230 / 316);
    ctx.fillStyle = '#e3b81c';
    ctx.fillRect(0, 0, 256, 316);
    for (const [color, path] of SINGER) {
      ctx.fillStyle = color;
      ctx.fill(new Path2D(path), 'evenodd');
    }
  });
  // připínáčky
  for (const [color, x, y] of [['#d8d8d6', 22, 104], ['#d8d8d6', 380, 104], ['#d8d8d6', 22, 342], ['#d8d8d6', 380, 344], ['#d8d8d6', 482, 98], ['#e0b420', 756, 30], ['#d8d8d6', 1008, 30], ['#8f8f8c', 795, 404], ['#b0b0ac', 828, 394], ['#1f6fd0', 926, 392], ['#6d4a34', 832, 622]] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, 7);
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

/** Jedno oko drátěné sítě. */
export function wireCell(): Texture {
  const [c, ctx] = canvas(64, 64);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 6;
  ctx.strokeRect(0, 0, 64, 64);
  const t = new CanvasTexture(c);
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
  made: number;
  missed: number;
  /** Zelené pole: hodiny, nebo odpočet. */
  time: string;
}

/**
 * Tabule Nisasport ze skutečné haly, číslice ze svítících bodů: vlevo koše, vpravo chyby (nejvýš 999), dole hodiny.
 * Pole čtvrtiny a faulů hra nepoužívá, zůstávají zhasnutá.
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
    this.show({ made: 0, missed: 0, time: '0:00' });
  }

  show({ made, missed, time }: BoardState): void {
    const { ctx } = this;
    ctx.fillStyle = '#0b0c0e';
    ctx.fillRect(0, 0, 832, 512);
    const [pink, green] = ['#ff2f6d', '#3df03a'];
    this.dots(String(Math.min(made, 999)).padStart(3), 24, 24, 17, pink);
    this.dots(String(Math.min(missed, 999)).padStart(3), 519, 24, 17, pink);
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
