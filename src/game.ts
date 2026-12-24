import { DIFFICULTIES, type Difficulty, type Level } from './input';
import { RIM } from './physics/constants';
import type { Simulation } from './physics/simulation';

const ROUNDS = { '10': '10 hodů', '20': '20 hodů', unlimited: 'Bez omezení' };
type Round = keyof typeof ROUNDS;
/** V neomezené hře ukazují tečky jen poslední hody. */
const RECENT = 10;
const BEST_KEY = 'basket.best.';
const LEVEL_KEY = 'basket.level';
const ROUND_KEY = 'basket.round';

const byId = (id: string) => document.getElementById(id)!;

// úložiště může být v soukromém režimu nebo vloženém rámu zakázané
function load(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function save(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // hodnota se jen neuloží
  }
}

/** Nejdelší řada košů za sebou. */
export function longestStreak(results: boolean[]): number {
  let best = 0;
  let current = 0;
  for (const made of results) {
    current = made ? current + 1 : 0;
    best = Math.max(best, current);
  }
  return best;
}

/** Volby v menu, průběh kola, skóre a HUD. */
export class Game {
  private results: boolean[] = [];
  playing = false;
  private level: Level = 'medium';
  private round: Round = '10';

  /** `onQuit` se volá, když hráč kolo přeruší tlačítkem Menu. */
  constructor(onStart: () => void, onQuit: () => void) {
    const level = load(LEVEL_KEY);
    if (level && level in DIFFICULTIES) this.level = level as Level;
    const round = load(ROUND_KEY);
    if (round && round in ROUNDS) this.round = round as Round;
    const labels = Object.fromEntries(Object.entries(DIFFICULTIES).map(([key, d]) => [key, d.label])) as Record<Level, string>;
    renderOptions('levels', labels, this.level, (value) => save(LEVEL_KEY, (this.level = value)));
    renderOptions('rounds', ROUNDS, this.round, (value) => save(ROUND_KEY, (this.round = value)));

    byId('start').addEventListener('click', () => {
      this.results = [];
      this.playing = true;
      byId('panel').hidden = true;
      byId('hud').hidden = false;
      byId('hint').hidden = false;
      this.render();
      onStart();
    });
    byId('menu').addEventListener('click', () => {
      onQuit();
      // neomezená hra se jinak než přerušením neukončí, proto ukáže výsledek
      if (this.shots === Infinity && this.results.length > 0) this.finish();
      else this.showPanel('Trestné hody', 'Kolo přerušeno, výsledek se nezapočítal.', 'Začít');
    });
  }

  get difficulty(): Difficulty {
    return DIFFICULTIES[this.level];
  }

  private get shots(): number {
    return this.round === 'unlimited' ? Infinity : Number(this.round);
  }

  ready(): void {
    byId('loading').hidden = true;
    byId('start').hidden = false;
  }

  record(sim: Simulation, tooSlow: boolean): void {
    this.results.push(sim.scored);
    byId('hint').hidden = true;
    this.render();
    const message = byId('message');
    [byId('verdict').textContent, byId('advice').textContent] = describe(sim, tooSlow);
    message.className = sim.scored ? 'show made' : 'show';
  }

  /** Připraví další hod; vrací false, když kolo skončilo. */
  next(): boolean {
    byId('message').className = '';
    if (this.results.length < this.shots) return true;
    this.finish();
    return false;
  }

  private finish(): void {
    const unlimited = this.shots === Infinity;
    const made = this.results.filter(Boolean).length;
    const value = unlimited ? longestStreak(this.results) : made;
    // klíč bez počtu hodů patří kolu deseti hodů
    const key = BEST_KEY + this.level + (this.round === '10' ? '' : `.${this.round}`);
    const best = Number(load(key) ?? 0);
    if (value > best) save(key, String(value));
    const record = value > best ? 'Nový osobní rekord!' : `Osobní rekord: ${best}${unlimited ? '' : ` z ${this.shots}`}.`;
    const streak = unlimited ? `Nejdelší série: ${value}. ` : '';
    this.showPanel(`${made} z ${this.results.length}`, `${streak}${record} Obtížnost ${this.difficulty.label.toLowerCase()}.`, 'Hrát znovu');
  }

  private showPanel(title: string, text: string, button: string): void {
    this.playing = false;
    byId('message').className = '';
    byId('title').textContent = title;
    byId('text').textContent = text;
    byId('start').textContent = button;
    byId('hud').hidden = true;
    byId('panel').hidden = false;
  }

  private render(): void {
    const count = this.results.length;
    const unlimited = this.shots === Infinity;
    const first = unlimited ? Math.max(0, count - RECENT + 1) : 0;
    const dots = Array.from({ length: unlimited ? RECENT : this.shots }, (_, i) => {
      const dot = document.createElement('i');
      const shot = first + i;
      dot.className = shot < count ? (this.results[shot] ? 'made' : 'missed') : shot === count ? 'current' : '';
      return dot;
    });
    byId('dots').replaceChildren(...dots);
    byId('score').textContent = String(this.results.filter(Boolean).length);
    byId('shot').textContent = unlimited ? `Hod ${count + 1}` : `Hod ${Math.min(count + 1, this.shots)} z ${this.shots}`;
  }
}

/** Skupina přepínačů v menu. */
function renderOptions<T extends string>(id: string, options: Record<T, string>, selected: T, onChange: (value: T) => void): void {
  for (const [value, text] of Object.entries(options) as [T, string][]) {
    const label = document.createElement('label');
    const input = Object.assign(document.createElement('input'), { type: 'radio', name: id, value, checked: value === selected });
    input.addEventListener('change', () => onChange(value));
    label.append(input, text);
    byId(id).append(label);
  }
}

/** Popis výsledku podle toho, kam míč doletěl před prvním odrazem. */
export function describe(sim: Simulation, tooSlow = false): [message: string, advice: string] {
  if (sim.scored) return [sim.touchedHoop ? 'Koš!' : 'Čistý koš!', ''];
  if (tooSlow) return ['Moc pomalu', 'Táhni rychleji'];
  const { x, z } = sim.arrival!;
  if (Math.abs(x) > Math.max(0.12, Math.abs(z))) {
    return x < 0 ? ['Vlevo', 'Táhni víc doprava'] : ['Vpravo', 'Táhni víc doleva'];
  }
  if (Math.abs(z) < RIM.radius * 0.3) return ['Těsně vedle', ''];
  return z > 0 ? ['Krátké', 'Prodluž tah'] : ['Dlouhé', 'Zkrať tah'];
}
