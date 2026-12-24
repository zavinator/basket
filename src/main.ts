import { Vector3 } from 'three';
import './style.css';
import { loadDetail, wantsDetail } from './detail';
import { Game } from './game';
import { Guide } from './guide';
import { listenForSwipes, RELEASE } from './input';
import { BALL, DT, TRIBUNE } from './physics/constants';
import { bend, Simulation, type Launch } from './physics/simulation';
import { ASSETS, CAMERA_VIEWS, CameraRig, createRenderer, createScene, View, type CameraName } from './scene';
import { BALL_IDLE, Shooter } from './shooter';
import { loadTakes, Sound } from './sound';
import { load, save } from './storage';

const SHOT_LIMIT = 7;
/** Jak dlouho po posledním hodu kola se ukáže výsledek a kdy se vrátí míč, který se nikde neodráží [s]. */
const RESULT_DELAY = 1.6;
const PASS_LIMIT = 3.5;
const CAMERA_KEY = 'basket.camera';
const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;

async function start(): Promise<void> {
  const renderer = createRenderer(canvas);
  const shooter = new Shooter();
  // bez zvuku se dá hrát dál
  const takesOrSilence = loadTakes(ASSETS).catch((error) => void console.warn(error));
  const [world, takes] = await Promise.all([createScene(renderer), takesOrSilence, shooter.load()]);
  const { scene, ball, rim, net, floor, scoreboard } = world;
  scene.add(shooter.root);
  const rig = new CameraRig();
  const view = new View(renderer, world, rig.camera);
  const sim = new Simulation();
  let sound: Sound | null = null;
  sim.onImpact = (kind, speed) => sound?.impact(kind, speed);
  sim.onNet = (speed) => sound?.net(speed);
  const previous = new Vector3();
  let launch: Launch | null = null;
  let tooSlow = false;
  let flying = false;
  let accumulator = 0;
  /** Čas od vyhodnocení hodu; null, dokud není vyhodnocen. */
  let judged: number | null = null;
  /** Body, přes které se míč vrací do rukou střelce; null, dokud se nevrací. */
  let route: Vector3[] | null = null;

  /** Připraví další hod; chycený míč si nechá natočení. */
  const prepare = (caught = false) => {
    view.catchUp();
    launch = null;
    flying = false;
    judged = null;
    route = null;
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
    sim.pass(route[0]);
    shooter.prepareCatch();
  };
  const game = new Game(() => {
    // prohlížeč povolí zvuk až po kliknutí
    if (takes) sound ??= new Sound(new AudioContext(), takes);
    prepare();
    rig.reset();
  }, () => {
    prepare();
    guide.hide();
  }, (state) => scoreboard.show(state));
  const guide = new Guide(document.querySelector<HTMLCanvasElement>('#guide')!, game.difficulty);

  const shoot = (l: Launch, timedOut = false) => {
    if (!game.playing || launch) return;
    launch = bend(RELEASE, l);
    tooSlow = timedOut;
    shooter.shoot(launch);
    guide.release();
    game.hideHint();
  };
  listenForSwipes(canvas, () => game.difficulty, {
    onPress: (samples) => {
      if (!game.playing || launch) return;
      shooter.press();
      guide.track(samples, null);
    },
    onMove: (samples, l) => game.playing && !launch && guide.track(samples, l),
    onCancel: () => {
      if (!game.playing || launch) return;
      shooter.cancel();
      guide.ready(game.difficulty);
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
  addEventListener('keydown', (e) => e.key.toLowerCase() === 'c' && !e.repeat && game.playing && nextCamera());
  showCamera();

  const resize = () => {
    view.resize();
    rig.resize(innerWidth, innerHeight);
    guide.resize(innerWidth, innerHeight);
  };
  addEventListener('resize', resize);
  resize();

  const update = (dt: number) => {
    shooter.watched = flying ? sim.ball.pos : null;
    const sinceRelease = shooter.update(dt);
    if (sinceRelease !== null && launch) {
      sim.launch(RELEASE, launch);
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
          prepare(true);
          if (!game.next()) guide.hide();
          break;
        }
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
    net.update(sim.net);
    floor.blockers[0].copy(ball.position);
    shooter.feet(floor.blockers[1], floor.blockers[2]);
    guide.draw();

    if (flying && judged === null && (sim.scored || sim.floorHits > 0 || sim.time > SHOT_LIMIT)) {
      game.record(sim, tooSlow, !!launch?.sidespin);
      judged = 0;
    }
    if (judged !== null) judged += dt;
    // výsledek kola se ukáže, míč zatím doskáče; kolo na čas může skončit i s míčem v ruce
    if (game.playing && game.over && (judged === null ? !launch : judged > RESULT_DELAY && !route)) {
      game.next();
      guide.hide();
    }
    // čas a tabule stojí, dokud míč letí
    if (!flying || game.hurry) game.tick(dt);
    rig.update(dt, flying && !route && game.playing ? ball.position : null);
  };

  if (wantsDetail) {
    view.onSmooth = () => {
      // bez jemnějších textur se dá hrát dál
      view.postpone(() => loadDetail(renderer, new Map([...world.textures, ...shooter.textures]), (task) => view.postpone(task)).catch(console.warn));
    };
  }

  let last = performance.now();
  let paused = false;
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (!game.playing) view.catchUp();
    if (!paused) update(dt);
    view.render(dt);
  });
  game.ready();

  // ruční krokování pro kontrolu animace (jen při vývoji)
  if (import.meta.env.DEV) {
    Object.assign(window, {
      basket: { sim, shooter, shoot, rig, renderer, view, world, ball, pause: (p: boolean) => (paused = p), step: update },
    });
  }
}

start().catch((error) => {
  console.error(error);
  // nestažená textura ohlásí událost s obrázkem místo chyby
  const reason = error instanceof Error ? error.message : (error?.target?.src ?? String(error)).split('/').pop();
  document.getElementById('loading')!.textContent = `Hru se nepodařilo načíst (${reason}). Zkus obnovit stránku.`;
});
