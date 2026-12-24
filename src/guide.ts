import { AIM_ZONE, BANK_ZONE, idealLength, lengthFor, NOMINAL_SPEED, POWER_ZONE, type Difficulty, type Sample } from './input';
import type { Launch } from './physics/simulation';

const GOOD = '95, 224, 138';
const BANK = '255, 176, 103';
const BAD = '255, 106, 92';

/**
 * Ukazatel tahu: pevná dráha se značkou ideální délky. Tah může začít kdekoli, do dráhy se
 * promítá relativně, takže se nic neposouvá. Stopa má barvu výsledku; po hodu zůstane stát, aby bylo vidět, co se stalo.
 */
export class Guide {
  private visible = false;
  private samples: Sample[] = [];
  private launch: Launch | null = null;
  private readonly ctx: CanvasRenderingContext2D;

  constructor(private readonly canvas: HTMLCanvasElement, private difficulty: Difficulty) {
    this.ctx = canvas.getContext('2d')!;
  }

  ready(difficulty: Difficulty): void {
    this.difficulty = difficulty;
    this.visible = true;
    this.samples = [];
    this.launch = null;
  }

  hide(): void {
    this.visible = false;
  }

  track(samples: Sample[], launch: Launch | null): void {
    this.samples = samples;
    this.launch = launch;
  }

  resize(width: number, height: number): void {
    const ratio = Math.min(devicePixelRatio, 2);
    this.canvas.width = width * ratio;
    this.canvas.height = height * ratio;
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  draw(): void {
    const { ctx } = this;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    if (!this.visible) return;
    // vpravo, mimo hráče i koš
    const x = innerWidth * 0.78;
    const y = innerHeight * 0.84;
    this.lane(x, y);
    this.zone(x, y, BANK_ZONE, (BANK_ZONE[0] + BANK_ZONE[1]) / 2, BANK, 0.25, 'od desky');
    this.zone(x, y, POWER_ZONE, 0, GOOD, 0.75, 'čistý koš');
    if (this.samples.length > 1) this.trail(x, y);
    else this.startMark(x, y);
  }

  private halfWidth(length: number): number {
    return 3 + Math.tan(AIM_ZONE / this.difficulty.aimGain) * length;
  }

  private lane(x: number, y: number): void {
    const { ctx } = this;
    const length = idealLength(innerHeight);
    const top = this.halfWidth(length);
    ctx.fillStyle = `rgba(${GOOD}, 0.22)`;
    ctx.beginPath();
    ctx.moveTo(x - 3, y);
    ctx.lineTo(x - top, y - length);
    ctx.lineTo(x + top, y - length);
    ctx.lineTo(x + 3, y);
    ctx.fill();
  }

  /** Pás, ve kterém má tah skončit; čára je ideál. */
  private zone(x: number, y: number, range: readonly [number, number], ideal: number, color: string, alpha: number, label: string): void {
    const { ctx } = this;
    const from = lengthFor(range[0], innerHeight, this.difficulty);
    const to = lengthFor(range[1], innerHeight, this.difficulty);
    const middle = lengthFor(ideal, innerHeight, this.difficulty);
    const half = this.halfWidth(middle);
    ctx.fillStyle = `rgba(${color}, ${alpha * 0.6})`;
    ctx.fillRect(x - half, y - to, half * 2, to - from);
    ctx.fillStyle = `rgba(${color}, ${Math.min(1, alpha * 1.3)})`;
    ctx.fillRect(x - half - 6, y - middle - 2, half * 2 + 12, 4);
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = '#000';
    ctx.shadowBlur = 5;
    ctx.fillStyle = '#fff';
    ctx.fillText(label, x - half - 14, y - middle);
    ctx.shadowBlur = 0;
  }

  private startMark(x: number, y: number): void {
    const { ctx } = this;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, 16, 0, Math.PI * 2);
    ctx.stroke();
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
