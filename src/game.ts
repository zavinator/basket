import { followBack } from './back';
import { DIFFICULTIES, isSpun, SPOTS, type Difficulty, type Level, type Spot, type SpotName } from './input';
import { canVibrate } from './haptics';
import { beatZone, type JumpShot } from './jump';
import { KickOffer } from './kick';
import { Mood, type Reach } from './lines';
import { RELEASES } from './changelog';
import { LOOKS, type LookName } from './looks';
import { MEDAL_GROUPS, Medals, MEDALS, type Award, type Discovery, type Medal, type ShotResult } from './medals';
import type { Launch, Simulation } from './physics/simulation';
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
  /** Střídají se dva hráči; po stejném počtu košů následuje rozstřel po dvojicích hodů. */
  duel?: boolean;
}
const MODES = {
  '10': { label: '10 hodů', text: 'Deset hodů, kolik jich dáš?', shots: 10 },
  '20': { label: '20 hodů', text: 'Delší kolo pro klidnou ruku.', shots: 20 },
  time: { label: 'Na čas', text: 'Co nejvíc košů za 60 sekund.', seconds: 60 },
  survival: { label: 'Tři životy', text: 'Házíš, dokud třikrát nemineš.', lives: 3 },
  unlimited: { label: 'Volná hra', text: 'Bez konce, počítá se nejdelší série.' },
  duel: { label: '2 hráči', text: 'Střídáte se, každý má deset hodů.', shots: 20, duel: true },
} satisfies Record<string, Mode>;
type ModeName = keyof typeof MODES;

/** Bez daného počtu hodů ukazují tečky jen ty poslední. */
const RECENT = 10;
const BEST_KEY = 'basket.best.';
const LEVEL_KEY = 'basket.level';
const SPOT_KEY = 'basket.spot';
/** Hráč domácích (a všech her jednoho hráče) a hostů. */
const LOOK_KEYS = ['basket.player', 'basket.guest'];
const DEFAULT_LOOKS: LookName[] = ['cepa', 'stanley'];
const ROUND_KEY = 'basket.round';
const SOUND_KEY = 'basket.sound';
const MUSIC_KEY = 'basket.music';
const VOLUME_KEY = 'basket.volume';
/** Hudba hraje potichu na pozadí [%]. */
const QUIET = 40;
const REPLAY_KEY = 'basket.replay';
const VIBRATION_KEY = 'basket.vibration';
const LEFTY_KEY = 'basket.lefty';
const PARROT_KEY = 'basket.parrot';
const SIDES = ['Domácí', 'Hosté'];
const HINT = 'Rychle táhni v panelu k zelené značce.';
const JUMP_HINT = 'Podrž prst v panelu a nahoře táhni k zelené.';
const SPOT_LABELS: Record<SpotName, string> = { free: 'Šestky', three: 'Trojky' };
/** Od kterého okamžiku je hod z výskoku znatelně ještě při odrazu a kdy už v pádu (1 odraz, 0 vrchol, -1 dopad). */
const RISING = 0.5;
const FADING = -0.35;
/** Odchylka od vrcholu, která se bere jako přesně na něm: asi 0,02 s. */
const PEAK = 0.08;
/** Kolik medailí se ukáže najednou, aby se vešly i na malý telefon. */
const TOASTS = 4;
/** Stránky, které se otevírají z menu. */
const PAGES = ['help', 'medals', 'settings', 'news'];

const byId = (id: string) => document.getElementById(id)!;

