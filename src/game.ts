import { DIFFICULTIES, type Difficulty, type Level } from './input';
import { RELEASES } from './changelog';
import { Medals, MEDALS, type Award, type Medal, type ShotResult } from './medals';
import { RIM } from './physics/constants';
import type { Simulation } from './physics/simulation';
import { load, save } from './storage';
import type { BoardState } from './textures';

/** Sestaveno na GitHubu k vydání (viz vite.config.ts). */
declare const __RELEASED__: boolean;

interface Mode {
  label: string;
  text: string;
  /** Počet hodů; bez něj kolo končí jinak. */
  shots?: number;
  /** Počet chyb, po kterých kolo končí. */
  lives?: number;
  /** Časový limit kola [s]. */
  seconds?: number;
  /** Každý hod má zadáno, jak má do koše spadnout. */
  called?: boolean;
}
const MODES = {
  '10': { label: '10 hodů', text: 'Deset trestných hodů, kolik jich dáš?', shots: 10 },
  '20': { label: '20 hodů', text: 'Delší kolo pro klidnou ruku.', shots: 20 },
  time: { label: 'Na čas', text: 'Co nejvíc košů za 60 sekund.', seconds: 60 },
  survival: { label: 'Tři životy', text: 'Házíš, dokud třikrát nemineš.', lives: 3 },
  called: { label: 'Na přání', text: 'Deset hodů a u každého zadání: čistě, nebo o desku.', shots: 10, called: true },
  unlimited: { label: 'Volná hra', text: 'Bez konce, počítá se nejdelší série.' },
} satisfies Record<string, Mode>;
type ModeName = keyof typeof MODES;
type Call = 'clean' | 'bank';
const CALLS: Record<Call, string> = { clean: 'čistý koš', bank: 'koš o desku' };

/** Bez daného počtu hodů ukazují tečky jen ty poslední. */
const RECENT = 10;
const BEST_KEY = 'basket.best.';
const LEVEL_KEY = 'basket.level';
const ROUND_KEY = 'basket.round';
const HINT = 'Rychlým tahem dojeď k zelené značce.';

const byId = (id: string) => document.getElementById(id)!;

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

/** Volby v menu, průběh kola, skóre, medaile a HUD. */
export class Game {
  private results: boolean[] = [];
  playing = false;
  private level: Level = 'medium';
  private modeName: ModeName = '10';
  private clock = 0;
  private call: Call = 'clean';
  private readonly medals = new Medals();
  /** Naposledy zobrazený stav tabule. */
  private shown = '';
  private readonly toasts: Award[] = [];
  private toasting = false;

  /** `onQuit` se volá, když hráč kolo přeruší tlačítkem Menu; `onBoard` při každé změně údajů na tabuli. */
  constructor(onStart: () => void, onQuit: () => void, private readonly onBoard: (state: BoardState) => void) {
    const level = load(LEVEL_KEY);
    if (level && level in DIFFICULTIES) this.level = level as Level;
    const mode = load(ROUND_KEY);
    if (mode && mode in MODES) this.modeName = mode as ModeName;
    const labels = (all: Record<string, { label: string }>) => Object.fromEntries(Object.entries(all).map(([key, d]) => [key, d.label]));
    renderOptions('levels', labels(DIFFICULTIES) as Record<Level, string>, this.level, (value) => save(LEVEL_KEY, (this.level = value)));
    renderOptions('rounds', labels(MODES) as Record<ModeName, string>, this.modeName, (value) => {
      save(ROUND_KEY, (this.modeName = value));
      this.describeMode();
    });
    this.describeMode();
    this.renderMedals();

    byId('start').addEventListener('click', () => {
      this.results = [];
      this.clock = 0;
      this.playing = true;
      this.medals.startRound();
      byId('panel').hidden = true;
      byId('hud').hidden = false;
      byId('hint').textContent = HINT;
      this.prepareCall();
      this.render();
      onStart();
    });
    byId('menu').addEventListener('click', () => {
      onQuit();
      // volná hra se jinak než přerušením neukončí, proto ukáže výsledek
      if (this.modeName === 'unlimited' && this.results.length > 0) this.finish();
      else this.showPanel('Trestné hody', 'Kolo přerušeno, výsledek se nezapočítal.', 'Začít');
    });
    renderNews();
    for (const id of ['medals', 'news']) {
      for (const open of [true, false]) {
        byId(`${id}-${open ? 'open' : 'close'}`).addEventListener('click', () => {
          byId(id).hidden = !open;
          byId('setup').hidden = open;
        });
      }
    }
  }

