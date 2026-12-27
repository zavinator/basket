import { Vector3 } from 'three';
import { loadDetail, wantsDetail } from '../../src/detail';
import { JERSEY } from '../../src/hall';
import { BACKSPIN, RELEASE, SPOTS } from '../../src/input';
import { KICK_END, KICK_READY, kickLaunch } from '../../src/kick';
import { LOOKS, type LookName } from '../../src/looks';
import { moveLength, type Move } from '../../src/moves';
import { DT } from '../../src/physics/constants';
import { Simulation, type Launch } from '../../src/physics/simulation';
import { fail, step } from '../../src/progress';
import { CameraRig, createRenderer, createScene, isPhone, View } from '../../src/scene';
import { Shooter } from '../../src/shooter';
import { STYLES } from '../../src/styles';
import './viewer.css';

// Ukázka ke schválení: všechna gesta hráče po jednom i postupně, zpomaleně a po snímcích. Postup je v docs/animace.md.

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

interface Gesture {
  /** Gesto po hodu nebo pozdrav, jinak pohyb s vlastní cestou v `Shooter`. */
  move: Move | 'salute' | 'kick';
  name: string;
  when: string;
  /** Po koši, nebo po minutém hodu; bez hodu začíná s míčem v ruce. */
  after?: 'made' | 'missed';
}
// pořadí určuje čísla, podle kterých se gesta připomínkují
const GESTURES: Gesture[] = [
  { move: 'fist', name: 'Zaťatá pěst', when: 'Radost z několika košů za sebou.', after: 'made' },
  { move: 'punch', name: 'Pěst nad hlavu', when: 'Velká radost nebo úleva po sérii minel.', after: 'made' },
  { move: 'arms', name: 'Ruce nad hlavu', when: 'Pět košů za sebou nebo „No konečně!“', after: 'made' },
  { move: 'follow', name: 'Ruka nechaná nahoře', when: 'Dlouhá série: „Dneska mi to lepí!“', after: 'made' },
  { move: 'jordan', name: 'Jordan', when: 'Pokrčení s pohledem do hlediště: „Tak jsem to chtěl!“', after: 'made' },
  { move: 'head', name: 'Hlava v dlaních', when: 'Airball, roh desky nebo hod těsně vedle.', after: 'missed' },
  { move: 'shrug', name: 'Rozhozené ruce', when: '„Cihla!“ nebo „Ten koš je nějakej malej!“', after: 'missed' },
  { move: 'wave', name: 'Mávnutí rukou', when: 'Krátký nebo dlouhý hod: „To je málo!“', after: 'missed' },
  { move: 'scold', name: 'Vyčítavé rozhození', when: 'Konec série: „Ale próč, co blbneš?!“', after: 'missed' },
  { move: 'slap', name: 'Plácnutí do stehen', when: '„Doprčic!“ nebo „To je škoda!“', after: 'missed' },
  { move: 'no', name: 'Vrtění hlavou', when: 'Hod vedle: „Né!“', after: 'missed' },
  { move: 'hello', name: 'Pozdrav správci', when: 'Správce si sedl na ochoz; míč drží v podpaží.' },
  { move: 'salute', name: 'Zasalutování', when: 'Klepnutí na dres legendy.' },
  { move: 'kick', name: 'Nakopnutí míče', when: 'Když se dlouho nedaří.' },
  { move: 'sixseven', name: 'Six seven', when: 'Sedmý koš v kole a sedmý v řadě.', after: 'made' },
  { move: 'give', name: 'Dej, dej!', when: 'Série košů: rukou si říká o další míč.', after: 'made' },
  { move: 'sleep', name: 'Dobrou noc', when: 'Série trojek: Curryho uspání soupeře „Dobrou noc!“', after: 'made' },
];
// úhel kolem hráče [rad], sklon a vzdálenost kamery a výška, na kterou míří [m]; u leváka se zrcadlí
const VIEWS = { 'Zepředu': [Math.PI - 0.35, 0.02, 4.9, 1.2], 'Zboku': [Math.PI / 2, 0.02, 4.9, 1.2], 'Zezadu': [0.35, 0.08, 4.9, 1.2], 'Zblízka': [Math.PI - 0.35, 0, 2.4, 1.5], 'Jako ve hře': null } as const;
const SPEEDS = { '1×': 1, '½×': 0.5, '¼×': 0.25, '⅒×': 0.1 } as const;
/** Jak dlouho je vidět klid před gestem a po něm [s]. */
const BEFORE = 0.4;
const AFTER = 0.6;
const FRAME = 1 / 60;
/** Správce sedí na ochozu nad košem. */
const KEEPER = new Vector3(-2, 5, -2);

