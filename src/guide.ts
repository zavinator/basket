import { lengthFor, SPOTS, type Difficulty, type Sample } from './input';
import { beatZone, gauge, LAST_HOLD } from './jump';
import type { Launch } from './physics/simulation';

const GOOD = '95, 224, 138';
const BANK = '255, 176, 103';
const BAD = '255, 106, 92';
const BANK_LABEL = 'o desku';
const GOOD_LABEL = 'čistý koš';
/** Kolik místa musí zbýt nad pásem „o desku“ [px]. */
const HEADROOM = 24;
/** Kroužek výskoku kolem prstu, aby ho nezakryl, a malý v panelu, než se začne [px]. */
const RING = { radius: 52, width: 9 };
const SMALL_RING = { radius: 25, width: 6 };

/**
 * Ukazatel tahu: pevná dráha se značkou ideální délky. Tah může začít kdekoli v panelu, do dráhy se
 * promítá relativně, takže se nic neposouvá. Stopa má barvu výsledku; po hodu zůstane stát, aby bylo vidět, co se stalo.
 */
export class Guide {
  /** Ukazatel i tlačítko pod ním jsou vlevo, pro leváky. */
  lefty = false;
  private visible = false;
  private changed = true;
  private released = false;
  private samples: Sample[] = [];
  private launch: Launch | null = null;
  private spot = SPOTS.free;
  /** Jak dlouho se drží prst při výskoku [s]; null, když se neskáče. */
  private held: number | null = null;
  private readonly ctx: CanvasRenderingContext2D;
  /** Okraje panelu na obrazovce [px]. */
  private readonly panel = { left: 0, top: 0, right: 0, bottom: 0 };

  /** Pod dráhu se umístí tlačítko `below`, na nízkém displeji vedle ní. */
  constructor(private readonly canvas: HTMLCanvasElement, private readonly below: HTMLElement, private difficulty: Difficulty) {
    this.ctx = canvas.getContext('2d')!;
    // po pádu grafiky prohlížeč plátno vrátí prázdné a s výchozím měřítkem
    canvas.addEventListener('contextrestored', () => this.resize(innerWidth, innerHeight));
  }

  ready(difficulty: Difficulty, spot = this.spot): void {
    this.changed = true;
    this.spot = spot;
    this.held = null;
    this.difficulty = difficulty;
    this.visible = true;
    this.released = false;
    this.samples = [];
    this.launch = null;
  }

  /** Výskok běží, prst se drží `held` sekund; naposledy předaný čas ukazuje, kdy hráč pustil. */
  jump(held: number): void {
    this.changed = true;
    this.held = Math.min(held, LAST_HOLD);
  }

  private get bankIdeal(): number {
    return (this.spot.bank[0] + this.spot.bank[1]) / 2;
  }

  /** Délka tahu na odchylku síly `power` [px]. */
  private length(power: number): number {
    return lengthFor(power, innerHeight, this.difficulty, this.spot);
  }

  /** Míč letí: panel ustoupí, zůstane jen stopa tahu. */
  release(): void {
    this.changed = this.released = true;
  }

  /** Zakrývá ukazatel tohle místo na obrazovce? */
  covers({ x, y }: Sample, margin: number): boolean {
    const { left, top, right, bottom } = this.panel;
    return x > left - margin && x < right + margin && y > top - margin && y < bottom + margin;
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
    const reach = this.length(this.spot.bank[1]);
    // na straně ruky, mimo hráče i koš; dole zbývá místo na tlačítko, pokud se tím pás „o desku“ nedostane až k hornímu okraji
    const under = innerHeight - 96 - reach > HEADROOM;
    const y = under ? Math.min(innerHeight * 0.84, innerHeight - 96) : innerHeight * 0.84;
    const top = y - reach - 18;
    const half = Math.max(24, this.halfWidth(reach) + 12);
    // popisek je na jednom řádku; na úzkém displeji menší, aby panel nezakryl hráče
    ctx.font = `700 ${innerWidth < 480 ? 13 : 15}px system-ui, sans-serif`;
    const labelEnd = (ideal: number, label: string) => this.halfWidth(this.length(ideal)) + 12 + ctx.measureText(label).width;
    const width = half + Math.max(labelEnd(this.bankIdeal, BANK_LABEL), labelEnd(0, GOOD_LABEL)) + 12;
    const inner = Math.min(innerWidth * 0.78 - half, innerWidth - width - 14);
    const outer = innerWidth - inner - width;
    const left = this.lefty ? outer : inner;
    const x = this.lefty ? left + width - half : left + half;
    Object.assign(this.panel, { left, top, right: left + width, bottom: y + 34 });
    const place = under ? { top: y + 40, edge: outer } : { top: y - 60, edge: innerWidth - inner + 8 };
    const [side, other] = this.lefty ? ['left', 'right'] : ['right', 'left'];
    Object.assign(this.below.style, { top: `${place.top}px`, [side]: `${place.edge}px`, [other]: 'auto', minWidth: `${width}px` });
    ctx.fillStyle = `rgba(16, 20, 27, ${this.released ? 0.25 : 0.72})`;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(left, top, width, y - top + 34, 16);
    ctx.fill();
    ctx.stroke();
    this.lane(x, y);
    this.zone(x, y, this.spot.bank, this.bankIdeal, BANK, BANK_LABEL);
    this.zone(x, y, this.spot.power, 0, GOOD, GOOD_LABEL);
    if (this.samples.length > 1) this.trail(x, y);
    else this.startMark(x, y);
    if (this.held !== null && this.samples.length) this.ring(this.samples[0], RING, this.held);
  }