  get difficulty(): Difficulty {
    return DIFFICULTIES[this.level];
  }

  private get mode(): Mode {
    return MODES[this.modeName];
  }

  /** Hraje se na čas, míč se má vracet co nejdřív. */
  get hurry(): boolean {
    return this.mode.seconds !== undefined;
  }

  private get made(): number {
    return this.results.filter(Boolean).length;
  }

  /** Kolo dospělo ke konci. */
  get over(): boolean {
    const { shots = Infinity, lives = Infinity, seconds = Infinity } = this.mode;
    return this.results.length >= shots || this.results.length - this.made >= lives || this.clock >= seconds;
  }

  ready(): void {
    byId('loading').hidden = true;
    byId('start').hidden = false;
  }

  /** Posune čas kola. */
  tick(dt: number): void {
    if (!this.playing) return;
    const before = Math.floor(this.clock);
    this.clock = Math.min(this.clock + dt, this.mode.seconds ?? Infinity);
    if (Math.floor(this.clock) === before) return;
    this.renderShot();
    this.updateBoard();
  }

  hideHint(): void {
    byId('hint').hidden = true;
  }

  record(sim: Simulation, tooSlow: boolean, spin: boolean): void {
    const shot: ShotResult = { ok: sim.scored, scored: sim.scored, clean: !sim.touchedHoop, bank: sim.touchedBoard, spin };
    if (this.mode.called) shot.ok &&= shot[this.call];
    this.results.push(shot.ok);
    this.render();
    const message = byId('message');
    const [verdict, tip] = describe(sim, tooSlow);
    const advice = sim.scored && !shot.ok ? `Zadání bylo: ${CALLS[this.call]}` : tip;
    byId('verdict').textContent = verdict;
    byId('advice').textContent = advice;
    message.className = shot.ok ? 'show made' : 'show';
    this.celebrate(this.medals.record(shot, this.level));
  }

  /** Připraví další hod; vrací false, když kolo skončilo. */
  next(): boolean {
    byId('message').className = '';
    if (this.over) {
      this.finish();
      return false;
    }
    this.prepareCall();
    this.renderShot();
    return true;
  }

  private prepareCall(): void {
    if (!this.mode.called) {
      byId('hint').hidden = this.results.length > 0;
      return;
    }
    this.call = Math.random() < 0.5 ? 'clean' : 'bank';
    byId('hint').textContent = `Teď: ${CALLS[this.call]}`;
    byId('hint').hidden = false;
  }

