import { Vector3 } from 'three';
import { loadDetail, wantsDetail } from '../../src/detail';
import { BACKSPIN, DIFFICULTIES, SPOTS, type SpotName } from '../../src/input';
import { APEX, jumpShot, PUSH } from '../../src/jump';
import { LOOKS, type LookName } from '../../src/looks';
import { BALL, DT } from '../../src/physics/constants';
import { Simulation, type Launch } from '../../src/physics/simulation';
import { fail, step } from '../../src/progress';
import { CameraRig, createRenderer, createScene, isPhone, View } from '../../src/scene';
import { Shooter } from '../../src/shooter';
import { STYLES } from '../../src/styles';
import './viewer.css';

// Ukázka ke schválení: každý hráč hází pořád dokola, přepínají se pohledy a zpomalení. Postup je v docs/hraci.md.

const byId = (id: string) => document.getElementById(id)!;
const ABOUT: Record<LookName, string> = {
  cepa: 'Střílí klasicky pravou, míč jde od pasu nad čelo.',
  stanley: 'Míč zvedne těsně nad hlavu současně s pokrčením nohou a z této pozice vystřelí.',
  tejdy: 'Hluboko se pokrčí s míčem nízko u kolen a vystřelí levou rukou.',
  fik: 'Střílí skoro obouruč: levá ruka je napůl za míčem a tlačí až do vypuštění.',
};
// úhel kolem hráče [rad], sklon a vzdálenost kamery a výška, na kterou míří [m]; u leváka se zrcadlí, aby byla vidět střílející ruka
const VIEWS = { 'Jako ve hře': null, 'Zboku': [Math.PI / 2, 0.02, 4.6, 1.22], 'Zepředu': [Math.PI - 0.45, 0.02, 4.6, 1.22], 'Zezadu': [0.35, 0.08, 4.6, 1.22], 'Obličej': [Math.PI - 0.5, 0, 1.3, 1.64] } as const;
const SPEEDS = { 'Normálně': 1, 'Zpomaleně': 0.35, 'Velmi pomalu': 0.12 } as const;
const KINDS: Record<SpotName, string> = { free: 'Šestka', three: 'Trojka' };
/** Z výskoku se míč vypouští těsně před vrcholem. */
const HELD = APEX - PUSH - 0.02;