  private halfWidth(length: number): number {
    return 3 + Math.tan(this.spot.aim / (this.difficulty.aimGain * this.spot.finesse.aim)) * length;
  }

  private lane(x: number, y: number): void {
    const { ctx } = this;
    const length = this.length(this.spot.bank[1]);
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
    const from = this.length(range[0]);
    const to = this.length(range[1]);
    const middle = this.length(ideal);
    const half = this.halfWidth(middle);
    ctx.fillStyle = `rgba(${color}, 0.6)`;
    ctx.fillRect(x - half, y - to, half * 2, to - from);
    ctx.fillStyle = `rgb(${color})`;
    ctx.beginPath();
    ctx.roundRect(x - half - 6, y - middle - 2.5, half * 2 + 12, 5, 2.5);
    ctx.fill();
    ctx.textAlign = this.lefty ? 'right' : 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, this.lefty ? x - half - 12 : x + half + 12, y - middle);
  }

  /**
   * Výskok jako cesta po kroužku: od spodku podřep, nahoru vzhůru, úplně nahoře vrchol a po druhé straně pád.
   * Zelený je úsek, kde má prst pustit.
   */
  private ring({ x, y }: Sample, { radius, width }: typeof RING, held: number | null): void {
    const { ctx, difficulty, spot } = this;
    const [low, high] = beatZone(difficulty, spot);
    const top = -Math.PI / 2;
    const arc = (from: number, to: number, color: string, size: number) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = size;
      ctx.beginPath();
      ctx.arc(x, y, radius, from, to);
      ctx.stroke();
    };
    ctx.lineCap = 'butt';
    arc(0, Math.PI * 2, `rgba(16, 20, 27, ${this.released ? 0.3 : 0.6})`, width + 4);
    arc(0, Math.PI * 2, 'rgba(255, 255, 255, 0.28)', width);
    arc(top - (Math.min(high, 1) * Math.PI) / 2, top - (low * Math.PI) / 2, `rgb(${GOOD})`, width);
    if (held === null) return;
    const at = Math.PI / 2 + gauge(held);
    const beat = 2 - gauge(held) / (Math.PI / 2);
    ctx.fillStyle = beat >= low && beat <= high ? '#fff' : this.released ? `rgb(${BAD})` : '#fff';
    ctx.strokeStyle = 'rgba(16, 20, 27, 0.9)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x + Math.cos(at) * radius, y + Math.sin(at) * radius, width, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  private startMark(x: number, y: number): void {
    const { ctx } = this;
    if (this.spot.jump) this.ring({ x, y }, SMALL_RING, null);
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, this.spot.jump ? 14 : 16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.fill();
    // šipky ukazují směr tahu
    ctx.lineCap = ctx.lineJoin = 'round';
    for (let i = 0; i < 3; i++) {
      const at = y - (this.spot.jump ? 44 : 34) - i * 14;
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
    const power = this.launch.speed / this.spot.nominal - 1;
    const { aim, bank, power: good } = this.spot;
    if (Math.abs(this.launch.azimuth) > aim) return `rgb(${BAD})`;
    if (power < good[0]) return '#fff';
    if (power <= good[1]) return `rgb(${GOOD})`;
    return power >= bank[0] && power <= bank[1] ? `rgb(${BANK})` : `rgb(${BAD})`;
  }
}
