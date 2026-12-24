import {
  ACESFilmicToneMapping, BoxGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, EquirectangularReflectionMapping,
  Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, PCFShadowMap,
  PerspectiveCamera, PlaneGeometry, PMREMGenerator, Quaternion, RepeatWrapping, Scene, SphereGeometry, SRGBColorSpace,
  TextureLoader, TorusGeometry, Vector3, WebGLRenderer, type Material, type Texture,
} from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { BALL, BOARD_Z, BOXES, HALL, NET, RIM } from './physics/constants';
import type { Net } from './physics/net';
import { ballTextures, boardMarkings, courtLines, plaster } from './textures';

export const ASSETS = `${import.meta.env.BASE_URL}assets/`;
const DEPTH = HALL.frontZ - HALL.backZ;
const MID_Z = (HALL.frontZ + HALL.backZ) / 2;

export const isPhone = matchMedia('(pointer: coarse)').matches;

export function createRenderer(canvas: HTMLCanvasElement): WebGLRenderer {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, isPhone ? 1.75 : 2));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  return renderer;
}

export async function createScene(renderer: WebGLRenderer): Promise<{ scene: Scene; ball: Mesh; rim: Group; net: NetView }> {
  const loader = new TextureLoader().setPath(ASSETS);
  const [hdr, wood, woodNormal, woodRough] = await Promise.all([
    new HDRLoader().setPath(ASSETS).loadAsync('gym.hdr'),
    loader.loadAsync('floor_diff.webp'),
    loader.loadAsync('floor_nor_gl.webp'),
    loader.loadAsync('floor_rough.webp'),
  ]);

  const scene = new Scene();
  scene.background = new Color('#1b1d20');
  addHall(scene, wood, woodNormal, woodRough);
  addLights(scene);
  const rim = addHoop(scene);

  // Osvětlení okolím: tělocvičnu nasvítí skutečné HDRI a výsledek se zapeče,
  // takže se na podlaze i míči odráží naše hala, ne fotografie.
  hdr.mapping = EquirectangularReflectionMapping;
  const pmrem = new PMREMGenerator(renderer);
  const outer = pmrem.fromEquirectangular(hdr);
  scene.environment = outer.texture;
  scene.environmentIntensity = 0.8;
  const baked = pmrem.fromScene(scene, 0, 0.1, 50, { position: new Vector3(0, 1.6, 3) });
  scene.environment = baked.texture;
  scene.environmentIntensity = 0.62;
  outer.dispose();
  hdr.dispose();
  pmrem.dispose();

  const { map, bump } = ballTextures();
  const ball = new Mesh(
    new SphereGeometry(BALL.radius, 48, 32),
    new MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 1.2, roughness: 0.62 }),
  );
  ball.castShadow = true;
  scene.add(ball);

  const net = new NetView();
  scene.add(net.mesh);
  return { scene, ball, rim, net };
}

