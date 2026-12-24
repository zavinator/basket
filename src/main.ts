import { Vector3 } from 'three';
import './style.css';
import { Game } from './game';
import { Guide } from './guide';
import { listenForSwipes, RELEASE } from './input';
import { DT } from './physics/constants';
import { Simulation, type Launch } from './physics/simulation';
import { ASSETS, CameraRig, createRenderer, createScene, View } from './scene';
import { Shooter } from './shooter';
import { loadTakes, Sound } from './sound';

const SHOT_LIMIT = 7;
const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
const fade = document.getElementById('fade')!;

async function start(): Promise<void> {
  const renderer = createRenderer(canvas);
  const shooter = new Shooter();
  const [world, takes] = await Promise.all([createScene(renderer), loadTakes(ASSETS), shooter.load()]);
  const { scene, ball, rim, net, floor } = world;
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
  /** Zbývající čas do přípravy dalšího hodu; null, dokud hod není vyhodnocen. */
  let endIn: number | null = null;

  const prepare = () => {
    launch = null;
    flying = false;
    endIn = null;
    accumulator = 0;
    sim.resetShot();
    shooter.reset();
    rig.reset();
    guide.ready(game.difficulty);
  };
  const game = new Game(() => {
    // prohlížeč povolí zvuk až po kliknutí
    sound ??= new Sound(new AudioContext(), takes);
    prepare();
  }, () => {
    prepare();
    guide.hide();
    fade.classList.remove('on');
  });
  const guide = new Guide(document.querySelector<HTMLCanvasElement>('#guide')!, game.difficulty);

  const shoot = (l: Launch, timedOut = false) => {
    if (!game.playing || launch) return;
    launch = l;
    tooSlow = timedOut;
    shooter.shoot(l);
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

  const resize = () => {
    view.resize();
    rig.resize(innerWidth, innerHeight);
    guide.resize(innerWidth, innerHeight);
  };
  addEventListener('resize', resize);
  resize();

  const update = (dt: number) => {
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
      if (flying) sim.step();
      else sim.settle();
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

    if (flying && endIn === null && (sim.scored || sim.floorHits > 0 || sim.time > SHOT_LIMIT)) {
      game.record(sim, tooSlow);
      endIn = 1.6;
    }
    if (endIn !== null) {
      endIn -= dt;
      fade.classList.toggle('on', endIn < 0.25);
      if (endIn <= 0) {
        prepare();
        if (!game.next()) guide.hide();
        fade.classList.remove('on');
      }
    }
    rig.update(dt, flying ? ball.position : null);
  };

  let last = performance.now();
  let paused = false;
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (!paused) update(dt);
    view.render(dt);
  });
  game.ready();

  // ruční krokování pro kontrolu animace (jen při vývoji)
  if (import.meta.env.DEV) {
    Object.assign(window, {
      basket: { sim, shooter, shoot, rig, renderer, ball, pause: (p: boolean) => (paused = p), step: update },
    });
  }
}

start().catch((error) => {
  console.error(error);
  document.getElementById('loading')!.textContent = 'Hru se nepodařilo načíst.';
});