async function start(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
  const renderer = createRenderer(canvas);
  const shooter = new Shooter();
  const [world] = await Promise.all([createScene(renderer), shooter.load()]);
  world.scene.add(shooter.root);
  const rig = new CameraRig();
  rig.player = shooter;
  await step('Rozsvěcím', 0.85);
  const { camera } = rig;
  await world.prepare(camera);
  const view = new View(renderer, world, camera);
  const sim = new Simulation();
  let look: LookName = 'cepa';
  let shown: keyof typeof VIEWS = 'Zboku';
  let speed: keyof typeof SPEEDS = 'Normálně';
  let kind: SpotName = 'three';
  let jumped = 0;
  const shot = (): Launch => ({ speed: SPOTS[kind].nominal, elevation: SPOTS[kind].elevation, azimuth: 0, backspin: BACKSPIN });
  let from = SPOTS[kind].release;
  let launch = shot();
  const orbit = { yaw: 0, pitch: 0, far: 4, high: 1.22 };
  const goal = { ...orbit };

  const frame = (dt: number) => {
    const ease = 1 - Math.exp(-dt * 9);
    for (const k of ['yaw', 'pitch', 'far', 'high'] as const) orbit[k] += (goal[k] - orbit[k]) * ease;
    if (!VIEWS[shown]) {
      rig.update(dt, flying && !route ? world.ball.position : null);
      // hráč se posune výš, aby mu tlačítka nezakrývala nohy
      camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * (innerHeight > 480 ? 0.05 : 0.12), innerWidth, innerHeight);
      return;
    }
    const tall = innerHeight / innerWidth;
    const jumping = SPOTS[kind].jump && shown !== 'Obličej';
    const far = orbit.far * (tall > 1 ? 1 + 0.25 * (tall - 1) : 1) * (jumping ? 1.15 : 1);
    const at = new Vector3(0, orbit.high + (jumping ? 0.2 : 0), 4.35 + SPOTS[kind].depth);
    camera.position.set(at.x + Math.sin(orbit.yaw) * Math.cos(orbit.pitch) * far, Math.max(0.1, at.y + Math.sin(orbit.pitch) * far), at.z + Math.cos(orbit.yaw) * Math.cos(orbit.pitch) * far);
    camera.fov = 34;
    camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * (innerHeight > 480 ? -0.02 : 0.03), innerWidth, innerHeight);
    camera.lookAt(at);
    camera.updateProjectionMatrix();
  };
  const show = (name: keyof typeof VIEWS, cut = false) => {
    shown = name;
    const chosen = VIEWS[name];
    if (chosen) {
      const yaw = chosen[0] * (STYLES[look].lefty ? -1 : 1);
      Object.assign(goal, { yaw: orbit.yaw + Math.atan2(Math.sin(yaw - orbit.yaw), Math.cos(yaw - orbit.yaw)), pitch: chosen[1], far: chosen[2], high: chosen[3] });
      if (cut) Object.assign(orbit, goal);
    } else {
      camera.clearViewOffset();
      rig.lefty = STYLES[look].lefty;
      rig.resize(innerWidth, innerHeight);
    }
    draw();
  };

  // hází pořád dokola: chvíli stojí, hodí, míč se vrátí
  let flying = false;
  let route: Vector3[] | null = null;
  let thrown = false;
  let clock = 0;
  let accumulator = 0;
  const previous = new Vector3();
  const ready = (caught: boolean) => {
    flying = thrown = false;
    route = null;
    clock = accumulator = 0;
    sim.resetShot();
    shooter.reset(caught ? sim.ball.quat : undefined);
  };
  const play = (name: SpotName) => {
    kind = name;
    const { depth, jump } = SPOTS[kind];
    shooter.place(depth);
    world.aimLights(depth);
    rig.three = jump;
    ready(false);
    show(shown);
  };
  const select = (name: LookName) => {
    look = name;
    shooter.wear(name);
    ready(false);
    // nový hráč se dívá na koš, ne tam, kam ten předchozí
    Object.assign(shooter['gaze'], { yaw: 0, pitch: 0, yawSpeed: 0, pitchSpeed: 0 });
    show(shown);
  };
  const advance = (dt: number) => {
    clock += dt;
    if (!thrown && clock > 0.7) {
      thrown = true;
      launch = shot();
      from = SPOTS[kind].release;
      if (SPOTS[kind].jump) shooter.startJump();
      else {
        shooter.press();
        shooter.shoot(launch);
      }
      jumped = 0;
    }
    const held = shooter.jumpTime;
    if (!jumped && held !== null && held >= HELD) {
      jumped = held;
      ({ from, launch } = jumpShot(launch, held, DIFFICULTIES.medium, SPOTS[kind]));
      shooter.shoot(launch);
    }
    shooter.watched = flying ? sim.ball.pos : null;
    shooter.incoming = route?.length === 1 ? sim.passLeft : null;
    const since = shooter.update(dt);
    if (since !== null) {
      sim.launch(from, launch);
      sim.ball.quat.copy(shooter.ballQuat);
      previous.copy(sim.ball.pos);
      flying = true;
      accumulator = since;
    } else accumulator += dt;
    if (!flying) {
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
      sim.step();
      if (route) {
        if (sim.passLeft > 0) continue;
        route.shift();
        if (route.length) sim.pass(route[0]);
        else {
          ready(true);
          break;
        }
      } else if (sim.floorHits >= 2) {
        const { hands } = shooter;
        const { pos } = sim.ball;
        route = pos.z > hands.z - 0.73 ? [new Vector3(pos.x < hands.x ? -1.4 : 1.4, BALL.radius, hands.z - 1.43), hands] : [hands];
        sim.pass(route[0]);
        shooter.prepareCatch();
      }
    }
    const { ball, rim, net, floor } = world;
    if (flying) ball.position.lerpVectors(previous, sim.ball.pos, accumulator / DT);
    else ball.position.copy(shooter.ballPos);
    ball.quaternion.copy(flying ? sim.ball.quat : shooter.ballQuat);
    rim.rotation.x = sim.rim.angle;
    net.update({ pos: sim.net.pos, links: sim.net.links });
    floor.blockers[0].copy(ball.position);
    shooter.feet(floor.blockers[1], floor.blockers[2]);
  };

  const button = (label: string, on: boolean, act: () => void) => {
    const b = Object.assign(document.createElement('button'), { textContent: label, onclick: act });
    b.setAttribute('aria-pressed', String(on));
    return b;
  };
  function draw(): void {
    byId('views').replaceChildren(...(Object.keys(VIEWS) as (keyof typeof VIEWS)[]).map((n) => button(n, n === shown, () => show(n))));
    byId('kinds').replaceChildren(...(Object.keys(KINDS) as SpotName[]).map((k) => button(KINDS[k], k === kind, () => play(k))));
    byId('about').textContent = ABOUT[look];
    byId('speeds').replaceChildren(...(Object.keys(SPEEDS) as (keyof typeof SPEEDS)[]).map((n) => button(n, n === speed, () => { speed = n; draw(); })));
    byId('players').replaceChildren(...(Object.keys(LOOKS) as LookName[]).map((p) => button(LOOKS[p].label, p === look, () => select(p))));
  }

  await step('Připravuji hráče', 0.95);
  if (wantsDetail) await loadDetail(renderer, shooter.textures, (task) => task()).catch(console.warn);
  select('cepa');
  play(kind);
  show('Zboku', true);
  view.render(0);
  byId('loading').hidden = true;
  byId('ui').hidden = false;

  const fingers = new Map<number, [number, number]>();
  let spread = 0;
  canvas.addEventListener('pointerdown', (e) => { fingers.set(e.pointerId, [e.clientX, e.clientY]); canvas.setPointerCapture(e.pointerId); spread = 0; });
  const lift = (e: PointerEvent) => { fingers.delete(e.pointerId); spread = 0; };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  const zoom = (by: number) => (goal.far = Math.min(6, Math.max(0.7, goal.far * by)));
  canvas.addEventListener('pointermove', (e) => {
    const old = fingers.get(e.pointerId);
    if (!old || !VIEWS[shown]) return;
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size > 1) {
      const [a, b] = [...fingers.values()];
      const now = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (spread) zoom(spread / now);
      spread = now;
      return;
    }
    goal.yaw -= (e.clientX - old[0]) * 0.008;
    goal.pitch = Math.min(1.3, Math.max(-0.2, goal.pitch + (e.clientY - old[1]) * 0.006));
  });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); if (VIEWS[shown]) zoom(Math.exp(e.deltaY * 0.001)); }, { passive: false });
  addEventListener('resize', () => { view.resize(); rig.resize(innerWidth, innerHeight); });

  let last = performance.now();
  let paused = false;
  renderer.setAnimationLoop((now) => {
    if (isPhone && now - last < 10) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (!paused) {
      advance(dt * SPEEDS[speed]);
      frame(dt);
    }
    view.catchUp();
    view.render(dt);
  });
  Object.assign(window, { strely: { show, select, orbit, goal, shooter, sim, world, camera, advance, frame, play, pause: (p: boolean) => (paused = p) } });
}

start().catch((error) => {
  console.error(error);
  fail('Hráče se nepodařilo načíst. Zkus stránku obnovit.');
});
