import {
  BoxGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, Group, HalfFloatType, InstancedMesh, Matrix4, Mesh,
  MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, PlaneGeometry,
  PMREMGenerator, Quaternion, RepeatWrapping, Scene, SphereGeometry, SRGBColorSpace, TextureLoader, TorusGeometry, Vector2, Vector3,
  WebGLRenderer, WebGLRenderTarget, type Material, type MeshStandardMaterialParameters, type Texture,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { Floor } from './floor';
import { applyLight, buildHall, LAMPS, type HallMaterial } from './hall';
import { BALL, BOARD_Z, BOXES, HALL, NET, RIM, SIDE_BOARD } from './physics/constants';
import { Net } from './physics/net';
import { ballTextures, boardMarkings, ceilingBoards, courtPaint } from './textures';

export const ASSETS = `${import.meta.env.BASE_URL}assets/`;
/** Podíl předpočítaného světla; zbytek dodávají světla, která vrhají pohyblivé stíny. */
const BAKED = 0.6;

export const isPhone = matchMedia('(pointer: coarse)').matches;

export function createRenderer(canvas: HTMLCanvasElement): WebGLRenderer {
  // vyhlazení hran obstará composer
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 2.1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  return renderer;
}

export interface World {
  scene: Scene;
  ball: Mesh;
  rim: Group;
  net: NetView;
  floor: Floor;
}

export async function createScene(renderer: WebGLRenderer): Promise<World> {
  const loader = new TextureLoader().setPath(ASSETS);
  const [light, planks, plywood, plaster] = await Promise.all([
    fetch(`${ASSETS}hall_light.bin`).then((r) => r.arrayBuffer()),
    loader.loadAsync('floor_wood.webp'),
    loader.loadAsync('plywood.webp'),
    loader.loadAsync('plaster_nor.webp'),
  ]);

  const scene = new Scene();
  scene.background = new Color('#0b0c0e');
  const hall = buildHall();
  applyLight(hall.parts, light);
  const materials = hallMaterials(plywood, plaster);
  let floor!: Floor;
  for (const [name, geometry] of hall.parts) {
    if (name === 'floor') {
      floor = new Floor(geometry, courtPaint(isPhone ? 2048 : 4096), planks, BAKED);
      scene.add(floor.mesh);
    } else {
      const mesh = new Mesh(geometry, materials[name]);
      mesh.receiveShadow = name === 'white' || name === 'plywood';
      scene.add(mesh);
    }
  }
  const tubes = new InstancedMesh(new CylinderGeometry(0.018, 0.018, 1, 8), new MeshBasicMaterial({ color: new Color(16, 15.6, 14.6) }), LAMPS.length * 2);
  const m = new Matrix4();
  const along = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);
  LAMPS.forEach((l, i) => [-0.06, 0.06].forEach((dx, k) => {
    tubes.setMatrixAt(i * 2 + k, m.compose(new Vector3(l.x + dx, l.y + 0.02, l.z), along, new Vector3(1, l.length, 1)));
  }));
  scene.add(tubes);
  addLights(scene);

  // okolí pro odlesky a rozptýlené světlo na hráči, míči a koši je hala sama
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(scene, 0, 0.1, 50, { position: new Vector3(0, 1.8, 2.5) }).texture;
  scene.environmentIntensity = 0.75;
  pmrem.dispose();

  const rim = addHoop(scene);
  addSideHoops(scene);

  const { map, bump } = ballTextures();
  const ball = new Mesh(
    new SphereGeometry(BALL.radius, 48, 32),
    new MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 1.2, roughness: 0.5 }),
  );
  ball.castShadow = true;
  scene.add(ball);

  const net = new NetView();
  scene.add(net.mesh);
  return { scene, ball, rim, net, floor };
}