/** Naposledy zvolený hráč domácích (0), nebo hostů (1). */
export function savedLook(side = 0): LookName {
  const look = load(LOOK_KEYS[side]);
  return look && look in LOOKS ? (look as LookName) : DEFAULT_LOOKS[side];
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

/** Koše domácích a hostů, kteří se střídají po jednom hodu. */
export function duelScore(results: boolean[]): [home: number, away: number] {
  const made = (side: number) => results.filter((ok, i) => ok && i % 2 === side).length;
  return [made(0), made(1)];
}

/** Souboj je rozhodnutý, když mají oba stejně hodů, aspoň předepsaný počet, a různě košů. */
export function duelOver(results: boolean[], shots: number): boolean {
  const [home, away] = duelScore(results);
  return results.length >= shots && results.length % 2 === 0 && home !== away;
}

/** Volby v menu, průběh kola, skóre, medaile a HUD. */
export class Game {
  private results: boolean[] = [];
  playing = false;
  paused = false;
  /** Přehrávat zpomalené záběry. */
  replays = load(REPLAY_KEY) !== 'off';
  vibrations = canVibrate && load(VIBRATION_KEY) !== 'off';
  sounds = load(SOUND_KEY) !== 'off';
  music = load(MUSIC_KEY) !== 'off';
  /** Hlasitost hudby 0–1. */
  volume = Number(load(VOLUME_KEY) ?? QUIET) / 100;
  /** Ovládání pro levou ruku. */
  lefty = load(LEFTY_KEY) === 'on';
  /** Do haly může přiletět Papoušek. */
  parrot = load(PARROT_KEY) !== 'off';
  /** Nabídka nakopnutí míče po minutých hodech; v souboji ji má každý hráč svou. */
  private offers = [new KickOffer(), new KickOffer()];
  private moods = [new Mood(), new Mood()];
  /** Kdo je v souboji na řadě: 0 domácí, 1 hosté. */
  private side = 0;
  /** Z právě nakopnutého míče už padl koš. */
  private kickScored = false;
  private level: Level = 'medium';
  private spotName: SpotName = 'free';
  private readonly looks = [savedLook(0), savedLook(1)];
  private modeName: ModeName = '10';
  private clock = 0;
  private readonly medals = new Medals();
  /** Naposledy zobrazený stav tabule. */
  private shown = '';
  private readonly toasts: Award[] = [];
  private readonly moved = followBack(() => (this.playing ? (this.paused ? 1 : 2) : this.page ? 1 : 0), () => {
    if (this.active) this.pause(true);
    else byId(this.playing ? 'quit' : `${this.page}-close`).click();
  });
  private toasting = false;

  /** `onPause` se volá před pauzou, `onQuit`, když hráč kolo ukončí; `onBoard` při každé změně údajů na tabuli, `onMusic` při změně nastavení hudby, `onLook`, když se v menu změní hráč, který se má ukázat. */
  constructor(onStart: () => void, private readonly onPause: () => void, onQuit: () => void, private readonly onBoard: (state: BoardState) => void, onMusic: () => void, onLook: (look: LookName, away: boolean) => void) {
    const level = load(LEVEL_KEY);
    if (level && level in DIFFICULTIES) this.level = level as Level;
    const spot = load(SPOT_KEY);
    if (spot && spot in SPOTS) this.spotName = spot as SpotName;
    const mode = load(ROUND_KEY);
    if (mode && mode in MODES) this.modeName = mode as ModeName;
    const labels = (all: Record<string, { label: string }>) => Object.fromEntries(Object.entries(all).map(([key, d]) => [key, d.label]));
    renderOptions('spots', SPOT_LABELS, this.spotName, (value) => save(SPOT_KEY, (this.spotName = value)));
    ['players', 'guests'].forEach((id, side) => renderOptions(id, labels(LOOKS) as Record<LookName, string>, this.looks[side], (value) => {
      save(LOOK_KEYS[side], (this.looks[side] = value));
      onLook(value, side === 1);
    }));
    renderOptions('levels', labels(DIFFICULTIES) as Record<Level, string>, this.level, (value) => save(LEVEL_KEY, (this.level = value)));
    renderOptions('rounds', labels(MODES) as Record<ModeName, string>, this.modeName, (value) => {
      save(ROUND_KEY, (this.modeName = value));
      this.describeMode();
      onLook(this.looks[0], false);
    });
    this.describeMode();
    this.renderMedals();

    byId('start').addEventListener('click', () => {
      this.results = [];
      this.clock = 0;
      this.playing = true;
      this.side = 0;
      this.offers = [new KickOffer(), new KickOffer()];
      this.moods = [new Mood(this.spot.jump), new Mood(this.spot.jump)];
      byId('kick').hidden = true;
      this.medals.startRound();
      byId('panel').hidden = true;
      byId('hud').hidden = false;
      byId('hint').textContent = this.spot.jump ? JUMP_HINT : HINT;
      this.showHint();
      this.render();
      this.moved();
      onStart();
    });
    byId('vibrations').hidden = !canVibrate;
    renderSwitch('sounds', SOUND_KEY, this.sounds, (on) => (this.sounds = on));
    const volume = byId('volume').querySelector('input')!;
    volume.value = String(this.volume * 100);
    volume.disabled = !this.music;
    volume.addEventListener('input', () => {
      save(VOLUME_KEY, volume.value);
      this.volume = Number(volume.value) / 100;
      onMusic();
    });
    renderSwitch('music', MUSIC_KEY, this.music, (on) => {
      this.music = on;
      volume.disabled = !on;
      onMusic();
    });
    renderSwitch('replays', REPLAY_KEY, this.replays, (on) => (this.replays = on));
    renderSwitch('vibrations', VIBRATION_KEY, this.vibrations, (on) => (this.vibrations = on));
    renderSwitch('lefty', LEFTY_KEY, this.lefty, (on) => (this.lefty = on));
    renderSwitch('parrot', PARROT_KEY, this.parrot, (on) => (this.parrot = on));
    byId('menu').addEventListener('click', () => this.pause(true));
    byId('resume').addEventListener('click', () => this.pause(false));
    addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.repeat) return;
      if (this.page) byId(`${this.page}-close`).click();
      else if (this.playing) this.pause(!this.paused);
    });
    byId('quit').addEventListener('click', () => {
      this.pause(false);
      this.side = 0;
      onQuit();
      // volná hra se jinak než přerušením neukončí, proto ukáže výsledek
      if (this.modeName === 'unlimited' && this.results.length > 0) this.finish();
      else this.showPanel('Trestné hody', 'Přerušené kolo se nezapočítalo.', 'Začít');
    });
    renderNews();
    for (const id of PAGES) {
      for (const open of [true, false]) {
        byId(`${id}-${open ? 'open' : 'close'}`).addEventListener('click', () => {
          byId(id).hidden = !open;
          byId('setup').hidden = open;
          this.moved();
        });
      }
    }
  }

  /** Hra běží, není v menu ani v pauze. */
  get active(): boolean {
    return this.playing && !this.paused;
  }

  /** Otevřená stránka z menu. */
  private get page(): string | undefined {
    return PAGES.find((id) => !byId(id).hidden);
  }

  private pause(on: boolean): void {
    if (on) this.onPause();
    this.paused = on;
    byId('pause-text').textContent = this.modeName === 'unlimited' ? 'Po ukončení uvidíš výsledek.' : 'Ukončené kolo se nezapočítá.';
    byId('pause').hidden = !on;
    byId('setup').hidden = on;
    byId('panel').hidden = !on;
    if (on) byId('resume').focus();
    this.moved();
  }

  get difficulty(): Difficulty {
    return DIFFICULTIES[this.level];
  }

  /** Odkud se střílí. */
  get spot(): Spot {
    return SPOTS[this.spotName];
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
    if (this.mode.duel) return duelOver(this.results, this.mode.shots!);
    const { shots = Infinity, lives = Infinity, seconds = Infinity } = this.mode;
    return this.results.length >= shots || this.results.length - this.made >= lives || this.clock >= seconds;
  }

  ready(): void {
    byId('loading').hidden = true;
    byId('setup').hidden = false;
    this.moved();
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

  /** Na řadě jsou hosté. */
  get away(): boolean {
    return !!this.mode.duel && this.side === 1;
  }

  /** Hráč, který je na řadě. */
  get look(): LookName {
    return this.looks[+this.away];
  }

  /** Hráč hostů; null, když se nehraje souboj. */
  get guest(): LookName | null {
    return this.mode.duel ? this.looks[1] : null;
  }

  /** Kolo má daný počet hodů. */
  get counted(): boolean {
    return this.mode.shots !== undefined;
  }

  /** Souboj dvou hráčů, kteří se po každém hodu střídají. */
  get duel(): boolean {
    return !!this.mode.duel;
  }

  /** Hráč hodil nebo nakopl míč. */
  hideHint(): void {
    byId('hint').hidden = true;
    byId('kick').hidden = true;
  }

  private get offer(): KickOffer {
    return this.offers[this.mode.duel ? this.side : 0];
  }

  /** Nálada hráče, který právě hází. */
  get mood(): Mood {
    return this.moods[this.mode.duel ? this.side : 0];
  }

  /** Míč se nakopl; do výsledků se to nepočítá, jen případný koš se pochválí. */
  kicked(): void {
    this.offer.use();
    this.kickScored = false;
    this.hideHint();
  }

  /** Pochválí koš nohou; vrací true jen poprvé. */
  praiseKick(): boolean {
    if (this.kickScored) return false;
    this.kickScored = true;
    if (!this.mode.duel) this.celebrate(this.medals.kick(true, this.level));
    byId('verdict').textContent = 'Koš nohou!';
    byId('advice').textContent = 'Paráda, ale nepočítá se';
    byId('message').className = 'show made';
    return true;
  }

  /** Papoušek zhasl nebo rozsvítil. Medaile za dění v hale jsou na rozdíl od těch za hody i v souboji. */
  lights(on: boolean): void {
    if (this.playing) this.celebrate(this.medals.lights(on, this.level));
  }

  /** Hráč objevil překvapení v hale nebo si poprvé zahrál za vybraného hráče. */
  found(id: Discovery): void {
    this.celebrate(this.medals.found(id, this.level));
  }

  /** Míč je po nakopnutí zpátky u střelce, hází se dál. */
  resume(): void {
    byId('message').className = '';
    if (!this.mode.duel) this.celebrate(this.medals.kick(false, this.level));
    this.showHint();
  }

  /** Hráč dopadl i s míčem v ruce. */
  landed(): void {
    byId('verdict').textContent = 'Pozdě';
    byId('advice').textContent = 'Hoď dřív, než dopadneš';
    byId('message').className = 'show';
  }

  clearMessage(): void {
    byId('message').className = '';
  }

  /** `aim` je hod tak, jak vyšel z tahu, `jump` jeho načasování ve výskoku. */
  record(sim: Simulation, aim: Launch, tooSlow: boolean, dark: boolean, jump: JumpShot | null): void {
    const rush = jump ? rushOf(jump, this.difficulty, this.spot) : 0;
    const three = jump && phaseOf(jump.timing, !rush);
    const hour = new Date().getHours();
    const shot: ShotResult = { scored: sim.scored, clean: sim.clean, bank: sim.touchedBoard, corner: !sim.scored && sim.touchedCorner, airball: !sim.scored && !sim.touchedHoop, spin: isSpun(aim), dark, three, night: hour >= 22 || hour < 4 };
    this.results.push(shot.scored);
    this.offer.record(sim.scored);
    this.mood.record(sim.scored, this.offer.open && !this.hurry && !this.over);
    this.render();
    const message = byId('message');
    const [verdict, advice] = describe(sim, aim, tooSlow, this.spot, rush);
    byId('verdict').textContent = verdict;
    byId('advice').textContent = advice;
    message.className = shot.scored ? 'show made' : 'show';
    if (!this.mode.duel) this.celebrate(this.medals.record(shot, this.level));
    this.found(this.look);
  }

  /** Připraví další hod; vrací false, když kolo skončilo. */
  next(): boolean {
    byId('message').className = '';
    if (this.over) {
      this.finish();
      return false;
    }
    this.side = this.results.length % 2;
    this.showHint();
    if (this.mode.duel) this.render();
    else this.renderShot();
    // na čas není na blbnutí čas
    byId('kick').hidden = this.hurry || !this.offer.open;
    return true;
  }

  /** Před prvním hodem poradí s ovládáním, ve dvou připomene, kdo je na řadě. */
  private showHint(): void {
    if (this.mode.duel) byId('hint').textContent = `Na řadě: ${SIDES[this.side].toLowerCase()}`;
    byId('hint').hidden = !this.mode.duel && this.results.length > 0;
  }

  private finish(): void {
    const { shots } = this.mode;
    const { made } = this;
    if (this.mode.duel) {
      const [home, away] = duelScore(this.results);
      this.celebrate(this.medals.finish(this.modeName, Math.max(home, away), this.results.length / 2, this.level));
      const extra = this.results.length > shots! ? ' po rozstřelu' : '';
      this.showPanel(`${home} : ${away}`, `Vyhráli ${SIDES[home > away ? 0 : 1].toLowerCase()}${extra}!`, 'Odveta');
      return;
    }
    const free = this.modeName === 'unlimited';
    const value = free ? longestStreak(this.results) : made;
    // klíč bez režimu patří kolu deseti hodů
    const key = BEST_KEY + this.level + (this.modeName === '10' ? '' : `.${this.modeName}`) + (this.spotName === 'free' ? '' : `.${this.spotName}`);
    const best = Number(load(key) ?? 0);
    if (value > best) save(key, String(value));
    const record = value > best ? 'Nový osobní rekord!' : `Osobní rekord: ${best}${shots ? ` z ${shots}` : ''}.`;
    const streak = free ? `Nejdelší série: ${value}. ` : '';
    this.celebrate(this.medals.finish(this.modeName, made, this.results.length, this.level, this.spot.jump));
    this.showPanel(`${made} z ${this.results.length}`, streak + record, 'Hrát znovu');
  }

  private showPanel(title: string, text: string, button: string): void {
    this.playing = false;
    byId('message').className = '';
    byId('title').textContent = title;
    byId('text').textContent = text;
    byId('start').textContent = button;
    byId('hud').hidden = true;
    byId('panel').hidden = false;
    this.moved();
  }

  private describeMode(): void {
    byId('mode-text').textContent = this.mode.text;
    byId('setup').classList.toggle('duel', this.duel);
    byId('guests').hidden = !this.duel;
    byId('players').querySelector('legend')!.textContent = this.duel ? SIDES[0] : 'Hráč';
  }

  private render(): void {
    const { duel } = this.mode;
    // v souboji patří tečky hráči, který je na řadě
    const results = duel ? this.results.filter((_, i) => i % 2 === this.side) : this.results;
    const shots = duel ? undefined : this.mode.shots;
    const count = results.length;
    const first = shots ? 0 : Math.max(0, count - RECENT + 1);
    const dots = Array.from({ length: shots ?? RECENT }, (_, i) => {
      const dot = document.createElement('i');
      const shot = first + i;
      dot.className = shot < count ? (results[shot] ? 'made' : 'missed') : shot === count ? 'current' : '';
      return dot;
    });
    byId('dots').replaceChildren(...dots);
    byId('score').textContent = duel ? duelScore(this.results).join(':') : String(this.made);
    this.renderShot();
    this.updateBoard();
  }

  private renderShot(): void {
    const count = this.results.length;
    const { shots, lives, seconds, duel } = this.mode;
    if (duel) {
      // právě vyhodnocený hod už je mezi výsledky, ale na řadě je pořád stejný hráč
      const own = this.results.filter((_, i) => i % 2 === this.side).length;
      const turn = count % 2 === this.side ? own + 1 : own;
      byId('shot').textContent = `${SIDES[this.side]} · ${turn > shots! / 2 ? 'rozstřel' : `hod ${turn} z ${shots! / 2}`}`;
      return;
    }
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
    const [home, away] = this.mode.duel ? duelScore(this.results) : [made, this.results.length - made];
    const state: BoardState = {
      home,
      away,
      time: `${big}:${String(small).padStart(2, '0')}`,
    };
    // tabule se překresluje jen při změně, na telefonu stojí výkon
    const key = JSON.stringify(state);
    if (key !== this.shown) this.onBoard(state);
    this.shown = key;
  }

  /** Oznámí nové medaile; ty z jednoho hodu společně a jen názvem, aby nezakryly hru. */
  private celebrate(medals: Award[]): void {
    if (!medals.length) return;
    this.renderMedals();
    this.toasts.push(...medals);
    if (this.toasting) return;
    this.toasting = true;
    // za jeden hod jich může přijít víc, každá odjinud
    queueMicrotask(() => this.showToast());
  }

  private showToast(): void {
    const medals = this.toasts.splice(0, TOASTS);
    const toast = byId('toast');
    this.toasting = medals.length > 0;
    if (!this.toasting) return;
    toast.replaceChildren(...medals.map((medal) => {
      const row = document.createElement('div');
      row.append(medalIcon(medal, true), Object.assign(document.createElement('div'), { innerHTML: '<small></small><b></b><span></span>' }));
      const level = DIFFICULTIES[medal.level].label.toLowerCase();
      row.querySelector('small')!.textContent = `${medal.upgrade ? 'Vylepšená' : 'Nová'} medaile${medal.anyLevel ? '' : ` · obtížnost ${level}`}`;
      row.querySelector('b')!.textContent = medal.name;
      row.querySelector('span')!.textContent = medal.text;
      return row;
    }));
    const many = medals.length > 1;
    if (many) toast.prepend(Object.assign(document.createElement('small'), { textContent: 'Získané medaile' }));
    toast.classList.toggle('many', many);
    toast.classList.add('show');
    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => this.showToast(), 300);
    }, 2200 + 400 * medals.length);
  }

  private renderMedals(): void {
    const { earned, total, threes } = this.medals;
    byId('medals-open').textContent = `Medaile ${earned.size}/${MEDALS.length}`;
    byId('medals-total').textContent = `Celkem proměněných košů: ${total}${threes ? `, z toho trojek: ${threes}` : ''}. Štítek ukazuje nejvyšší obtížnost, na které medaili máš.`;
    const render = (m: Medal) => {
      const item = document.createElement('li');
      item.className = earned.has(m.id) ? '' : 'locked';
      const text = document.createElement('div');
      text.append(Object.assign(document.createElement('b'), { textContent: m.name }), Object.assign(document.createElement('span'), { textContent: m.text }));
      const level = earned.get(m.id);
      if (level && !m.anyLevel) text.append(Object.assign(document.createElement('em'), { className: level, textContent: DIFFICULTIES[level].label }));
      item.append(medalIcon(m, earned.has(m.id)), text);
      return item;
    };
    byId('medal-list').replaceChildren(...MEDAL_GROUPS.flatMap(({ name, medals }) => {
      const got = medals.filter((m) => earned.has(m.id)).length;
      return [Object.assign(document.createElement('li'), { className: 'group', textContent: `${name} ${got}/${medals.length}` }), ...medals.map(render)];
    }));
  }
}

