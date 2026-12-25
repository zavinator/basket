import { Vector3 } from 'three';
import './style.css';
import { loadDetail, wantsDetail } from './detail';
import { Clip } from './clip';
import { Game } from './game';
import { Guide } from './guide';
import { vibrateBasket, vibrateImpact } from './haptics';
import { CORKBOARD, JERSEY } from './hall';
import { chargePower, KICK_FROM, kickLaunch, MIN_HOLD } from './kick';
import { listenForSwipes, RELEASE, type Sample } from './input';
import { BALL, DT, TRIBUNE } from './physics/constants';
import { bend, Simulation, type Launch } from './physics/simulation';
import { keepOffline } from './offline';
import { fail, step } from './progress';
import { Replay } from './replay';
import { CAMERA_VIEWS, CameraRig, createRenderer, createScene, View, type CameraName } from './scene';
import { BALL_IDLE, Shooter } from './shooter';
import { loadTakes, Sound } from './sound';
import { load, save } from './storage';

const SHOT_LIMIT = 7;
/** Nakopnutý míč se vrátí po třetím dopadu, nebo když zapadne na tribunu, po této době [s]. */
const KICK_LIMIT = 6;
/** Jak dlouho po ráně zůstane kamera u hráče, než se pustí za míčem [s]. */
const KICK_WATCH = 0.18;
/** Jak dlouho po posledním hodu kola se ukáže výsledek a kdy se vrátí míč, který se nikde neodráží [s]. */
const RESULT_DELAY = 1.6;
const PASS_LIMIT = 3.5;
/** Kdy po proměnění hodu začne případný zpomalený záběr [s]. */
const REPLAY_DELAY = 0.8;
/** Za jak dlouho kamera dojede k nástěnce [s] a co se na ní přehraje: video a jeho úsek [s]. */
const ZOOM_TIME = 1.5;
const CLIP = ['Vrp-eLFmErI', 14, 25] as const;
const KICK_LABEL = 'Nakopnout balon';
/** O kolik se smí prst na tlačítku posunout nahoru [px]. */
const SLIP = 30;
const CAMERA_KEY = 'basket.camera';
const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;