function addHall(scene: Scene, wood: Texture, woodNormal: Texture, woodRough: Texture): void {
  const width = HALL.halfWidth * 2;
  for (const t of [wood, woodNormal, woodRough]) {
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(DEPTH / 1.6, width / 1.6);
    t.rotation = Math.PI / 2;
    t.anisotropy = 8;
  }
  wood.colorSpace = SRGBColorSpace;
  const floor = new Mesh(
    new PlaneGeometry(width, DEPTH),
    new MeshPhysicalMaterial({
      map: wood, normalMap: woodNormal, roughnessMap: woodRough, color: '#ffdcae',
      roughness: 0.8, clearcoat: 0.45, clearcoatRoughness: 0.2,
    }),
  );
  const lines = new Mesh(
    new PlaneGeometry(width, DEPTH),
    new MeshPhysicalMaterial({
      map: courtLines(isPhone ? 2048 : 4096), transparent: true, roughness: 0.6, clearcoat: 0.45, clearcoatRoughness: 0.2,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }),
  );
  for (const m of [floor, lines]) {
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, 0, MID_Z);
    m.receiveShadow = true;
    scene.add(m);
  }

  const wallMap = plaster('#c9c4b6');
  wallMap.repeat.set(6, 3);
  const wall = new MeshStandardMaterial({ map: wallMap, roughness: 0.92 });
  const padding = new MeshStandardMaterial({ color: '#1d3f73', roughness: 0.55 });
  const frame = new MeshStandardMaterial({ color: '#e9e9e6', roughness: 0.5 });
  const steel = new MeshStandardMaterial({ color: '#8d9297', roughness: 0.45, metalness: 0.7 });
  const daylight = new MeshBasicMaterial({ color: new Color(1.7, 1.9, 2.1) });
  const lamp = new MeshBasicMaterial({ color: new Color(4, 3.8, 3.5) });

  const plane = (w: number, h: number, material: Material, x: number, y: number, z: number, ry = 0, rx = 0) => {
    const m = new Mesh(new PlaneGeometry(w, h), material);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, 0);
    m.receiveShadow = true;
    scene.add(m);
  };
  const box = (w: number, h: number, d: number, material: Material, x: number, y: number, z: number) => {
    const m = new Mesh(new BoxGeometry(w, h, d), material);
    m.position.set(x, y, z);
    m.receiveShadow = true;
    scene.add(m);
    return m;
  };

  plane(width, HALL.height, wall, 0, HALL.height / 2, HALL.backZ);
  plane(width, HALL.height, wall, 0, HALL.height / 2, HALL.frontZ, Math.PI);
  plane(DEPTH, HALL.height, wall, -HALL.halfWidth, HALL.height / 2, MID_Z, Math.PI / 2);
  plane(DEPTH, HALL.height, wall, HALL.halfWidth, HALL.height / 2, MID_Z, -Math.PI / 2);
  plane(width, DEPTH, new MeshStandardMaterial({ color: '#b9bab6', roughness: 0.95 }), 0, HALL.height, MID_Z, 0, Math.PI / 2);

  // ochranné obložení za košem po panelech
  for (let x = -7; x <= 7; x += 1) box(0.98, 1.9, 0.06, padding, x, 1.05, HALL.backZ + 0.02);
  // barevný pruh po obvodu haly
  for (const [y, h, color] of [[2.32, 0.22, '#b5532a'], [2.52, 0.06, '#1d3f73']] as const) {
    const paint = new MeshStandardMaterial({ color, roughness: 0.85 });
    plane(width, h, paint, 0, y, HALL.backZ + 0.005);
    plane(DEPTH, h, paint, -HALL.halfWidth + 0.005, y, MID_Z, Math.PI / 2);
    plane(DEPTH, h, paint, HALL.halfWidth - 0.005, y, MID_Z, -Math.PI / 2);
  }
  // okna vlevo a pod stropem v čele
  for (let z = -2.4; z < 11; z += 2.6) {
    plane(2.1, 2.6, daylight, -HALL.halfWidth + 0.02, 4.9, z, Math.PI / 2);
    for (const dz of [-1.08, 0, 1.08]) box(0.12, 2.7, 0.07, frame, -HALL.halfWidth + 0.04, 4.9, z + dz);
    for (const y of [3.58, 4.9, 6.22]) box(0.12, 0.07, 2.2, frame, -HALL.halfWidth + 0.04, y, z);
  }
  // ribstoly vpravo
  for (let z = -2.6; z < 9; z += 1.05) {
    const barWood = new MeshStandardMaterial({ color: '#b98a55', roughness: 0.6 });
    for (const dz of [-0.45, 0.45]) box(0.1, 2.6, 0.05, barWood, HALL.halfWidth - 0.08, 1.4, z + dz);
    for (let y = 0.35; y < 2.7; y += 0.2) box(0.035, 0.035, 0.9, barWood, HALL.halfWidth - 0.12, y, z);
  }
  // střešní nosníky a svítidla
  for (let z = -2.5; z < 12; z += 2.4) {
    box(width, 0.34, 0.16, steel, 0, HALL.height - 0.2, z);
    for (const x of [-4.4, 0, 4.4]) box(2.2, 0.06, 0.28, lamp, x, HALL.height - 0.5, z + 1.2);
  }
  box(width, 0.1, 0.03, frame, 0, 0.05, HALL.backZ + 0.06);
}