/** Označení verze v menu a změny v posledních třech vydáních; starší jsou jen v CHANGELOG.md. */
function renderNews(): void {
  byId('news-open').textContent = `${__RELEASED__ ? 'Verze' : 'Náhled po'} ${RELEASES[0].date} · Novinky a autor`;
  byId('news-list').replaceChildren(...RELEASES.slice(0, 3).flatMap(({ date, changes }) => {
    const list = document.createElement('ul');
    list.append(...changes.map((text) => Object.assign(document.createElement('li'), { textContent: text })));
    return [Object.assign(document.createElement('h2'), { textContent: date }), list];
  }));
}

function medalIcon(medal: Medal, earned: boolean): HTMLElement {
  return Object.assign(document.createElement('i'), { className: `medal ${earned ? medal.tier : 'none'}`, innerHTML: medal.mark });
}

/** Zaškrtávací volba v menu. */
function renderSwitch(id: string, key: string, on: boolean, onChange: (on: boolean) => void): void {
  const input = byId(id).querySelector('input')!;
  input.checked = on;
  input.addEventListener('change', () => {
    save(key, input.checked ? 'on' : 'off');
    onChange(input.checked);
  });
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

/** O kolik hod z výskoku minul správnou chvíli, jako odchylka síly: kladné moc brzy, záporné v pádu, 0 v zeleném úseku. */
export function rushOf({ timing }: Pick<JumpShot, 'timing'>, d: Difficulty, spot: Spot): number {
  const [low, high] = beatZone(d, spot);
  return (Math.max(0, timing - high) + Math.min(0, timing - low)) * d.jumpGain;
}
/** Fáze výskoku pro medaile; `good` je hod v zeleném úseku ukazatele. */
export function phaseOf(timing: number, good: boolean): NonNullable<ShotResult['three']> {
  if (Math.abs(timing) < PEAK) return 'peak';
  if (good) return 'apex';
  return timing > RISING ? 'rise' : timing < FADING ? 'fade' : 'other';
}

const EARLY: [string, string] = ['Moc brzy', 'Drž déle, hoď až nahoře'];
const LATE: [string, string] = ['Moc pozdě', 'Hoď dřív, na vrcholu výskoku'];

/** Zóna, ke které měl tah blíž: přímý koš, nebo o desku. */
function nearestZone(aim: Launch, spot: Spot): { power: number; bank: boolean; low: number; high: number } {
  const power = aim.speed / spot.nominal - 1;
  const bank = power > (spot.power[1] + spot.bank[0]) / 2;
  const [low, high] = bank ? spot.bank : spot.power;
  return { power, bank, low, high };
}

/** Byl hod na svou zónu krátký, nebo je na minutém hodu nejhorší, že byl dlouhý? */
export function reach(sim: Simulation, aim: Launch, spot = SPOTS.free): Reach {
  const { power, low } = nearestZone(aim, spot);
  return power < low ? 'short' : describe(sim, aim, false, spot)[0] === LONG ? 'long' : null;
}
const LONG = 'Dlouhé';

/**
 * Hláška a rada po hodu. Rada vychází z tahu `aim`, ne z odrazů míče, takže souhlasí se stopou na ukazateli:
 * porovnává ho se zónou, ke které měl tah blíž. U trojky k tomu patří načasování výskoku `rush`.
 */
export function describe(sim: Simulation, aim: Launch, tooSlow = false, spot = SPOTS.free, rush = 0): [message: string, advice: string] {
  if (sim.scored && spot.jump) return [sim.touchedBoard ? 'Trojka o desku!' : sim.clean ? 'Čistá trojka!' : 'Trojka!', ''];
  if (sim.scored) return [sim.touchedBoard ? 'Koš o desku!' : sim.clean ? 'Čistý koš!' : 'Koš!', ''];
  const { power, bank, low, high } = nearestZone(aim, spot);
  const short = power < low;
  // tah, který uťal dopad, nebyl pomalý, jen začal pozdě
  if (tooSlow && short) return rush < 0 ? LATE : ['Moc pomalu', 'Táhni rychleji'];
  // o kolik hod mine zónu na délku a do strany, zhruba v metrech u koše
  const depth = Math.max(low - power, power - high, 0) * 2 * spot.release.z;
  const side = Math.max(Math.abs(aim.azimuth) - spot.aim, 0) * spot.release.z;
  const tips: [miss: number, message: string, advice: string][] = [
    [depth, short ? (bank ? 'Krátké na desku' : 'Krátké') : LONG, short ? 'Prodluž tah' : 'Zkrať tah'],
    [Math.abs(rush) * 2 * spot.release.z, ...(rush > 0 ? EARLY : LATE)],
    [side, aim.azimuth < 0 ? 'Vlevo' : 'Vpravo', aim.azimuth < 0 ? 'Miř víc doprava' : 'Miř víc doleva'],
  ];
  const wrong = tips.filter(([miss]) => miss > 0).sort((a, b) => b[0] - a[0]);
  if (!wrong.length) return ['Těsně vedle', ''];
  return [wrong[0][1], wrong.slice(0, 2).map(([, , advice], i) => (i ? advice.toLowerCase() : advice)).join(' a ')];
}
