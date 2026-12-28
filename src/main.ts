import { Vector3, type Object3D } from 'three';
import './style.css';
import { loadDetail, wantsDetail } from './detail';
import { RELEASES } from './changelog';
import { Clip } from './clip';
import { Game, reach, savedLook } from './game';
import { Guide } from './guide';
import { vibrateBasket, vibrateImpact } from './haptics';
import { BEER, CORKBOARD, JERSEY, SCOREBOARDS } from './hall';
import { aimKick, chargePower, MIN_HOLD } from './kick';
import { isSpun, listenForSwipes, RELEASE, type Sample } from './input';
import { jumpShot, LAST_HOLD, type JumpShot } from './jump';
import { AFTER_DUEL, BANK, BEER_TALK, BEFORE_DUEL, CALLS, GREETINGS, KICKED_IN, MESSY, inTurn, offRim, reaction, remark, SLAVA, type Line } from './lines';
import { BALL, BOXES, DT, SCOREBOARD, TRIBUNE } from './physics/constants';
import { bend, Simulation, type Launch } from './physics/simulation';
import { LOOKS } from './looks';
import type { Move } from './moves';
import { Music } from './music';
import { keepOffline } from './offline';
import { Parrot, REPLIES, type Saying } from './parrot';
import { fail, step } from './progress';
import { Replay, SPEED as SLOW } from './replay';
import { ago, CAMERA_VIEWS, CameraRig, createRenderer, createScene, isPhone, View, type CameraName } from './scene';
import { ShotClock } from './shotclock';
import { Shooter } from './shooter';
import { loadTakes, Sound } from './sound';
import { load, save } from './storage';
import { featherVane, redrawTextures, vest } from './textures';
import { evenly, pick, use } from './variety';

const SHOT_LIMIT = 7;
/** Nakopnutý míč se vrátí po třetím dopadu, nebo když zapadne na tribunu, po této době [s]. */
const KICK_LIMIT = 6;
/** Jak dlouho po posledním hodu kola se ukáže výsledek a kdy se vrátí míč, který se nikde neodráží [s]. */
const RESULT_DELAY = 1.6;
/** Za jak dlouho od začátku souboje hráč něco prohodí [s]. */
const OPENING = 0.7;
/** Za jak dlouho po souboji něco prohodí, aby dozněl klakson [s]. */
const CLOSING = 1.8;
/** Tabule a měřič 24 vteřin, na které se dá klepnout. */
const BOARDS = SCOREBOARDS.map((board) => ({ ...board, width: SCOREBOARD.width, height: SCOREBOARD.height }));
const CLOCK = BOXES.filter(({ name }) => name === 'clock').map(({ min, max }) => ({ x: (min[0] + max[0]) / 2, y: (min[1] + max[1]) / 2, z: max[2], width: max[0] - min[0], height: max[1] - min[1], facing: '+z' }))[0];
const PASS_LIMIT = 3.5;
/** Kdy po proměnění hodu začne případný zpomalený záběr [s]. */
const REPLAY_DELAY = 0.8;
/** Za jak dlouho kamera dojede k nástěnce [s] a co se na ní přehraje: video a jeho úsek [s]. */
const ZOOM_TIME = 1.5;
const CLIP = ['Vrp-eLFmErI', 14, 25] as const;
const KICK_LABEL = 'Nakopnout balon';
/** Za jak dlouho po zavolání se rozsvítí [s]. */
const REACTION = 0.7;
/** Za jak dlouho po odletu Papoušek zhasne, nejméně a nejvýš [s]. */
const SWITCH_OFF = [2, 3.5];
/** O kolik se smí prst na tlačítku posunout nahoru [px]. */
const SLIP = 30;
/** O kolik smí tah začít vedle panelu ukazatele [px]; na širokém displeji víc. */
const nearby = () => Math.max(60, innerWidth * 0.1);
/** Déle ležící prst už není klepnutí [s]. */
const TAP = 0.25;
const CAMERA_KEY = 'basket.camera';
const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;