/** Materiál, jehož rozptýlené světlo je předpočítané ve vrcholech. */
function baked(parameters: MeshStandardMaterialParameters, share = 1): MeshStandardMaterial {
  const material = new MeshStandardMaterial(parameters);
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 light;\nvarying vec3 vLight;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLight = light;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLight;')
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\nirradiance = vLight * ${share.toFixed(3)};`);
  };
  material.customProgramCacheKey = () => `baked${share}`;
  return material;
}

function hallMaterials(plywood: Texture, plaster: Texture): Record<HallMaterial, Material> {
  // UV haly jsou v metrech
  const tile = (t: Texture, u: number, v: number) => {
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(1 / u, 1 / v);
    t.anisotropy = 8;
    return t;
  };
  tile(plywood, 1.25, 1.6).colorSpace = SRGBColorSpace;
  tile(plaster, 1.6, 1.6);
  return {
    floor: new MeshStandardMaterial(),
    white: baked({ color: '#dcdad4', roughness: 0.9, normalMap: plaster, normalScale: new Vector2(0.35, 0.35) }, BAKED),
    plywood: baked({ map: plywood, color: new Color('#ffd08a').multiplyScalar(1.35), roughness: 0.42 }, BAKED),
    ceiling: baked({ map: tile(ceilingBoards(), 1, 2), roughness: 0.6 }),
    dark: baked({ color: '#26282a', roughness: 0.6 }),
    blue: baked({ color: '#1d4596', roughness: 0.32 }),
    curtain: baked({ color: '#4a5650', roughness: 0.95, side: DoubleSide }),
    door: baked({ map: plywood, color: '#b87f4c', roughness: 0.45 }),
    deck: baked({ color: '#b24a1f', roughness: 0.4 }),
    seat: baked({ color: '#39444a', roughness: 0.6 }),
    board: baked({ color: '#e4e4e0', roughness: 0.4 }),
    green: baked({ color: '#178a4c', emissive: '#0c5a30', roughness: 0.5 }),
    window: new MeshBasicMaterial({ color: new Color(1.1, 1.3, 1.5) }),
  };
}

/** Každá řada zářivek vrhá vlastní slabý stín, jejich součet dává měkké stíny jako v hale. */
function addLights(scene: Scene): void {
  const sources = isPhone ? [[-4.4, 6], [4.4, 1.5]] : [[-4.4, 7], [4.4, 7], [-4.4, 0.5], [4.4, 0.5]];
  for (const [x, z] of sources) {
    const light = new DirectionalLight('#fff6e6', 2.1 / sources.length);
    light.position.set(x, HALL.height, z);
    light.target.position.set(0, 0, 2.4);
    light.castShadow = true;
    light.shadow.mapSize.setScalar(1024);
    Object.assign(light.shadow.camera, { left: -4.5, right: 4.5, top: 5.5, bottom: -5.5, near: 0.5, far: 16 });
    light.shadow.bias = -0.0006;
    light.shadow.normalBias = 0.02;
    light.shadow.radius = 7;
    scene.add(light, light.target);
  }
}

function rimMaterial(): MeshStandardMaterial {
  return new MeshStandardMaterial({ color: '#d8380c', roughness: 0.3, metalness: 0.15 });
}

/** Vrátí skupinu s obručí, která se naklání kolem uchycení k desce. */
function addHoop(scene: Scene): Group {
  const hoop = new Group();
  const orange = rimMaterial();
  const blue = new MeshPhysicalMaterial({ color: '#1a4394', roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.15 });
  const padding = new MeshPhysicalMaterial({ color: '#1660b0', roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.35 });
  const black = new MeshStandardMaterial({ color: '#17181a', roughness: 0.45 });
  const steel = new MeshStandardMaterial({ color: '#a9adb0', roughness: 0.3, metalness: 0.9 });
  const rim = new Mesh(new TorusGeometry(RIM.radius, RIM.tube, 16, 72), orange);
  rim.rotation.x = Math.PI / 2;
  rim.position.z = -BOARD_Z;
  const flexible = new Group();
  flexible.position.set(0, RIM.y, BOARD_Z);
  flexible.add(rim);
  hoop.add(flexible);

  const block = (material: Material, min: number[], max: number[]) => {
    const [w, h, d] = [0, 1, 2].map((i) => max[i] - min[i]);
    const mesh = new Mesh(new BoxGeometry(w, h, d), material);
    mesh.position.set((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
    hoop.add(mesh);
    return mesh;
  };
  const rod = (material: Material, radius: number, a: number[], b: number[]) => {
    const from = new Vector3(...a);
    const to = new Vector3(...b);
    const mesh = new Mesh(new CylinderGeometry(radius, radius, from.distanceTo(to), 10), material);
    mesh.position.addVectors(from, to).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), to.sub(from).normalize());
    hoop.add(mesh);
  };

  // viditelné díly vycházejí ze stejných kvádrů, se kterými počítá fyzika
  for (const { name, min, max } of BOXES) {
    if (name === 'board') {
      const glass = new MeshPhysicalMaterial({ color: '#dcebea', transparent: true, opacity: 0.12, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02, depthWrite: false });
      block(glass, min, max);
    } else if (name === 'bracket') {
      flexible.add(block(orange, min, max).translateY(-RIM.y).translateZ(-BOARD_Z));
    } else if (name === 'clock') {
      block(black, min, max);
      for (const x of [min[0] + 0.05, max[0] - 0.05]) rod(black, 0.012, [x, 3.95, max[2] - 0.1], [x, min[1], max[2] - 0.1]);
    } else if (name === 'truss') {
      const x = (min[0] + max[0]) / 2;
      const t = 0.022;
      const [y0, y1, z0, z1] = [min[1] + t, max[1] - t, min[2], max[2]];
      for (const y of [y0, y1]) rod(blue, t, [x, y, z0], [x, y, z1]);
      const bays = 4;
      for (let i = 0; i <= bays; i++) {
        const z = z0 + ((z1 - z0) * i) / bays;
        rod(blue, 0.015, [x, y0, z], [x, y1, z]);
        if (i < bays) rod(blue, 0.012, [x, i % 2 ? y1 : y0, z], [x, i % 2 ? y0 : y1, z + (z1 - z0) / bays]);
      }
      // závěs ke stropu
      rod(steel, 0.008, [x, y1, z1 - 0.3], [x * 0.9, HALL.height, HALL.backZ + 0.7]);
    }
  }
  for (const y of [3.02, 3.78]) for (const z of [HALL.backZ + 0.03, BOARD_Z - 0.07]) rod(blue, 0.022, [-0.47, y, z], [0.47, y, z]);
  // rám za sklem a modrý polštář kolem spodní hrany
  const back = BOARD_Z - 0.03;
  for (const y of [2.94, 3.93]) block(blue, [-0.88, y - 0.02, back - 0.035], [0.88, y + 0.02, back]);
  for (const x of [-0.88, 0.88]) block(blue, [x - 0.02, 2.94, back - 0.035], [x + 0.02, 3.93, back]);
  for (const x of [-0.3, 0.3]) block(blue, [x - 0.025, 2.94, back - 0.035], [x + 0.025, 3.5, back]);
  const edge = 0.012;
  block(padding, [-0.9 - edge, 2.9 - edge, back - 0.012], [0.9 + edge, 2.945, BOARD_Z + edge]);
  for (const x of [-1, 1]) {
    block(padding, [Math.min(x * 0.86, x * (0.9 + edge)), 2.9, back - 0.012], [Math.max(x * 0.86, x * (0.9 + edge)), 3.25, BOARD_Z + edge]);
  }
  const marks = new Mesh(
    new PlaneGeometry(1.8, 1.05),
    new MeshStandardMaterial({ map: boardMarkings(), transparent: true, roughness: 0.5, side: DoubleSide, alphaTest: 0.3 }),
  );
  marks.position.set(0, 3.425, BOARD_Z + 0.002);
  hoop.add(marks);
  hoop.traverse((o) => {
    if (o instanceof Mesh) o.castShadow = !o.material.transparent;
  });
  scene.add(hoop);
  return flexible;
}

function addSideHoops(scene: Scene): void {
  const rest = new Net();
  for (const x of [-SIDE_BOARD.x, SIDE_BOARD.x]) {
    const y = SIDE_BOARD.bottom + 0.15;
    const z = SIDE_BOARD.front - BOARD_Z;
    const rim = new Mesh(new TorusGeometry(RIM.radius, RIM.tube, 10, 40), rimMaterial());
    rim.rotation.x = Math.PI / 2;
    rim.position.set(x, y, z);
    const bracket = new Mesh(new BoxGeometry(0.14, 0.04, 0.14), rim.material);
    bracket.position.set(x, y - 0.015, SIDE_BOARD.front + 0.07);
    const net = new NetView();
    net.update(rest);
    net.mesh.castShadow = false;
    net.mesh.position.set(x, y - RIM.y, z);
    scene.add(rim, bracket, net.mesh);
  }
}

/** Vykreslení snímku: odraz v podlaze, scéna, záře svítidel a převod barev. */
export class View {
  private readonly composer: EffectComposer;
  private readonly bloom = new UnrealBloomPass(new Vector2(1, 1), 0.07, 0.5, 3);
  /** Násobek rozlišení; při nízkém FPS se snižuje. */
  private quality = 1;
  private slow = 0;

  constructor(private readonly renderer: WebGLRenderer, private readonly world: World, private readonly camera: PerspectiveCamera) {
    this.composer = new EffectComposer(renderer, new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 }));
    this.composer.addPass(new RenderPass(world.scene, camera));
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  resize(): void {
    const ratio = Math.min(devicePixelRatio, isPhone ? 1.75 : 2) * this.quality;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(innerWidth, innerHeight);
    const mirror = ratio * (isPhone ? 0.4 : 0.5);
    this.world.floor.resize(innerWidth * mirror, innerHeight * mirror);
  }

  render(dt: number): void {
    this.world.floor.reflect(this.renderer, this.world.scene, this.camera);
    this.composer.render(dt);
    // déle než 2 s pod 45 FPS: ubrat rozlišení
    this.slow = dt > 1 / 45 ? this.slow + dt : Math.max(0, this.slow - dt);
    if (this.slow > 2 && this.quality > 0.5) {
      this.quality *= 0.8;
      this.slow = 0;
      this.resize();
    }
  }
}

/** Provázky síťky vykreslené jako válečky mezi uzly simulace. */
export class NetView {
  readonly mesh: InstancedMesh;
  private readonly m = new Matrix4();
  private readonly mid = new Vector3();
  private readonly dir = new Vector3();
  private readonly up = new Vector3(0, 1, 0);
  private readonly q = new Quaternion();
  private readonly s = new Vector3();

  constructor() {
    const count = (NET.radii.length - 1) * NET.strings * 2;
    this.mesh = new InstancedMesh(
      new CylinderGeometry(NET.twine * 1.3, NET.twine * 1.3, 1, 6),
      new MeshStandardMaterial({ color: '#eceae2', roughness: 0.9 }),
      count,
    );
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
  }

  update(net: Net): void {
    net.links.forEach((l, i) => {
      const a = net.pos[l.a];
      const b = net.pos[l.b];
      this.dir.subVectors(b, a);
      const length = this.dir.length();
      this.q.setFromUnitVectors(this.up, this.dir.divideScalar(length));
      this.mid.addVectors(a, b).multiplyScalar(0.5);
      this.mesh.setMatrixAt(i, this.m.compose(this.mid, this.q, this.s.set(1, length, 1)));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Kamera za střelcem; po vypuštění se přiblíží ke koši a sleduje míč. */
export class CameraRig {
  readonly camera = new PerspectiveCamera(45, 1, 0.1, 60);
  private readonly home = new Vector3();
  private readonly homeLook = new Vector3();
  private readonly close = new Vector3();
  private readonly look = new Vector3();
  private readonly goalLook = new Vector3();
  private readonly goal = new Vector3();

  resize(width: number, height: number): void {
    const portrait = width < height;
    this.camera.aspect = width / height;
    this.camera.fov = portrait ? 62 : 50;
    this.home.set(portrait ? 0.75 : 1.15, portrait ? 1.85 : 1.7, portrait ? 8.8 : 9.2);
    this.homeLook.set(portrait ? 0.02 : 0.1, portrait ? 2.2 : 2.3, 0);
    this.close.set(portrait ? 0.7 : 1.0, 2.1, portrait ? 7.0 : 6.9);
    this.camera.updateProjectionMatrix();
    this.reset();
  }

  reset(): void {
    this.camera.position.copy(this.home);
    this.look.copy(this.homeLook);
    this.camera.lookAt(this.look);
  }

  update(dt: number, followedBall: Vector3 | null): void {
    this.goal.copy(followedBall ? this.close : this.home);
    this.goalLook.copy(this.homeLook);
    if (followedBall) {
      this.goalLook.set(0, 2.5, 0).lerp(followedBall, 0.3);
    }
    this.camera.position.lerp(this.goal, 1 - Math.exp(-1.1 * dt));
    this.look.lerp(this.goalLook, 1 - Math.exp(-2.5 * dt));
    this.camera.lookAt(this.look);
  }
}