async function start(): Promise<void> {
  const renderer = createRenderer(canvas);
  const shooter = new Shooter();
  // bez zvuku se dá hrát dál
  const takesOrSilence = () => loadTakes().catch((error) => void console.warn(error));
  const [world, , takes] = await Promise.all([createScene(renderer), shooter.load(), takesOrSilence()]);
  const { scene, ball, rim, net, floor, scoreboard } = world;
  scene.add(shooter.root);
  const rig = new CameraRig();
  await step('Rozsvěcím', 0.8);
  await world.prepare(rig.camera);
  const view = new View(renderer, world, rig.camera);
  const sim = new Simulation();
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
  let tooSlow = false;
  /** Síla kopu 0–1, pokud se míč nakopává místo hodu. */
  let kick: number | null = null;
  /** Jak dlouho se drží tlačítko nakopnutí [s]; null, když se nedrží. */
  let charge: number | null = null;
  let flying = false;
  let accumulator = 0;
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
    rig.replay(replay);
  };

  /** Připraví další hod; chycený míč si nechá natočení. */
  const prepare = (caught = false) => {
    view.catchUp();
    launch = null;
    kick = charge = null;
    rig.film = null;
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
    guide.ready(game.difficulty);
  };
  /** Odskákaný míč se vrátí střelci; zpoza zad oklikou kolem něj, aby neproletěl tělem. */
  const passBack = () => {
    const { pos } = sim.ball;
    const side = pos.x < BALL_IDLE.x ? -1 : 1;
    route = pos.z > 3.4 ? [new Vector3(side * 1.4, BALL.radius, 2.7), BALL_IDLE] : [BALL_IDLE];
    rig.film = null;
    sim.pass(route[0]);
    shooter.prepareCatch();
  };
  const game = new Game(() => {
    // prohlížeč povolí zvuk až po kliknutí
    if (takes) sound ??= new Sound(new AudioContext(), takes);
    world.updateSky();
    prepare();
    rig.reset();
  }, () => {
    cancelSwipe();
    endCharge(true);
    endClip();
  }, () => {
    prepare();
    guide.hide();
  }, (state) => scoreboard.show(state));
  const guide = new Guide(document.querySelector<HTMLCanvasElement>('#guide')!, kickButton, game.difficulty);

  /** Čas od klepnutí na nástěnku [s]; null, když se na ni kamera nedívá. */
  let zoomed: number | null = null;
  let clip: Clip | null = null;
  const closeUp = (on: boolean) => {
    zoomed = on ? 0 : null;
    rig.closeUp(on ? CORKBOARD : null);
    document.body.classList.toggle('closeup', on);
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
      clip ??= new Clip(...CLIP, () => {
        clip = null;
        closeUp(false);
      });
    }
    const rect = rig.rect(CORKBOARD);
    if (rect) clip?.place(rect);
  };
  const busy = () => shooter.saluting || shooter.kicking || zoomed !== null;
  let pressed: Sample[] = [];
  const shoot = (l: Launch, timedOut = false) => {
    if (!game.playing || launch || busy()) return;
    aim = l;
    launch = bend(RELEASE, l);
    tooSlow = timedOut;
    shooter.shoot(launch);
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
      rig.film = null;
      guide.ready(game.difficulty);
      return;
    }
    kick = chargePower(held);
    launch = kickLaunch(kick, Math.random() - Math.random());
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
  const cancelSwipe = listenForSwipes(canvas, () => game.difficulty, {
    onPress: (samples) => {
      // stisk, který jen zavře ukázku nebo přijde za letu, se nesmí vyhodnotit jako předchozí klepnutí
      pressed = [];
      if (replay.playing) endReplay();
      if (zoomed !== null) return endClip();
      if (!game.active || launch || busy()) return;
      pressed = samples;
      // na dres a nástěnku se klepe; hráč se tam začne chystat až ve chvíli, kdy je jasné, že jde o tah
      if (game.hurry || !(rig.hits(JERSEY, samples[0]) || rig.hits(CORKBOARD, samples[0]))) shooter.press();
      guide.track(samples, null);
    },
    onMove: (samples, l) => {
      if (!game.active || launch || busy()) return;
      if (l) shooter.press();
      guide.track(samples, l);
    },
    onCancel: () => {
      if (!game.playing || launch || busy()) return;
      shooter.cancel();
      guide.ready(game.difficulty);
      // klepnutí na dres legendy: hráč mu zasalutuje, na čas na to není čas
      const [from, to] = [pressed[0], pressed[pressed.length - 1]];
      if (game.hurry || !from || Math.hypot(to.x - from.x, to.y - from.y) > 12) return;
      if (rig.hits(JERSEY, from)) shooter.startSalute(new Vector3(JERSEY.x, JERSEY.y, JERSEY.z));
      // nástěnka s plakátem kapely: kamera k ní najede a na jejím místě se přehraje ukázka
      if (rig.hits(CORKBOARD, from)) closeUp(true);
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
    if (replay.playing) return updateReplay(dt);
    if (charge !== null) {
      charge += dt;
      kickButton.style.setProperty('--power', `${chargePower(charge) * 100}%`);
      if (charge > MIN_HOLD) {
        rig.film = 'kick';
        guide.hide();
      }
    }
    shooter.watched = flying ? sim.ball.pos : null;
    const sinceRelease = shooter.update(dt);
    if (sinceRelease !== null && launch) {
      sim.launch(kick === null ? RELEASE : KICK_FROM, launch);
      if (kick !== null) sound?.kick(kick);
      sim.ball.quat.copy(shooter.ballQuat);
      previous.copy(sim.ball.pos);
      flying = true;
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
        const bounced = sim.floorHits > hits && sim.floorHits >= (game.hurry ? 1 : 2) && sim.ball.pos.x < TRIBUNE.x;
        if (bounced || judged > PASS_LIMIT) passBack();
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
    floor.blockers[0].copy(ball.position);
    shooter.feet(floor.blockers[1], floor.blockers[2]);
    guide.draw();

    if (kick !== null && flying && !route) {
      if (sim.time > KICK_WATCH) rig.film = 'flight';
      if (sim.scored) game.praiseKick();
    }
    if (kick === null && flying && judged === null && (sim.scored || sim.floorHits > 0 || sim.time > SHOT_LIMIT)) {
      game.record(sim, aim!, tooSlow);
      judged = 0;
    }
    if (judged !== null) judged += dt;
    if (judged !== null && judged > REPLAY_DELAY && !route && !replayOffered) {
      replayOffered = true;
      if (game.playing && replay.start(sim, !!launch?.sidespin)) return showReplay(true);
    }
    // výsledek kola se ukáže, míč zatím doskáče; kolo na čas může skončit i s míčem v ruce
    if (game.playing && game.over && (judged === null ? !launch : judged > RESULT_DELAY && !route)) {
      game.next();
      guide.hide();
    }
    // čas a tabule stojí, dokud míč letí
    if (!flying || game.hurry) game.tick(dt);
    rig.update(dt, flying && !route && game.playing ? ball.position : null);
    updateClip(dt);
  };

  if (wantsDetail) {
    view.onSmooth = () => {
      // bez jemnějších textur se dá hrát dál
      view.postpone(() => loadDetail(renderer, new Map([...world.textures, ...shooter.textures]), (task) => view.postpone(task)).catch(console.warn));
    };
  }

  await step('Připravuji hřiště', 0.95);
  view.render(0);

  let last = performance.now();
  let paused = false;
  renderer.setAnimationLoop((now) => {
    // slabšímu telefonu se 120Hz displejem stačí každý druhý snímek
    if (view.thrifty && now - last < 10) return;
    const passed = Math.max(0, (now - last) / 1000);
    const dt = Math.min(0.05, passed);
    last = now;
    if (!game.playing) view.catchUp();
    if (!paused && !game.paused) update(dt);
    view.render(passed);
  });
  game.ready();
  // bez uložení se dá hrát dál, jen ne offline
  keepOffline().catch(console.warn);

  // ruční krokování pro kontrolu animace (jen při vývoji)
  if (import.meta.env.DEV) {
    Object.assign(window, {
      basket: { sim, game, replay, shooter, shoot, rig, renderer, view, world, ball, pause: (p: boolean) => (paused = p), step: update },
    });
  }
}

start().catch((error) => {
  console.error(error);
  // nestažená textura ohlásí událost s obrázkem místo chyby
  const reason = error instanceof Error ? error.message : (error?.target?.src ?? String(error)).split('/').pop().split('?')[0];
  fail(`Hru se nepodařilo načíst (${reason}). Zkus obnovit stránku.`);
});