async function start(): Promise<void> {
  const renderer = createRenderer(canvas);
  const shooter = new Shooter();
  // bez zvuku se dá hrát dál
  const takesOrSilence = () => loadTakes().catch((error) => void console.warn(error));
  const [world, , takes] = await Promise.all([createScene(renderer), shooter.load(), takesOrSilence()]);
  const { scene, ball, rim, net, floor, scoreboard, lamps } = world;
  const shotClock = new ShotClock(world.shotClock);
  const parrot = new Parrot(featherVane(), vest());
  scene.add(shooter.root, parrot.root);
  const rig = new CameraRig();
  rig.player = shooter;
  await shooter.wear(savedLook());
  await step('Rozsvěcím', 0.8);
  await world.prepare(rig.camera);
  const view = new View(renderer, world, rig.camera);
  const sim = new Simulation();
  let audio: AudioContext | null = null;
  let music: Music | null = null;
  let player: Sound | null = null;
  /** null, dokud se nehraje nebo když jsou zvuky vypnuté. */
  let sound: Sound | null = null;
  const replay = new Replay();
  sim.onImpact = (kind, speed) => {
    sound?.impact(kind, speed);
    if (!flying || route) return;
    replay.impact(kind, sim.time);
    if (game.vibrations) vibrateImpact(kind, speed);
  };
  sim.onNet = (speed) => {
    sound?.net(speed);
    if (game.vibrations) vibrateBasket();
  };
  const previous = new Vector3();
  let launch: Launch | null = null;
  /** Hod přesně podle tahu; `launch` je u falše natočený tak, aby dopadl na stejné místo. */
  let aim: Launch | null = null;
  /** Odkud a jak hod z výskoku odešel; null u hodu ze země. */
  let jumped: JumpShot | null = null;
  let tooSlow = false;
  /** Hod odešel potmě; za letu se už může rozsvítit. */
  let dark = false;
  /** Síla kopu 0–1, pokud se míč nakopává místo hodu. */
  let kick: number | null = null;
  /** Jak dlouho se drží tlačítko nakopnutí [s]; null, když se nedrží. */
  let charge: number | null = null;
  let flying = false;
  /** Kolik hodů a kopů už od načtení odletělo a kdy ten poslední [ms]. */
  let released = 0;
  let releasedAt = 0;
  let accumulator = 0;
  /** Čas posledního snímku [ms]. */
  let last = 0;
  let paused = false;
  /** Stisk i konec tahu přijdou mezi snímky; při výskoku na těch pár milisekundách záleží [s]. */
  const sinceFrame = () => (paused ? 0 : Math.min(0.05, Math.max(0, (performance.now() - last) / 1000)));
  /** Čas od vyhodnocení hodu; null, dokud není vyhodnocen. */
  let judged: number | null = null;
  let replayOffered = false;
  /** Body, přes které se míč vrací do rukou střelce; null, dokud se nevrací. */
  let route: Vector3[] | null = null;

  const kickButton = document.getElementById('kick')!;
  kickButton.textContent = KICK_LABEL;
  const slow = document.getElementById('slow')!;
  const showReplay = (on: boolean) => {
    slow.hidden = !on;
    document.getElementById('hud')!.classList.toggle('replay', on);
  };
  const endReplay = () => {
    if (!replay.playing && slow.hidden) return;
    replay.playing = null;
    if (replay.kick) shooter.showKick(null);
    showReplay(false);
    rig.reset();
  };
  /** Zpomalený záběr: hra stojí, míč, obruč a síťka se berou ze záznamu. */
  const updateReplay = (dt: number) => {
    replay.advance(dt);
    const frame = replay.playing;
    if (!frame) return endReplay();
    ball.position.copy(frame.pos);
    ball.quaternion.copy(frame.quat);
    rim.rotation.x = frame.rim;
    net.update({ pos: frame.net, links: sim.net.links });
    floor.blockers[0].copy(frame.pos);
    if (replay.kick) {
      shooter.showKick(frame.time);
      shooter.feet(floor.blockers[1], floor.blockers[2]);
    }
    rig.replay(replay);
  };

  /** Připraví další hod; chycený míč si nechá natočení. */
  const prepare = (caught = false) => {
    view.catchUp();
    launch = null;
    kick = charge = null;
    rig.kicking = false;
    flying = false;
    judged = null;
    route = null;
    replayOffered = false;
    endReplay();
    replay.reset();
    replay.enabled = game.replays && !game.hurry;
    accumulator = 0;
    sim.resetShot();
    shooter.reset(caught ? sim.ball.quat : undefined);
    guide.ready(game.difficulty, game.spot);
  };
  /** Odskákaný míč se vrátí střelci; zpoza zad oklikou kolem něj, aby neproletěl tělem. */
  const passBack = () => {
    const { pos } = sim.ball;
    const { hands } = shooter;
    const side = pos.x < hands.x ? -1 : 1;
    route = pos.z > hands.z - 0.73 ? [new Vector3(side * 1.4, BALL.radius, hands.z - 1.43), hands] : [hands];
    rig.kicking = false;
    sim.pass(route[0]);
    shooter.prepareCatch();
  };
  /** Od klepnutí na nástěnku do konce ukázky mlčí. */
  const playMusic = () => {
    if (game.music) music ??= new Music((audio ??= new AudioContext()));
    if (!music) return;
    music.volume = game.volume;
    music.play(game.music && zoomed === null);
  };
  const compile = (object: Object3D) => world.compile(object, rig.camera);
  /** Oblékne hráče, který je na řadě. */
  const dress = () => {
    shooter.dress(game.away);
    void shooter.wear(game.look, compile);
  };
  /** V souboji jde po hodu na řadu druhý hráč; vymění se střihem. */
  const changePlayer = () => {
    game.next();
    dress();
    prepare();
    rig.reset();
  };
  const game = new Game(() => {
    // prohlížeč povolí zvuk až po kliknutí
    if (takes && game.sounds) player ??= new Sound((audio ??= new AudioContext()), takes);
    sound = game.sounds ? player : null;
    playMusic();
    world.updateSky();
    rig.lefty = guide.lefty = game.lefty;
    document.body.classList.toggle('lefty', game.lefty);
    if (!game.parrot) banish();
    greeted = darkened = false;
    openIn = game.duel && sometimes() ? OPENING : null;
    closeIn = null;
    shooter.hurry = game.hurry;
    dress();
    if (game.guest) void shooter.expect(game.guest, compile);
    shooter.place(game.spot.depth);
    world.aimLights(game.spot.depth);
    rig.three = game.spot.jump;
    replay.depth = game.spot.depth;
    prepare();
    rig.reset();
  }, () => {
    swipes.cancel();
    endCharge(true);
    endClip();
  }, () => {
    dress();
    prepare();
    guide.hide();
  }, (state) => scoreboard.show(state), () => playMusic(), (look, away) => {
    shooter.dress(away);
    void shooter.wear(look, compile);
  });
  const guide = new Guide(document.querySelector<HTMLCanvasElement>('#guide')!, kickButton, game.difficulty);

  /** Čas od klepnutí na nástěnku [s]; null, když se na ni kamera nedívá. */
  let zoomed: number | null = null;
  let clip: Clip | null = null;
  const closeUp = (on: boolean) => {
    zoomed = on ? 0 : null;
    rig.closeUp(on ? CORKBOARD : null);
    document.body.classList.toggle('closeup', on);
    playMusic();
  };
  /** Ukončí ukázku na nástěnce; kamera se vrátí ke hře. */
  const endClip = () => {
    clip?.close();
    if (zoomed !== null) closeUp(false);
  };
  const updateClip = (dt: number) => {
    if (zoomed === null) return;
    zoomed += dt;
    if (zoomed > ZOOM_TIME) {
      clip ??= new Clip(...CLIP, !game.sounds, () => {
        clip = null;
        closeUp(false);
      });
    }
    const rect = rig.rect(CORKBOARD);
    if (rect) clip?.place(rect);
  };
  parrot.onTalk = (take, medal) => {
    sound?.parrot(take);
    if (medal) game.found(medal);
  };
  parrot.inView = (place) => {
    const at = rig.screen(place);
    return !!at && at.x > 24 && at.x < innerWidth - 24 && at.y > 60 && at.y < innerHeight && !guide.covers(at, 16);
  };
  /** Právě vykřikovaná hláška a čas od jejího začátku [s]; volá-li hráč na správce, světlo se po ní rozsvítí. */
  let call: { line: Line; time: number; light: boolean } | null = null;
  const say = (line: Line, light: boolean) => {
    call = { line, time: 0, light };
    use(line);
    sound?.shout(line);
    if (line.medal) game.found(line.medal);
  };
  /** Stejné gesto dvakrát po sobě jen tehdy, když ho hráč doprovodí hláškou, která jiné nemá. */
  let gestured: Move | null = null;
  const gesticulate = (moves?: Move[], silent = false) => {
    if (!moves) return;
    const move = pick(moves);
    if (silent && move === gestured) return;
    shooter.react((gestured = use(move)));
  };
  const nextGreeting = inTurn(GREETINGS, 0);
  /** Poprvé ve hře hráč správce pozdraví vždy, pak jen někdy, a to až má klid; na čas není čas. */
  let greeted = false;
  let greet = false;
  /** Pozdrav, na který správce ještě neodpověděl, a co na něj řekne. */
  let reply: { to: Line; saying: Saying } | null = null;
  const greetRoll = evenly();
  parrot.onSeated = () => (greet = !greeted || greetRoll() < 0.5);
  /** Kolem souboje a po koši nohou hráč promluví jen někdy. */
  const occasionRoll = evenly();
  const sometimes = () => occasionRoll() < 0.5;
  /** Kolik zbývá do hlášky před soubojem [s]; null, když žádná nebude. */
  let openIn: number | null = null;
  /** Totéž po souboji. */
  let closeIn: number | null = null;
  /** Poprvé ve hře správce při odchodu zhasne vždy, pak jednou za tři odchody. */
  let darkened = false;
  const darkRoll = evenly();
  /** Kolik zbývá do zhasnutí [s]; null, když se zhasínat nemá. */
  let darkIn: number | null = null;
  const lightButton = document.getElementById('light')!;
  const setLight = (on: boolean) => {
    lamps.switch(on);
    sound?.relay(on);
    sound?.laugh();
    lightButton.hidden = on;
    game.lights(on);
  };
  parrot.onLeft = () => {
    if (!game.parrot || !lamps.on || (darkened && darkRoll() > 1 / 3)) return;
    darkened = true;
    darkIn = SWITCH_OFF[0] + Math.random() * (SWITCH_OFF[1] - SWITCH_OFF[0]);
  };
  lightButton.addEventListener('click', () => {
    if (!game.active) return;
    say(pick(CALLS), true);
    lightButton.hidden = true;
  });
  /** Bez Papouška není kdo by zhasínal, a kdyby už bylo zhasnuto, ani kdo by rozsvítil. */
  const banish = () => {
    parrot.dismiss();
    if (call?.light) {
      call = null;
      shooter.mouth = 0;
    }
    darkIn = null;
    lamps.switch(true);
    lightButton.hidden = true;
  };
  const speaking = () => !!call && call.time < call.line.take[1] + 0.3;
  const updateCall = (dt: number) => {
    if (!call) return;
    call.time += dt;
    const left = call.line.take[1] - call.time;
    shooter.mouth = left > 0 ? 0.35 + 0.65 * Math.abs(Math.sin(call.time * 11)) : 0;
    // hod i jeho záznam mají být celé ve stejném světle: rozsvítí se, až když už záběr nepřijde nebo skončil
    const filmed = replay.playing || (replay.enabled && launch && !route && !replayOffered);
    if (left > -REACTION || (call.light && filmed)) return;
    if (call.light) setLight(true);
    call = null;
  };
  const speech = document.getElementById('speech')!;
  /** Bublina drží nad hlavou toho, kdo mluví, a nevyjede z obrazu; hráče je vidět vždy, papouška jen v záběru. */
  const updateSpeech = () => {
    const shout = speaking() ? call!.line.text : null;
    const at = shout ? rig.screen(shooter.crown) : parrot.talking ? rig.screen(parrot.head) : null;
    speech.textContent = shout ?? parrot.text;
    speech.hidden = !at || (!shout && (at.x < 0 || at.x > innerWidth || at.y < 0 || at.y > innerHeight));
    if (!at || speech.hidden) return;
    const half = speech.offsetWidth / 2;
    const x = Math.min(Math.max(at.x, half + 8), innerWidth - half - 8);
    speech.style.translate = `${x}px ${Math.max(at.y, 70)}px`;
    // špička míří na hlavu, i když se bublina zarazila o okraj
    speech.style.setProperty('--tip', `${Math.min(Math.max(at.x - x, 22 - half), half - 22)}px`);
  };
  const onParrot = ({ x, y }: Sample) => {
    const at = parrot.here ? rig.screen(parrot.head) : null;
    return !!at && Math.hypot(x - at.x, y - at.y) < Math.max(32, innerHeight * 0.05);
  };
  /** Číslo na zádech, z boku není vidět; zblízka se trefuje celé, zdálky aspoň místo na prst. */
  const onNumber = ({ x, y }: Sample) => {
    if (!['behind', 'shoulder'].includes(cameras[current])) return false;
    const at = rig.screen(shooter.number);
    const edge = rig.screen(shooter.number.add(new Vector3(0, 0.12, 0)));
    return !!at && !!edge && Math.hypot(x - at.x, y - at.y) < Math.max(24, at.y - edge.y);
  };
  const busy = () => shooter.saluting || shooter.kicking || shooter.landing || zoomed !== null;
  /** Hráč se začne chystat k hodu; trojka se střílí z výskoku. */
  const press = () => (game.spot.jump ? shooter.startJump(sinceFrame()) : shooter.press());
  let pressed: Sample[] = [];
  /** Kdy se prst dotkl displeje [ms]. */
  let touched = 0;
  /** Prst na displeji a jak dlouho už leží, aniž by hráč mohl nebo začal skákat [s]. */
  let finger: Sample[] = [];
  let rested = 0;
  /** O kolik dřív, než se výskok rozběhl, se prst dotkl displeje [s]; kroužek i načasování se řídí prstem. */
  let ahead = 0;
  const shoot = (l: Launch, timedOut = false, late = 0) => {
    if (!game.playing || launch || busy()) return;
    aim = l;
    tooSlow = timedOut;
    dark = !lamps.on;
    if (game.spot.jump) {
      const wait = sinceFrame();
      shooter.startJump(wait);
      const now = (shooter.jumpTime ?? 0) + wait;
      const held = Math.max(0, now + ahead - late);
      jumped = jumpShot(l, held, game.difficulty, game.spot, now);
      launch = bend(jumped.from, jumped.launch);
      shooter.shoot(launch, wait);
      guide.jump(held);
    } else {
      jumped = null;
      launch = bend(RELEASE, l);
      shooter.shoot(launch);
    }
    // na čas se nic neslaví
    shooter.savor = game.mood.proud && !game.hurry;
    // dokud dluží odpověď, nepopichuje
    if (!reply) parrot.tease();
    guide.release();
    game.hideHint();
  };
  let grabbed = 0;
  const startCharge = () => {
    if (!game.active || launch || busy()) return;
    charge = 0;
    kickButton.textContent = KICK_LABEL;
    shooter.startKick();
  };
  /** Pustí tlačítko: čím déle se drželo, tím větší rána. Pouhé klepnutí nekopne, jen poradí. */
  const endCharge = (cancelled = false) => {
    if (charge === null) return;
    const held = charge;
    charge = null;
    kickButton.style.removeProperty('--power');
    if (cancelled || held < MIN_HOLD) {
      if (!cancelled) kickButton.textContent = 'Podrž a pusť';
      shooter.cancelKick();
      rig.kicking = false;
      guide.ready(game.difficulty);
      return;
    }
    kick = chargePower(held);
    launch = shooter.mirrored(aimKick(kick, Math.random() - Math.random(), game.difficulty, game.spot));
    shooter.releaseKick();
    game.kicked();
  };
  kickButton.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    kickButton.setPointerCapture(e.pointerId);
    grabbed = e.clientY;
    startCharge();
  });
  // tah, který omylem začal na tlačítku, není kop
  kickButton.addEventListener('pointermove', (e) => grabbed - e.clientY > SLIP && endCharge(true));
  kickButton.addEventListener('pointerup', () => endCharge());
  kickButton.addEventListener('pointercancel', () => endCharge(true));
  kickButton.addEventListener('blur', () => endCharge(true));
  kickButton.addEventListener('contextmenu', (e) => e.preventDefault());
  for (const [type, act] of [['keydown', startCharge], ['keyup', endCharge]] as const) {
    kickButton.addEventListener(type, (e) => (e.key === ' ' || e.key === 'Enter') && !e.repeat && act());
  }
  /** Klepnutí na měřič 24 vteřin nebo na tabuli; na rozdíl od ostatních funguje i za letu míče a při gestech. */
  const tapClocks = (at: Sample) => {
    if (rig.hits(CLOCK, at)) shotClock.start();
    else if (BOARDS.some((board) => rig.hits(board, at))) {
      sound?.horn();
      game.found('sablik');
    }
  };
  const swipes = listenForSwipes(canvas, () => game.difficulty, () => game.spot, {
    aims: (start) => guide.covers(start, nearby()),
    onPress: (samples, aimed, late) => {
      // stisk, který jen zavře ukázku nebo přijde za letu, se nesmí vyhodnotit jako předchozí klepnutí
      pressed = [];
      finger = samples;
      touched = performance.now();
      rested = ahead = 0;
      if (replay.playing) return endReplay();
      if (zoomed !== null) return endClip();
      if (game.active && onParrot(samples[0])) {
        game.found('parrot');
        return parrot.talk();
      }
      if (!game.active) return;
      if (launch || busy()) {
        // v panelu si hráč za letu chystá prst na další hod
        if (!game.hurry && !aimed) tapClocks(samples[0]);
        return;
      }
      pressed = samples;
      game.clearMessage();
      if (!aimed) return;
      // na dres a nástěnku se klepe; hráč se tam začne chystat až ve chvíli, kdy je jasné, že jde o tah
      if (game.hurry || ![JERSEY, CORKBOARD, BEER, CLOCK, ...BOARDS].some((it) => rig.hits(it, samples[0]))) {
        press();
        ahead = late;
      }
      guide.track(samples, null);
    },
    onMove: (samples, l) => {
      if (!game.active || launch || busy()) return;
      if (l) press();
      guide.track(samples, l);
    },
    onCancel: () => {
      if (!game.playing || launch || busy()) return;
      const held = shooter.jumpTime;
      if (held === null) shooter.cancel();
      else shooter.cancelJump();
      guide.ready(game.difficulty);
      if (held !== null && held > LAST_HOLD) game.landed();
      // z výskoku už se na nic neklepe
      if (held !== null) return;
      // na čas se na nic neklepe
      const [from, to] = [pressed[0], pressed[pressed.length - 1]];
      if (game.hurry || !from || Math.hypot(to.x - from.x, to.y - from.y) > 12) return;
      // kde může začít hod nebo kde se prst jen opírá, tam hráč při střelbě vykřikovat nesmí
      if (onNumber(from) && !guide.covers(from, nearby()) && performance.now() - touched < TAP * 1000) {
        if (!call) say(SLAVA, false);
        game.found('prcinek');
      } else if (rig.hits(JERSEY, from)) {
        // dres legendy: hráč mu zasalutuje
        shooter.startSalute(new Vector3(JERSEY.x, JERSEY.y, JERSEY.z));
        game.found('george');
      } else if (rig.hits(CORKBOARD, from)) {
        // nástěnka s plakátem kapely: kamera k ní najede a na jejím místě se přehraje ukázka
        closeUp(true);
        game.found('board');
      } else if (rig.hits(BEER, from)) {
        if (!call) say(pick(BEER_TALK), false);
        game.found('beer');
      } else tapClocks(from);
    },
    onShoot: shoot,
  });

  const cameras = Object.keys(CAMERA_VIEWS) as CameraName[];
  let current = Math.max(0, cameras.indexOf(load(CAMERA_KEY) as CameraName));
  const showCamera = () => {
    rig.setView(cameras[current]);
    document.getElementById('camera-name')!.textContent = CAMERA_VIEWS[cameras[current]].label;
  };
  const nextCamera = () => {
    current = (current + 1) % cameras.length;
    save(CAMERA_KEY, cameras[current]);
    showCamera();
  };
  document.getElementById('camera')!.addEventListener('click', nextCamera);
  addEventListener('keydown', (e) => e.key.toLowerCase() === 'c' && !e.repeat && game.active && nextCamera());
  showCamera();

  const resize = () => {
    view.resize();
    rig.resize(innerWidth, innerHeight);
    guide.resize(innerWidth, innerHeight);
  };
  addEventListener('resize', resize);
  resize();

  const update = (dt: number) => {
    // volání běží dál i při zpomaleném záběru, Papoušek v něm zpomalí také
    updateCall(dt);
    if (shotClock.update(dt)) game.found('veleba');
    // zhasne se, jen když hráč drží míč a mlčí, aby byl hod i jeho záznam celý ve stejném světle a smích nepřehlušil hlášku
    if (darkIn !== null && game.playing && (darkIn -= dt) < 0 && !launch && charge === null && !call) {
      darkIn = null;
      setLight(false);
    }
    // po posledním snímku záznamu se hned pokračuje hrou, aby na obrazovce nezůstal starý míč a bublina
    if (replay.playing) updateReplay(dt);
    if (replay.playing) return parrot.update(dt * SLOW, ball.position, false, dt);
    lamps.update(dt);
    if (charge !== null) {
      charge += dt;
      kickButton.style.setProperty('--power', `${chargePower(charge) * 100}%`);
      if (charge > MIN_HOLD) {
        rig.kicking = true;
        guide.hide();
      }
    }
    // stisk za letu míče nebo na místě, na které se i klepe: když prst zůstane ležet, hráč vyskočí
    if (game.spot.jump && swipes.down && game.active && !launch && !busy() && shooter.jumpTime === null && (rested += dt) > TAP) {
      game.clearMessage();
      guide.track(finger, null);
      ahead = 0;
      shooter.startJump();
    }
    const held = launch ? null : shooter.jumpTime;
    if (held !== null && !shooter.landing) {
      guide.jump(held + ahead);
      if (held > LAST_HOLD) swipes.finish();
    }
    shooter.watched = flying ? sim.ball.pos : call?.light || shooter.waving ? parrot.whereabouts : null;
    shooter.incoming = route?.length === 1 ? sim.passLeft : null;
    const sinceRelease = shooter.update(dt);
    if (sinceRelease !== null && launch) {
      sim.launch(kick === null ? jumped?.from ?? RELEASE : shooter.kickFrom, launch);
      if (kick !== null) sound?.kick(kick);
      sim.ball.quat.copy(shooter.ballQuat);
      previous.copy(sim.ball.pos);
      flying = true;
      released++;
      releasedAt = performance.now();
      accumulator = sinceRelease;
    } else {
      accumulator += dt;
    }
    if (!flying) {
      // drží-li míč střelec, simulace počítá jen dokmitání koše
      sim.ball.pos.copy(shooter.ballPos);
      sim.ball.vel.set(0, 0, 0);
    }
    while (accumulator >= DT) {
      accumulator -= DT;
      previous.copy(sim.ball.pos);
      if (!flying) {
        sim.settle();
        continue;
      }
      const hits = sim.floorHits;
      sim.step();
      if (route) {
        if (sim.passLeft > 0) continue;
        route.shift();
        if (route.length) {
          sound?.impact('floor', 4);
          sim.pass(route[0]);
        } else {
          sound?.impact('wall', 1.5);
          const kicked = kick !== null;
          prepare(true);
          if (kicked) game.resume();
          else if (!game.next()) guide.hide();
          break;
        }
      } else if (kick !== null) {
        if (sim.time > KICK_LIMIT || (sim.floorHits > hits && sim.floorHits >= 3 && sim.ball.pos.x < TRIBUNE.x)) passBack();
      } else if (judged !== null && game.playing && !game.over) {
        const late = judged > PASS_LIMIT;
        if (game.duel) {
          // střih počká, až hráč domluví a dokončí gesto
          if (!late && (sim.floorHits < 2 || speaking() || shooter.gesturing)) continue;
          changePlayer();
          break;
        }
        const bounced = sim.floorHits > hits && sim.floorHits >= (game.hurry ? 1 : 2) && sim.ball.pos.x < TRIBUNE.x;
        if (bounced || late) passBack();
      }
    }
    if (flying) {
      ball.position.lerpVectors(previous, sim.ball.pos, accumulator / DT);
      ball.quaternion.copy(sim.ball.quat);
    } else {
      ball.position.copy(shooter.ballPos);
      ball.quaternion.copy(shooter.ballQuat);
    }
    rim.rotation.x = sim.rim.angle;
    const nodes = sim.net.pos;
    net.update({ pos: nodes, links: sim.net.links });
    if (flying && !route) replay.record(sim, nodes);
    else if (!flying && kick !== null) {
      sim.ball.quat.copy(shooter.ballQuat);
      replay.record(sim, nodes, shooter.sinceKick);
    }
    floor.blockers[0].copy(ball.position);
    shooter.feet(floor.blockers[1], floor.blockers[2]);
    guide.draw();

    if (sim.touchedClock && flying && !route) {
      sim.touchedClock = false;
      game.found('clock');
    }
    if (kick !== null && flying && !route) {
      if (sim.scored && game.praiseKick() && sometimes() && !speaking() && !parrot.audible) say(pick(KICKED_IN), !!call?.light);
      if (!replayOffered && replay.kickOver(sim.time)) {
        replayOffered = true;
        if (game.playing && replay.startKick()) return showReplay(true);
      }
    }
    if (kick === null && flying && judged === null && (sim.scored || sim.floorHits > 0 || sim.time > SHOT_LIMIT)) {
      game.record(sim, aim!, tooSlow, dark, jumped);
      judged = 0;
      shooter.savor = false;
      const length = reach(sim, jumped ? { ...aim!, speed: game.spot.nominal * (1 + jumped.power) } : aim!, game.spot);
      const quiet = speaking() && !sim.touchedCorner && !game.mood.urgent;
      const special = quiet ? null : remark(sim, length) ?? game.mood.speak() ?? (replay.messy(sim) ? pick(MESSY) : sim.scored && sim.touchedBoard ? pick(BANK) : null);
      const line = special ?? (quiet ? null : offRim(sim, length, replay.spatOut));
      let reacts = line && (game.mood.triumph ? 'aloud' : reaction(line, !special && !replay.spatOut, sim.scored));
      // správci do řeči neskočí, jen zagestikuluje; roh desky je silnější
      if (reacts === 'aloud' && parrot.audible && !sim.touchedCorner) reacts = 'gesture';
      // přeruší-li volání na správce, světlo se rozsvítí po ní
      if (line && reacts === 'aloud') say(line, !!call?.light);
      else if (line && reacts) use(line);
      // na čas není na gesta čas, míč se vrací hned
      if (line && reacts && !game.hurry) {
        gesticulate(reacts === 'aloud' ? line.moves : line.quiet ?? line.moves, reacts === 'gesture');
        if (reacts === 'aloud' && line.acted) game.found(line.acted);
      }
    }
    if (judged !== null) judged += dt;
    if (judged !== null && judged > REPLAY_DELAY && !route && !replayOffered) {
      replayOffered = true;
      if (game.playing && replay.start(sim, !!launch && isSpun(launch))) return showReplay(true);
    }
    // výsledek kola se ukáže, míč zatím doskáče; kolo na čas může skončit i s míčem v ruce
    if (game.playing && game.over && (judged === null ? !launch : judged > RESULT_DELAY && !route)) {
      game.next();
      guide.hide();
      if (game.counted) sound?.horn();
      if (game.duel && sometimes()) closeIn = CLOSING;
    }
    // čas a tabule stojí, dokud míč letí
    const running = game.hurry && !game.over;
    if (!flying || game.hurry) game.tick(dt);
    if (running && game.over) sound?.horn();
    rig.update(dt, flying && !route && game.playing ? ball.position : null);
    updateClip(dt);
    parrot.update(dt, ball.position, game.playing && game.parrot);
    if (openIn !== null && (openIn -= dt) <= 0) {
      openIn = null;
      if (game.playing && shooter.standing && !launch && !call && !parrot.talking) say(pick(BEFORE_DUEL), false);
    }
    if (closeIn !== null && (closeIn -= dt) <= 0) {
      closeIn = null;
      if (!game.playing && !speaking() && !parrot.audible) say(pick(AFTER_DUEL), !!call?.light);
    }
    if (!parrot.seated) greet = false;
    if (greet && game.playing && !game.hurry && shooter.standing && !launch && !busy() && !call && !parrot.talking) {
      greet = false;
      greeted = true;
      const greeting = nextGreeting();
      say(greeting, false);
      gesticulate(greeting.moves);
      reply = { to: greeting, saying: REPLIES[GREETINGS.indexOf(greeting)] };
    }
    // když mezitím odletí nebo hráč zavolá něco jiného, odpověď se vynechá
    if (reply && (!game.playing || !parrot.seated || (call && call.line !== reply.to))) {
      // pozdrav přerušený odchodem do menu v dalším kole zopakuje
      greet = !game.playing;
      reply = null;
    }
    if (reply && !speaking() && !parrot.talking) {
      parrot.talk(reply.saying);
      reply = null;
    }
    updateSpeech();
  };

  if (wantsDetail) {
    view.onSmooth = () => {
      // bez jemnějších textur se dá hrát dál
      view.postpone(() => loadDetail(renderer, new Map([...world.textures, ...shooter.textures]), (task) => view.postpone(task)).catch(console.warn));
    };
  }

  await step('Připravuji hřiště', 0.95);
  view.render(0);

  // Prohlížeč může hře grafiku kdykoli vzít: slabému telefonu dojde paměť, nebo ji uklidí stránce na pozadí.
  const lost = document.getElementById('lost')!;
  const lostText = document.getElementById('lost-text')!;
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const card = info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
  /** Verze systému a prohlížeče a paměť telefonu; umí je říct jen Chrome a prohlížeče z něj odvozené. */
  let system = '';
  const { userAgentData, deviceMemory } = navigator as Navigator & {
    userAgentData?: { getHighEntropyValues(hints: string[]): Promise<{ platform: string; platformVersion: string; fullVersionList: { brand: string; version: string }[] }> };
    deviceMemory?: number;
  };
  userAgentData?.getHighEntropyValues(['platformVersion', 'fullVersionList']).then(({ platform, platformVersion, fullVersionList }) => {
    const browser = fullVersionList.find(({ brand }) => !/Not|Chromium/.test(brand)) ?? fullVersionList[0];
    system = `${platform} ${platformVersion}, ${browser?.brand} ${browser?.version}, paměť ${deviceMemory} GB`;
  }).catch(console.warn);
  /** Co se dělo při pádech grafiky; hráč to může vyfotit z hlášení, nebo později z novinek. Nikam se to neposílá. */
  const crashes: string[] = [];
  /** Snímky za poslední 3 s: kdy začaly a jak dlouho trvaly výpočty hry bez kreslení [ms]. */
  const recent: { at: number; work: number }[] = [];
  const describe = () => {
    const where = !flying ? 'v rukou' : sim.scored ? 'propadl košem' : sim.touchedHoop ? 'narazil do koše' : 've vzduchu';
    crashes.push([
      RELEASES[0].date, system, card, view.status, LOOKS[game.look].label,
      released ? `${released}. hod před ${ago(releasedAt)}, míč ${where}` : 'před prvním hodem',
      // málo snímků s krátkými výpočty znamená, že nestíhala grafika, ne procesor
      recent.length && `snímků za 3 s: ${recent.length}, výpočty nejvýš ${Math.max(...recent.map((f) => f.work)).toFixed(0)} ms, poslední před ${ago(recent.at(-1)!.at)}`,
      document.hidden && 'na pozadí',
    ].filter(Boolean).join(' · '));
    report();
  };
  const report = () => {
    for (const place of document.querySelectorAll('.crashes')) place.textContent = `Výpadek grafiky:\n${crashes.slice(-3).join('\n')}`;
  };
  /** Proč prohlížeč grafiku nevrátil: důvod prozradí, až když se zkusí vytvořit nová. */
  const refusal = (): string => {
    const trial = document.createElement('canvas');
    let reason = '';
    trial.addEventListener('webglcontextcreationerror', (e) => (reason = (e as WebGLContextEvent).statusMessage));
    const fresh = trial.getContext('webgl2');
    fresh?.getExtension('WEBGL_lose_context')?.loseContext();
    return fresh ? 'nová grafika by vytvořit šla' : reason || 'bez udání důvodu';
  };
  /** Kdy se hráč naposledy vrátil z pozadí [ms]. */
  let shown = -Infinity;
  document.addEventListener('visibilitychange', () => (shown = performance.now()));
  let giveUp = 0;
  const giveUpNow = () => {
    lostText.textContent = `Grafika přestala fungovat. ${NO_GRAPHICS}`;
    crashes[crashes.length - 1] += ` · neobnovena: ${refusal()}`;
    report();
  };
  const onLost = () => {
    swipes.cancel();
    endCharge(true);
    describe();
    lostText.textContent = 'Obnovuji grafiku…';
    lost.hidden = false;
    // na pozadí nebo hned po návratu za to hra nemůže a kvalita zůstane
    if (!document.hidden && performance.now() - shown > 2000) view.retreat();
    clearTimeout(giveUp);
    giveUp = window.setTimeout(giveUpNow, 6000);
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', async () => {
    clearTimeout(giveUp);
    try {
      redrawTextures();
      // odlesky okolí byly jen v grafické paměti
      await world.prepare(rig.camera);
      // mezitím mohla spadnout znovu
      if (!renderer.getContext().isContextLost()) lost.hidden = true;
    } catch (error) {
      console.error(error);
      giveUpNow();
    }
  });
  // spadla už při načítání
  if (renderer.getContext().isContextLost()) onLost();

  last = performance.now();
  renderer.setAnimationLoop((now) => {
    if (!lost.hidden) {
      last = now;
      return;
    }
    // telefon se 120Hz displejem by se rychle zahřál a zpomalil, stačí mu každý druhý snímek; na počítači až když nestíhá
    if ((isPhone || view.thrifty) && now - last < 10) return;
    const passed = Math.max(0, (now - last) / 1000);
    const dt = Math.min(0.05, passed);
    const started = performance.now();
    last = now;
    if (!game.playing) view.catchUp();
    if (!paused && !game.paused) update(dt);
    recent.push({ at: now, work: performance.now() - started });
    while (recent[0].at < now - 3000) recent.shift();
    view.render(passed);
  });
  game.ready();
  // hudba hraje už v menu; prohlížeč ji ale většinou pustí až po prvním klepnutí nebo klávese
  playMusic();
  const wake = () => {
    if (audio?.state === 'running') return;
    audio?.resume();
    playMusic();
  };
  for (const event of ['pointerup', 'keydown']) addEventListener(event, wake, true);
  // bez uložení se dá hrát dál, jen ne offline
  keepOffline().catch(console.warn);

  // ruční krokování pro kontrolu animace (jen při vývoji)
  if (import.meta.env.DEV) {
    Object.assign(window, {
      basket: { sim, game, replay, shooter, shoot, rig, renderer, view, world, ball, parrot, pause: (p: boolean) => (paused = p), step: update },
    });
  }
}

const NO_GRAPHICS = 'Zkus obnovit stránku. Když to nepomůže, zavři celý prohlížeč i v seznamu spuštěných aplikací a otevři hru znovu.';

start().catch((error) => {
  console.error(error);
  // nestažená textura ohlásí událost s obrázkem místo chyby
  const reason = error instanceof Error ? error.message : (error?.target?.src ?? String(error)).split('/').pop().split('?')[0];
  fail(/WebGL/.test(reason) ? `Prohlížeč hře nepovolil grafiku. ${NO_GRAPHICS}` : `Hru se nepodařilo načíst (${reason}). Zkus obnovit stránku.`);
});