function addLights(scene: Scene): void {
  const sun = new DirectionalLight('#fff1dc', 2.4);
  sun.position.set(-5.5, 9, 6.5);
  sun.target.position.set(0, 0.5, 2);
  sun.castShadow = true;
  const size = isPhone ? 1024 : 2048;
  sun.shadow.mapSize.set(size, size);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 22 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.015;
  sun.shadow.radius = 4;
  scene.add(sun, sun.target);
  const fill = new DirectionalLight('#dfe9ff', 0.6);
  fill.position.set(4, 6, 8);
  scene.add(fill, new HemisphereLight('#f2f4f7', '#c9a77c', 0.55));
}

/** Vrátí skupinu s obručí, která se naklání kolem uchycení k desce. */
function addHoop(scene: Scene): Group {
  const hoop = new Group();
  const orange = new MeshStandardMaterial({ color: '#d8410f', roughness: 0.38, metalness: 0.25 });
  const steel = new MeshStandardMaterial({ color: '#3a3d42', roughness: 0.5, metalness: 0.6 });
  const rim = new Mesh(new TorusGeometry(RIM.radius, RIM.tube, 16, 72), orange);
  rim.rotation.x = Math.PI / 2;
  rim.position.z = -BOARD_Z;
  const flexible = new Group();
  flexible.position.set(0, RIM.y, BOARD_Z);
  flexible.add(rim);
  hoop.add(flexible);

  // viditelné díly vycházejí ze stejných kvádrů, se kterými počítá fyzika
  for (const b of BOXES) {
    const [w, h, d] = [0, 1, 2].map((i) => b.max[i] - b.min[i]);
    const material = b.name === 'board'
      ? new MeshPhysicalMaterial({ color: '#cfe3e6', transparent: true, opacity: 0.2, roughness: 0.05, clearcoat: 1, depthWrite: false })
      : b.name === 'bracket' ? orange : steel;
    const m = new Mesh(new BoxGeometry(w, h, d), material);
    m.position.set((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2);
    if (b.name === 'bracket') flexible.add(m.translateY(-RIM.y).translateZ(-BOARD_Z));
    else hoop.add(m);
  }
  const marks = new Mesh(
    new PlaneGeometry(1.8, 1.05),
    new MeshStandardMaterial({ map: boardMarkings(), transparent: true, roughness: 0.6, side: DoubleSide, alphaTest: 0.3 }),
  );
  marks.position.set(0, 3.425, BOARD_Z + 0.002);
  hoop.add(marks);
  // rám desky je zezadu, do dráhy míče nezasahuje
  const back = BOARD_Z - 0.05;
  const bar = (w: number, h: number, x: number, y: number) => {
    const m = new Mesh(new BoxGeometry(w, h, 0.04), steel);
    m.position.set(x, y, back);
    hoop.add(m);
  };
  bar(1.8, 0.04, 0, 2.92);
  bar(1.8, 0.04, 0, 3.93);
  for (const x of [-0.88, 0.88, -0.46, 0.46]) bar(0.04, 1.05, x, 3.425);
  hoop.traverse((o) => {
    if (o instanceof Mesh) o.castShadow = !o.material.transparent;
  });
  scene.add(hoop);
  return flexible;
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
      new MeshStandardMaterial({ color: '#f3f1ea', roughness: 0.9 }),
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
    this.camera.fov = portrait ? 56 : 42;
    this.home.set(portrait ? 0.75 : 1.15, portrait ? 1.85 : 1.7, portrait ? 8.8 : 9.2);
    this.homeLook.set(portrait ? 0.02 : 0.1, portrait ? 1.75 : 1.75, 0);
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
