import { AIM_ZONE, BANK_ZONE, lengthFor, NOMINAL_SPEED, POWER_ZONE, type Difficulty, type Sample } from './input';
import type { Launch } from './physics/simulation';

const GOOD = '95, 224, 138';
const BANK = '255, 176, 103';
const BAD = '255, 106, 92';
const BANK_IDEAL = (BANK_ZONE[0] + BANK_ZONE[1]) / 2;
const BANK_LABEL = 'o desku';
const GOOD_LABEL = 'čistý koš';
/** Spodní hrana tlačítek nahoře na telefonu na šířku [px]. */
const CONTROLS_BOTTOM = 58;

/**
 * Ukazatel tahu: pevná dráha se značkou ideální délky. Tah může začít kdekoli, do dráhy se
 * promítá relativně, takže se nic neposouvá. Stopa má barvu výsledku; po hodu zůstane stát, aby bylo vidět, co se stalo.
 */
export class Guide {
  private visible = false;
  private changed = true;
  private released = false;
  private samples: Sample[] = [];
  private launch: Launch | null = null;
  private readonly ctx: CanvasRenderingContext2D;

  /** Pod dráhu se umístí tlačítko `below`, na nízkém displeji vedle ní. */
  constructor(private readonly canvas: HTMLCanvasElement, private readonly below: HTMLElement, private difficulty: Difficulty) {
    this.ctx = canvas.getContext('2d')!;
  }

  ready(difficulty: Difficulty): void {
    this.changed = true;
    this.difficulty = difficulty;
    this.visible = true;
    this.released = false;
    this.samples = [];
    this.launch = null;
  }

  /** Míč letí: panel ustoupí, zůstane jen stopa tahu. */
  release(): void {
    this.changed = this.released = true;
  }

  hide(): void {
    this.changed = true;
    this.visible = false;
  }

  track(samples: Sample[], launch: Launch | null): void {
    this.changed = true;
    this.samples = samples;
    this.launch = launch;
  }

  resize(width: number, height: number): void {
    this.changed = true;
    const ratio = Math.min(devicePixelRatio, 2);
    this.canvas.width = width * ratio;
    this.canvas.height = height * ratio;
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  draw(): void {
    // mezi změnami se plátno nepřekresluje, na telefonu by zbytečně ubíralo výkon
    if (!this.changed) return;
    this.changed = false;
    const { ctx } = this;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    if (!this.visible) return;
    const reach = lengthFor(BANK_ZONE[1], innerHeight, this.difficulty);
    // vpravo, mimo hráče i koš; dole zbývá místo na tlačítko, pokud by se tím pás „o desku“ neschoval pod ovládání nahoře
    const under = innerHeight - 96 - reach > CONTROLS_BOTTOM;
    const y = under ? Math.min(innerHeight * 0.84, innerHeight - 96) : innerHeight * 0.84;
    const top = y - reach - 18;
    const half = Math.max(24, this.halfWidth(lengthFor(BANK_ZONE[1], innerHeight, this.difficulty)) + 12);
    // popisek je na jednom řádku; na úzkém displeji menší, aby panel nezakryl hráče
    ctx.font = `700 ${innerWidth < 480 ? 13 : 15}px system-ui, sans-serif`;
    const labelEnd = (ideal: number, label: string) => this.halfWidth(lengthFor(ideal, innerHeight, this.difficulty)) + 12 + ctx.measureText(label).width;
    const width = half + Math.max(labelEnd(BANK_IDEAL, BANK_LABEL), labelEnd(0, GOOD_LABEL)) + 12;
    const left = Math.min(innerWidth * 0.78 - half, innerWidth - width - 14);
    const x = left + half;
    const place = under ? { top: y + 40, right: innerWidth - left - width } : { top: y - 60, right: innerWidth - left + 8 };
    Object.assign(this.below.style, { top: `${place.top}px`, right: `${place.right}px`, minWidth: `${width}px` });
    ctx.fillStyle = `rgba(16, 20, 27, ${this.released ? 0.25 : 0.72})`;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(left, top, width, y - top + 34, 16);
    ctx.fill();
    ctx.stroke();
    this.lane(x, y);
    this.zone(x, y, BANK_ZONE, BANK_IDEAL, BANK, BANK_LABEL);
    this.zone(x, y, POWER_ZONE, 0, GOOD, GOOD_LABEL);
    if (this.samples.length > 1) this.trail(x, y);
    else this.startMark(x, y);
  }

  private halfWidth(length: number): number {
    return 3 + Math.tan(AIM_ZONE / this.difficulty.aimGain) * length;
  }

  private lane(x: number, y: number): void {
    const { ctx } = this;
    const length = lengthFor(BANK_ZONE[1], innerHeight, this.difficulty);
    const top = this.halfWidth(length);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.13)';
    ctx.beginPath();
    ctx.moveTo(x - 3, y);
    ctx.lineTo(x - top, y - length);
    ctx.lineTo(x + top, y - length);
    ctx.lineTo(x + 3, y);
    ctx.fill();
  }

  /** Pás, ve kterém má tah skončit; čára je ideál. */
  private zone(x: number, y: number, range: readonly [number, number], ideal: number, color: string, label: string): void {
    const { ctx } = this;
    const from = lengthFor(range[0], innerHeight, this.difficulty);
    const to = lengthFor(range[1], innerHeight, this.difficulty);
    const middle = lengthFor(ideal, innerHeight, this.difficulty);
    const half = this.halfWidth(middle);
    ctx.fillStyle = `rgba(${color}, 0.6)`;
    ctx.fillRect(x - half, y - to, half * 2, to - from);
    ctx.fillStyle = `rgb(${color})`;
    ctx.beginPath();
    ctx.roundRect(x - half - 6, y - middle - 2.5, half * 2 + 12, 5, 2.5);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + half + 12, y - middle);
  }

  private startMark(x: number, y: number): void {
    const { ctx } = this;
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, 16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.fill();
    // šipky ukazují směr tahu
    ctx.lineCap = ctx.lineJoin = 'round';
    for (let i = 0; i < 3; i++) {
      const at = y - 34 - i * 14;
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.9 - i * 0.28})`;
      ctx.beginPath();
      ctx.moveTo(x - 7, at);
      ctx.lineTo(x, at - 7);
      ctx.lineTo(x + 7, at);
      ctx.stroke();
    }
  }

  private trail(x: number, y: number): void {
    const { ctx } = this;
    const start = this.samples[0];
    const end = this.samples[this.samples.length - 1];
    ctx.save();
    ctx.translate(x - start.x, y - start.y);
    ctx.strokeStyle = ctx.fillStyle = this.color();
    ctx.lineWidth = 6;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    for (const s of this.samples) ctx.lineTo(s.x, s.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(end.x, end.y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** Bílá, dokud tah nedosáhl značky; pak barva výsledku. */
  private color(): string {
    if (!this.launch) return '#fff';
    const power = this.launch.speed / NOMINAL_SPEED - 1;
    if (Math.abs(this.launch.azimuth) > AIM_ZONE) return `rgb(${BAD})`;
    if (power < POWER_ZONE[0]) return '#fff';
    if (power <= POWER_ZONE[1]) return `rgb(${GOOD})`;
    return power >= BANK_ZONE[0] && power <= BANK_ZONE[1] ? `rgb(${BANK})` : `rgb(${BAD})`;
  }
}