async function start(): Promise<void> {
  const canvas = byId<HTMLCanvasElement>('scene');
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
  let current = 0;
  let shown: keyof typeof VIEWS = 'Zepředu';
  let speed: keyof typeof SPEEDS = '1×';
  let playing = true;
  let all = false;

  // Gesto se vždy odehraje od začátku stejně, proto se dá v čase vracet: přehraje se znovu až k hledanému okamžiku.
  let launch: Launch | null = null;
  let flying = false;
  let judged = false;
  let started = false;
  /** Čas od začátku přehrávání včetně hodu, který gestu předchází [s]. */
  let elapsed = 0;
  /** Kdy na časové ose začíná vidět obraz a jak je osa dlouhá [s]. */
  let lead = 0;
  let length = 0;
  let accumulator = 0;
  const previous = new Vector3();

  const rewind = () => {
    launch = null;
    flying = judged = started = false;
    elapsed = accumulator = 0;
    sim.resetShot();
    for (let i = 0; i < 1500; i++) sim.settle();
    Object.assign(shooter['gaze'], { yaw: 0, pitch: 0, yawSpeed: 0, pitchSpeed: 0 });
    shooter['time'] = 0;
    shooter.reset();
    const { after } = GESTURES[current];
    if (!after) return;
    // minutý míč se od obruče odrazí stranou od kamery, aby gesto nezakrýval
    const { nominal: speed, elevation } = SPOTS.free;
    launch = shooter.mirrored({ speed, elevation, azimuth: after === 'made' ? 0 : -0.082, backspin: BACKSPIN });
    shooter.press();
    shooter.shoot(launch);
    shooter.savor = GESTURES[current].move === 'follow';
  };
  /** Posune hru; gesto spustí ve stejnou chvíli jako hra. */
  const advance = (dt: number) => {
    const { move, after } = GESTURES[current];
    elapsed += dt;
    if (!after && !started && elapsed >= BEFORE) {
      started = true;
      if (move === 'salute') shooter.startSalute(new Vector3(JERSEY.x, JERSEY.y, JERSEY.z));
      else if (move === 'kick') shooter.startKick();
      else shooter.react(move);
    }
    if (move === 'kick' && !launch && elapsed >= BEFORE + KICK_READY) {
      launch = shooter.mirrored(kickLaunch(0.6));
      shooter.releaseKick();
    }
    shooter.watched = flying ? sim.ball.pos : shooter.waving ? KEEPER : null;
    const since = shooter.update(dt);
    if (since !== null && launch) {
      sim.launch(move === 'kick' ? shooter.kickFrom : RELEASE, launch);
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
      if (flying) sim.step();
      else sim.settle();
    }
    if (after && flying && !judged && (sim.scored || sim.floorHits > 0)) {
      judged = true;
      shooter.savor = false;
      shooter.react(move as Move);
    }
  };
  const draw = () => {
    const { ball, rim, net, floor } = world;
    if (flying) ball.position.lerpVectors(previous, sim.ball.pos, accumulator / DT);
    else ball.position.copy(shooter.ballPos);
    ball.quaternion.copy(flying ? sim.ball.quat : shooter.ballQuat);
    rim.rotation.x = sim.rim.angle;
    net.update({ pos: sim.net.pos, links: sim.net.links });
    floor.blockers[0].copy(ball.position);
    shooter.feet(floor.blockers[1], floor.blockers[2]);
    byId<HTMLInputElement>('time').value = String(elapsed - lead);
    byId('clock').textContent = `${Math.max(0, elapsed - lead).toFixed(2).replace('.', ',')} / ${length.toFixed(1).replace('.', ',')} s`;
  };
  /** Přejde na okamžik časové osy; zpátky se dá jen od začátku. */
  const seek = (time: number) => {
    const goal = lead + Math.min(length, Math.max(0, time));
    if (goal < elapsed) rewind();
    while (goal - elapsed > 1e-6) advance(Math.min(FRAME, goal - elapsed));
    draw();
  };
  /** Připraví gesto od začátku a zjistí, kdy ve skutečném hodu nastane. */
  const open = (index: number) => {
    current = (index + GESTURES.length) % GESTURES.length;
    const { move, after } = GESTURES[current];
    rewind();
    lead = 0;
    if (after) {
      while (!judged && elapsed < 8) advance(FRAME);
      lead = elapsed - BEFORE;
      rewind();
    }
    const own = move === 'salute' ? 4.6 : move === 'kick' ? KICK_END : moveLength(move);
    length = BEFORE + own + AFTER;
    byId<HTMLInputElement>('time').max = String(length);
    seek(0);
    controls();
    byId('moves').children[current].scrollIntoView({ block: 'nearest', inline: 'center' });
  };

  const orbit = { yaw: 0, pitch: 0, far: 4, high: 1.2 };
  const goal = { ...orbit };
  const aim = (dt: number) => {
    const ease = 1 - Math.exp(-dt * 9);
    for (const k of ['yaw', 'pitch', 'far', 'high'] as const) orbit[k] += (goal[k] - orbit[k]) * ease;
    // hráč patří doprostřed místa, které nechávají tlačítka
    const panel = byId('panel').getBoundingClientRect();
    const top = byId('top').getBoundingClientRect();
    const beside = panel.top < innerHeight / 3;
    const [left, right] = beside ? [top.right, panel.left] : [0, innerWidth];
    const [up, down] = beside ? [0, innerHeight] : [top.bottom, panel.top];
    camera.setViewOffset(innerWidth, innerHeight, (innerWidth - left - right) / 2, VIEWS[shown] ? (innerHeight - up - down) / 2 : 0, innerWidth, innerHeight);
    if (!VIEWS[shown]) {
      rig.update(dt, flying ? world.ball.position : null);
      return;
    }
    // na výšku se musí vejít ruce nad hlavou, na šířku rozpažené
    const [width, height] = [right - left, down - up];
    const fit = Math.max(1, (0.92 * innerHeight) / height, (0.62 * innerHeight) / width);
    const far = orbit.far * fit;
    const at = new Vector3(shooter.side, orbit.high, 4.4);
    camera.position.set(at.x + Math.sin(orbit.yaw) * Math.cos(orbit.pitch) * far, Math.max(0.1, at.y + Math.sin(orbit.pitch) * far), at.z + Math.cos(orbit.yaw) * Math.cos(orbit.pitch) * far);
    camera.fov = 34;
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
    } else rig.resize(innerWidth, innerHeight);
    controls();
  };
  const select = async (name: LookName) => {
    look = name;
    await shooter.wear(name);
    show(shown);
    open(current);
  };

  const options = <T extends string>(id: string, names: T[], chosen: T | null, act: (name: T) => void, label = (name: T): string => name) =>
    byId(id).replaceChildren(...names.map((name) => {
      const b = Object.assign(document.createElement('button'), { textContent: label(name), onclick: () => act(name) });
      b.setAttribute('aria-pressed', String(name === chosen));
      return b;
    }));
  function controls(): void {
    options('players', Object.keys(LOOKS) as LookName[], look, (n) => void select(n), (n) => LOOKS[n].label);
    options('views', Object.keys(VIEWS) as (keyof typeof VIEWS)[], shown, show);
    options('speeds', Object.keys(SPEEDS) as (keyof typeof SPEEDS)[], speed, (n) => {
      speed = n;
      controls();
    });
    const moves = byId('moves');
    if (!moves.children.length) {
      moves.replaceChildren(...GESTURES.map(({ name }, i) => Object.assign(document.createElement('button'), {
        textContent: `${i + 1} ${name}`,
        onclick: () => {
          all = false;
          playing = true;
          open(i);
        },
      })));
    }
    [...moves.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === current)));
    byId('name').textContent = `${current + 1}. ${GESTURES[current].name}`;
    byId('when').textContent = GESTURES[current].when;
    byId('play').textContent = playing ? 'Zastavit' : 'Přehrát';
    byId('all').setAttribute('aria-pressed', String(all));
  }
  const pause = (time: number) => {
    playing = false;
    seek(time);
    controls();
  };
  byId('play').onclick = () => {
    playing = !playing;
    controls();
  };
  byId('back').onclick = () => pause(elapsed - lead - FRAME);
  byId('forward').onclick = () => pause(elapsed - lead + FRAME);
  byId('previous').onclick = () => open(current - 1);
  byId('next').onclick = () => open(current + 1);
  byId('all').onclick = () => {
    all = !all;
    if (all) playing = true;
    if (all) open(0);
    else controls();
  };
  byId('time').oninput = () => pause(Number(byId<HTMLInputElement>('time').value));
  addEventListener('keydown', (e) => {
    if (e.key === ' ' && !(e.target as HTMLElement).closest('button')) {
      e.preventDefault();
      byId('play').click();
    }
  });

  await step('Připravuji hráče', 0.95);
  if (wantsDetail) await loadDetail(renderer, shooter.textures, (task) => task()).catch(console.warn);
  byId('ui').hidden = false;
  controls();
  await select('cepa');
  show('Zepředu', true);
  aim(0);
  view.render(0);
  byId('loading').hidden = true;

  const fingers = new Map<number, [number, number]>();
  let spread = 0;
  canvas.addEventListener('pointerdown', (e) => {
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    canvas.setPointerCapture(e.pointerId);
    spread = 0;
  });
  const lift = (e: PointerEvent) => {
    fingers.delete(e.pointerId);
    spread = 0;
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  const zoom = (by: number) => (goal.far = Math.min(7, Math.max(0.8, goal.far * by)));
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
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (VIEWS[shown]) zoom(Math.exp(e.deltaY * 0.001));
  }, { passive: false });
  addEventListener('resize', () => {
    view.resize();
    rig.resize(innerWidth, innerHeight);
  });

  let last = performance.now();
  let frozen = false;
  renderer.setAnimationLoop((now) => {
    if (isPhone && now - last < 10) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (!frozen) {
      if (playing) {
        if (elapsed - lead >= length) open(current + (all ? 1 : 0));
        advance(dt * SPEEDS[speed]);
        draw();
      }
      aim(dt);
    }
    view.catchUp();
    view.render(dt);
  });
  Object.assign(window, { gesta: { GESTURES, open, select, show, seek, aim, shooter, sim, world, camera, orbit, goal, freeze: (on: boolean) => (frozen = on), get state() { return { current, elapsed, lead, length, playing, look, scored: sim.scored }; } } });
}

start().catch((error) => {
  console.error(error);
  fail('Hráče se nepodařilo načíst. Zkus stránku obnovit.');
});