  private finish(): void {
    const { shots } = this.mode;
    const { made } = this;
    const free = this.modeName === 'unlimited';
    const value = free ? longestStreak(this.results) : made;
    // klíč bez režimu patří kolu deseti hodů
    const key = BEST_KEY + this.level + (this.modeName === '10' ? '' : `.${this.modeName}`);
    const best = Number(load(key) ?? 0);
    if (value > best) save(key, String(value));
    const record = value > best ? 'Nový osobní rekord!' : `Osobní rekord: ${best}${shots ? ` z ${shots}` : ''}.`;
    const streak = free ? `Nejdelší série: ${value}. ` : '';
    this.celebrate(this.medals.finish(this.modeName, made, this.results.length, this.level));
    this.showPanel(`${made} z ${this.results.length}`, `${this.mode.label}, obtížnost ${this.difficulty.label.toLowerCase()}. ${streak}${record}`, 'Hrát znovu');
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

  private describeMode(): void {
    byId('mode-text').textContent = this.mode.text;
  }

  private render(): void {
    const count = this.results.length;
    const { shots } = this.mode;
    const first = shots ? 0 : Math.max(0, count - RECENT + 1);
    const dots = Array.from({ length: shots ?? RECENT }, (_, i) => {
      const dot = document.createElement('i');
      const shot = first + i;
      dot.className = shot < count ? (this.results[shot] ? 'made' : 'missed') : shot === count ? 'current' : '';
      return dot;
    });
    byId('dots').replaceChildren(...dots);
    byId('score').textContent = String(this.made);
    this.renderShot();
    this.updateBoard();
  }

  private renderShot(): void {
    const count = this.results.length;
    const { shots, lives, seconds } = this.mode;
    byId('shot').textContent = seconds ? `Zbývá ${seconds - Math.floor(this.clock)} s`
      : lives ? `Životy ${'♥'.repeat(lives - count + this.made)}${'♡'.repeat(count - this.made)}`
        : shots ? `Hod ${Math.min(count + 1, shots)} z ${shots}` : `Hod ${count + 1}`;
  }

  private updateBoard(): void {
    const { made, clock } = this;
    const { seconds } = this.mode;
    const now = new Date();
    const left = Math.ceil((seconds ?? 0) - clock);
    const [big, small] = seconds ? [Math.floor(left / 60), left % 60] : [now.getHours(), now.getMinutes()];
    const state: BoardState = {
      made,
      missed: this.results.length - made,
      time: `${big}:${String(small).padStart(2, '0')}`,
    };
    // tabule se překresluje jen při změně, na telefonu stojí výkon
    const key = JSON.stringify(state);
    if (key !== this.shown) this.onBoard(state);
    this.shown = key;
  }

  /** Oznámí nové medaile jednu po druhé. */
  private celebrate(medals: Award[]): void {
    if (!medals.length) return;
    this.renderMedals();
    this.toasts.push(...medals);
    if (!this.toasting) this.showToast();
  }

  private showToast(): void {
    const [medal] = this.toasts;
    const toast = byId('toast');
    this.toasting = !!medal;
    toast.classList.toggle('show', this.toasting);
    if (!medal) return;
    toast.replaceChildren(medalIcon(medal, true), Object.assign(document.createElement('div'), { innerHTML: '<small></small><b></b><span></span>' }));
    const level = DIFFICULTIES[medal.level].label.toLowerCase();
    toast.querySelector('small')!.textContent = `${medal.upgrade ? 'Vylepšená' : 'Nová'} medaile${medal.anyLevel ? '' : ` · obtížnost ${level}`}`;
    toast.querySelector('b')!.textContent = medal.name;
    toast.querySelector('span')!.textContent = medal.text;
    setTimeout(() => {
      toast.classList.remove('show');
      this.toasts.shift();
      setTimeout(() => this.showToast(), 300);
    }, 2600);
  }

  private renderMedals(): void {
    const { earned, total } = this.medals;
    byId('medals-open').textContent = `Medaile ${earned.size}/${MEDALS.length}`;
    byId('medals-total').textContent = `Celkem proměněných košů: ${total}. Štítek ukazuje nejvyšší obtížnost, na které medaili máš.`;
    byId('medal-list').replaceChildren(...MEDALS.map((m) => {
      const item = document.createElement('li');
      item.className = earned.has(m.id) ? '' : 'locked';
      const text = document.createElement('div');
      text.append(Object.assign(document.createElement('b'), { textContent: m.name }), Object.assign(document.createElement('span'), { textContent: m.text }));
      const level = earned.get(m.id);
      if (level && !m.anyLevel) text.append(Object.assign(document.createElement('em'), { className: level, textContent: DIFFICULTIES[level].label }));
      item.append(medalIcon(m, earned.has(m.id)), text);
      return item;
    }));
  }
}

/** Označení verze v menu a seznam změn po vydáních. */
function renderNews(): void {
  byId('news-open').textContent = `${__RELEASED__ ? 'Verze' : 'Náhled po verzi'} ${RELEASES[0].date} · Co je nového`;
  byId('news-list').replaceChildren(...RELEASES.flatMap(({ date, changes }) => {
    const list = document.createElement('ul');
    list.append(...changes.map((text) => Object.assign(document.createElement('li'), { textContent: text })));
    return [Object.assign(document.createElement('h2'), { textContent: date }), list];
  }));
}

function medalIcon(medal: Medal, earned: boolean): HTMLElement {
  return Object.assign(document.createElement('i'), { className: `medal ${earned ? medal.tier : 'none'}`, textContent: medal.mark });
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
  if (sim.scored) return [sim.touchedBoard ? 'Koš o desku!' : sim.touchedHoop ? 'Koš!' : 'Čistý koš!', ''];
  if (tooSlow) return ['Moc pomalu', 'Táhni rychleji'];
  const { x, z } = sim.arrival!;
  if (Math.abs(x) > Math.max(0.12, Math.abs(z))) {
    return x < 0 ? ['Vlevo', 'Táhni víc doprava'] : ['Vpravo', 'Táhni víc doleva'];
  }
  if (Math.abs(z) < RIM.radius * 0.3) return ['Těsně vedle', ''];
  return z > 0 ? ['Krátké', 'Prodluž tah'] : ['Dlouhé', 'Zkrať tah'];
}
