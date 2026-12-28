import {
  ACESFilmicToneMapping, Box3, BoxGeometry, BufferGeometry, Color, CurvePath, CylinderGeometry, DirectionalLight, DoubleSide, FrontSide, Frustum, Group, HalfFloatType, InstancedMesh, Matrix4, Mesh,
  MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, type Object3D, PCFShadowMap, PerspectiveCamera, PlaneGeometry,
  LatheGeometry, LineCurve3, PMREMGenerator, QuadraticBezierCurve3, Quaternion, RepeatWrapping, Scene, ShaderChunk, Sphere, SphereGeometry, SRGBColorSpace, TextureLoader, TorusGeometry, TubeGeometry, Vector2, Vector3,
  WebGLRenderer, WebGLRenderTarget, type BufferAttribute, type Material, type MeshStandardMaterialParameters, type ShaderMaterial, type Texture,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { belongings } from './bench';
import { skyLight, type Sky } from './daylight';
import { Floor } from './floor';
import { BEER, applyLight, buildHall, CIRCUIT, LAMP_STEP, LAMPS, PANEL, metric, SCOREBOARDS, SIGNS, WINDOW, WIRES, type HallMaterial } from './hall';
import lightUrl from './hall_light.bin?url';
import { Lamps, LIGHT_MAIN, LIGHT_PARS, lighting } from './lamps';
import { BALL, BOARD_Z, BOXES, HALL, MIDDLE, NET, POSTS, RIM, SCOREBOARD, SHELVES, SIDE_BOARD } from './physics/constants';
import { Net } from './physics/net';
import { step, track } from './progress';
import type { Replay } from './replay';
import { SILHOUETTES } from './silhouettes';
import { load, save } from './storage';
import { SPOTS } from './input';
import {
  ballTextures, blinds, boardMarkings, ceilingBoards, centreEmblem, courtPaint, louverGrid, Scoreboard, seatLaminate, deckPaint, lacquer, ShotClock, sign, speckle, twine, weave, wireCell,
} from './textures';

/** Otisky obsahu souborů v `public/assets` (viz vite.config.ts). */
declare const __ASSET_HASHES__: Record<string, string>;
/** Adresa souboru z `public/assets`; díky otisku se po aktualizaci nepoužije starý soubor z paměti prohlížeče. */
export const assetUrl = (name: string) => `${import.meta.env.BASE_URL}assets/${name}${__ASSET_HASHES__[name] ? `?v=${__ASSET_HASHES__[name]}` : ''}`;
export const ASSET_URLS = Object.keys(__ASSET_HASHES__).map(assetUrl);

/** Stáhne soubor; při výpadku to zkusí ještě jednou. */
export async function fetchAsset(url: string, retry = true): Promise<ArrayBuffer> {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.arrayBuffer();
  } catch (error) {
    if (retry) return fetchAsset(url, false);
    throw new Error(`${url.split('?')[0].split('/').pop()}: ${error instanceof Error ? error.message : error}`);
  }
}
/** Podíl předpočítaného světla; zbytek dodávají světla, která vrhají pohyblivé stíny. */
const BAKED = 0.6;

export const isPhone = matchMedia('(pointer: coarse)').matches;

export function createRenderer(canvas: HTMLCanvasElement): WebGLRenderer {
  // vyhlazení hran obstará composer
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  // dotaz na chyby čeká na dokončení překladu, takže by zdržoval načítání
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  return renderer;
}

export interface World {
  scene: Scene;
  ball: Mesh;
  rim: Group;
  net: NetView;
  floor: Floor;
  scoreboard: Scoreboard;
  shotClock: ShotClock;
  lamps: Lamps;
  /** Stíny pokryjí koš i hráče, který stojí `depth` metrů za čárou trestného hodu. */
  aimLights(depth: number): void;
  /** Přeloží shadery a zachytí okolí pro odlesky; volá se, až když je ve scéně i hráč. */
  prepare(camera: PerspectiveCamera): Promise<void>;
  /** Přeloží shadery předmětu, který do haly teprve přijde, aby se obraz nezasekl. */
  compile(object: Object3D, camera: PerspectiveCamera): Promise<void>;
  /** Vynechá půlky haly, které nejsou vidět v obrazu ani v odrazu; volá se před každým snímkem. */
  cull(camera: PerspectiveCamera): void;
  /** Nastaví světlo za okny podle času; sám pozná, že se nic podstatného nezměnilo. */
  updateSky(): void;
  /** Textury, které mají i jemnější verzi. */
  textures: Map<string, Texture>;
}

export async function createScene(renderer: WebGLRenderer): Promise<World> {
  const loader = new TextureLoader();
  const [light, planks, plywood, plaster, beer] = await Promise.all([
    track('Stahuji osvětlení haly', 1050, fetchAsset(lightUrl)),
    track('Stahuji palubovku', 840, loader.loadAsync(assetUrl('floor_wood.webp'))),
    track('Stahuji obložení haly', 150, loader.loadAsync(assetUrl('plywood.webp'))),
    track('Stahuji obložení haly', 20, loader.loadAsync(assetUrl('plaster_nor.webp'))),
    track('Stahuji obložení haly', 130, loader.loadAsync(assetUrl('beer.webp'))),
  ]);
  await step('Stavím halu', 0);

  const scene = new Scene();
  scene.background = new Color('#0b0c0e');
  const hall = buildHall();
  let sky: Sky = skyLight(new Date());
  const totals = applyLight(hall.parts, light);
  const materials = hallMaterials(plywood, plaster);
  lightWindows(materials.window, sky);
  let floor!: Floor;
  const walls: Mesh[] = [];
  for (const [name, geometry] of hall.parts) {
    if (name === 'floor') {
      floor = new Floor(geometry, courtPaint(isPhone ? 2048 : 4096), centreEmblem(), planks, BAKED, isPhone ? 2 : 3);
      scene.add(floor.mesh);
    } else {
      for (const half of halves(geometry)) {
        const mesh = new Mesh(half, materials[name]);
        mesh.receiveShadow = name === 'white' || name === 'ledge' || name === 'plywood';
        scene.add(mesh);
        walls.push(mesh);
      }
    }
  }
  const m = new Matrix4();
  const aimLights = addLights(scene);
  aimLights(0);
  const lamps = new Lamps(scene, renderer, totals);
  lamps.setSky(sky);
  addSigns(scene);
  addWires(scene);
  const scoreboard = addScoreboards(scene);

  // okolí pro odlesky a rozptýlené světlo na hráči, míči a koši je hala sama
  const hallOnly = [...scene.children];
  let surroundings: WebGLRenderTarget | null = null;
  const capture = (from: Scene) => {
    const pmrem = new PMREMGenerator(renderer);
    const next = pmrem.fromScene(from, 0, 0.1, 50, { position: PROBE });
    pmrem.dispose();
    surroundings?.dispose();
    surroundings = next;
    scene.environment = next.texture;
  };
  const reflectHall = () => {
    for (const wall of walls) wall.visible = true;
    const others = scene.children.filter((o) => o.visible && !hallOnly.includes(o));
    for (const o of others) o.visible = false;
    capture(scene);
    for (const o of others) o.visible = true;
  };
  const compile = async (object: Object3D, camera: PerspectiveCamera) => {
    // stejný druh cíle, do jakého se pak kreslí; přímo na plátno by vznikly jiné shadery
    const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
    renderer.setRenderTarget(target);
    const compiled = renderer.compileAsync(object, camera, scene);
    renderer.setRenderTarget(null);
    await compiled;
    target.dispose();
  };
  const prepare = async (camera: PerspectiveCamera) => {
    // s prázdným okolím mají shadery už konečnou podobu, bez něj by se překládaly dvakrát
    capture(new Scene());
    await compile(scene, camera);
    // po pádu grafiky může být zrovna zhasnuto
    lamps.fully(reflectHall);
  };
  // Three.js posuzuje díly podle opsané koule, a ta u půlky haly za kamerou sahá až před ni; kvádr je přesný
  const frustum = new Frustum();
  const projection = new Matrix4();
  const mirrored = new Box3();
  const cull = (camera: PerspectiveCamera) => {
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const wall of walls) {
      const { min, max } = wall.geometry.boundingBox!;
      mirrored.min.set(min.x, -max.y, min.z);
      mirrored.max.set(max.x, -min.y, max.z);
      wall.visible = frustum.intersectsBox(wall.geometry.boundingBox!) || frustum.intersectsBox(mirrored);
    }
  };
  const updateSky = () => {
    const next = skyLight(new Date());
    if (next.every((v, i) => Math.abs(v - sky[i]) < 0.03)) return;
    sky = next;
    lamps.setSky(sky);
    lightWindows(materials.window, sky);
    lamps.fully(reflectHall);
  };

  const shotClock = new ShotClock();
  const rim = addHoop(scene, shotClock.material);
  addSideHoops(scene);

  const { map, bump } = ballTextures(isPhone ? 1024 : 2048);
  const ball = new Mesh(
    new SphereGeometry(BALL.radius, 48, 32),
    new MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 2, roughness: 0.5 }),
  );
  ball.castShadow = true;
  scene.add(ball);
  // odložené míče u lavic
  const [near, far] = SHELVES;
  const spare = [[0.2, near.height, near.z0 + 0.4], [0.3, 0, near.z1 - 0.5], [0.24, far.height, far.z1 - 1.1], [0.32, 0, far.z0 + 1.7]];
  const spares = new InstancedMesh(new SphereGeometry(BALL.radius, 24, 16), ball.material, spare.length);
  spare.forEach(([x, y, z], i) => {
    const turn = new Quaternion().setFromAxisAngle(new Vector3(0.5, 0.7, 0.5).normalize(), 1 + i * 1.9);
    spares.setMatrixAt(i, m.compose(new Vector3(HALL.left + x, y + BALL.radius, z), turn, new Vector3(1, 1, 1)));
  });
  scene.add(spares);
  scene.add(beerBottles(beer), belongings());

  const net = new NetView();
  scene.add(net.mesh);
  const textures = new Map([['floor_wood.webp', planks], ['plywood.webp', plywood], ['plaster_nor.webp', plaster]]);
  return { scene, ball, rim, net, floor, scoreboard, shotClock, lamps, textures, aimLights, prepare, compile, cull, updateSky };
}

/** Dvě půllitrové láhve vedle sebe na polici za lavicí; textura je celý povrch láhve rozvinutý do roviny. */
function beerBottles(map: Texture): Group {
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  const outline = [
    [0, 0], [0.031, 0], [0.034, 0.004], [0.034, 0.12], [0.0325, 0.135], [0.028, 0.15], [0.0225, 0.165], [0.0185, 0.18], [0.0155, 0.2],
    [0.0134, 0.226], [0.0134, 0.229], [0.0145, 0.2305], [0.0145, 0.2335], [0.0132, 0.235], [0.0132, 0.243],
  ];
  const g = new LatheGeometry(outline.map(([r, y]) => new Vector2(r, y)), 28);
  const [p, uv] = [g.getAttribute('position'), g.getAttribute('uv')];
  for (let i = 0; i < p.count; i++) uv.setY(i, p.getY(i) / 0.26);
  const mesh = new Mesh(g, new MeshStandardMaterial({ map, roughness: 0.22 }));
  // etiketou ke střelci
  mesh.rotation.y = -Math.PI / 2;
  // korunka má po obvodu 21 zubů, které k okraji přibývají
  const rows = [[0.0157, 0.2392, 1], [0.0152, 0.241, 0.8], [0.0145, 0.2432, 0.35], [0.0138, 0.2448, 0], [0.0122, 0.2457, 0], [0.007, 0.2462, 0], [0, 0.2463, 0]];
  const crown = new LatheGeometry(rows.map(([r, y]) => new Vector2(r, y)), 126);
  const c = crown.getAttribute('position');
  for (let i = 0; i < c.count; i++) {
    const [r, , teeth] = rows[i % rows.length];
    const wave = r ? 1 + (0.0009 * teeth * Math.cos(21 * Math.atan2(c.getX(i), c.getZ(i)))) / r : 1;
    c.setXYZ(i, c.getX(i) * wave, c.getY(i), c.getZ(i) * wave);
  }
  crown.computeVertexNormals();
  mesh.add(new Mesh(crown, new MeshStandardMaterial({ color: '#c9c4b4', metalness: 0.75, roughness: 0.35 })));
  const second = mesh.clone();
  second.rotation.y += 0.35;
  mesh.position.z = -0.05;
  second.position.set(-0.012, 0, 0.05);
  const pair = new Group().add(mesh, second);
  pair.position.set(BEER.x, 1, BEER.z);
  return pair;
}

/** Rozdělí geometrii půlicí čárou; polovinu haly za kamerou pak karta vůbec nekreslí. */
function halves(geometry: BufferGeometry): BufferGeometry[] {
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex()!;
  const sides: number[][] = [[], []];
  for (let i = 0; i < index.count; i += 3) {
    const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    sides[corners.reduce((sum, c) => sum + position.getZ(c), 0) / 3 > MIDDLE ? 1 : 0].push(...corners);
  }
  return sides.filter((side) => side.length).map((side) => {
    const half = new BufferGeometry();
    for (const [name, attribute] of Object.entries(geometry.attributes)) half.setAttribute(name, attribute);
    half.setIndex(side);
    const p = new Vector3();
    const bounds = new Box3();
    for (const i of side) bounds.expandByPoint(p.fromBufferAttribute(position as BufferAttribute, i));
    half.boundingBox = bounds;
    half.boundingSphere = bounds.getBoundingSphere(new Sphere());
    return half;
  });
}

/** Osvětlení, od kterého už odlesky nic netlumí. */
const DIM = 0.5;
/** Místo, odkud je zachycené okolí pro odlesky. */
const PROBE = new Vector3(0, 1.8, 2.5);
const vec3 = (x: number, y: number, z: number) => `vec3(${x.toFixed(3)}, ${y.toFixed(3)}, ${z.toFixed(3)})`;

/**
 * Okolí zachycené z jednoho místa by se jinak zrcadlilo, jako by bylo nekonečně daleko. Odražený paprsek se proto protne
 * se stěnami haly a do okolí se podívá směrem k nalezenému bodu, takže okna a lampy leží v odlescích na svém místě.
 */
const ROOM_REFLECTIONS = ShaderChunk.envmap_physical_pars_fragment.replace(
  'vec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) );',
  `const vec3 roomMin = ${vec3(HALL.left, 0, HALL.backZ)};
  const vec3 roomMax = ${vec3(HALL.right, HALL.height, HALL.frontZ)};
  vec3 from = clamp(vPlace, roomMin, roomMax);
  vec3 ahead = reflectVec + vec3(equal(reflectVec, vec3(0.0))) * 1e-5;
  vec3 walls = max((roomMin - from) / ahead, (roomMax - from) / ahead);
  reflectVec = normalize(from + ahead * min(walls.x, min(walls.y, walls.z)) - ${vec3(PROBE.x, PROBE.y, PROBE.z)});
  vec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) );`,
);

/** Materiál, jehož rozptýlené světlo je předpočítané ve vrcholech. */
function baked(parameters: MeshStandardMaterialParameters, share = 1, detail = ''): MeshStandardMaterial {
  const material = new MeshStandardMaterial(parameters);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, lighting);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>${LIGHT_PARS}\nvarying vec3 vPlace;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>${LIGHT_MAIN}\nvPlace = position;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float lit;\nvarying vec3 vLight;\nvarying vec3 vPlace;')
      .replace('#include <envmap_physical_pars_fragment>', ROOM_REFLECTIONS)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${detail}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${detail === WORN ? 'roughnessFactor += 0.9 * (0.78 - gloss);' : ''}`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\n
      // reliéf: předpočítané světlo přichází hlavně shora, sklon plošky ho zesílí nebo zeslabí
      vec3 tilt = normal - nonPerturbedNormal;
      irradiance = vLight * ${share.toFixed(3)} * clamp(1.0 + 1.3 * dot(tilt, (viewMatrix * vec4(0.35, 0.8, 0.5, 0.0)).xyz), 0.4, 1.6);
      ${detail === SLATS ? LAMP_GLINTS : ''}
      // kam dopadá málo světla, tam se nemá co lesknout
      radiance *= min(1.0, dot(vLight, vec3(0.333)) * ${(share / DIM).toFixed(3)});`);
  };
  material.customProgramCacheKey = () => `baked${share}${detail}`;
  return material;
}

/** Spára mezi deskami široká 6 mm; v dálce se rozplyne do své průměrné tmavosti, takže se při pohybu kamery netřpytí. */
const SEAM = `
  float across = vMapUv.x * ${PANEL.toFixed(2)};
  float reach = max(fwidth(across), 0.006);
  float seam = abs(fract(vMapUv.x + 0.5) - 0.5) * ${PANEL.toFixed(2)};
  // každá deska má trochu jiný odstín březové dýhy
  float board = fract(sin(floor(vMapUv.x + 0.0001) * 12.9898) * 43758.5453);
  diffuseColor.rgb *= mix(vec3(0.93, 0.9, 0.85), vec3(1.05, 1.05, 1.07), board);
  diffuseColor.rgb *= 1.0 - 0.85 * max(0.0, 1.0 - seam / reach) * 0.006 / reach;`;

/** Ošlapaný lak má matnější místa tam, kde textura ztmavne. */
const WORN = 'float gloss = sampledDiffuseColor.b;';

/** Lamely stropu: každý kus má trochu jiný odstín a některé se prověsily, takže je u nich širší spára. */
const SLATS = `
  float slat = floor(vPlace.x * 8.0);
  float along = vPlace.z / 3.1 + fract(sin(slat * 12.9898) * 43758.5453);
  // v dálce, kde na lamelu zbývá méně než pár bodů, se rozdíly rozplynou, jinak by se při pohybu kamery třpytily
  float apart = 1.0 - smoothstep(0.25, 0.8, fwidth(vPlace.x * 8.0));
  float piece = mix(0.5, fract(sin(slat * 78.233 + floor(along) * 37.719) * 43758.5453), apart);
  float across = fract(vPlace.x * 8.0);
  float sag = smoothstep(0.93, 0.97, piece) * sin(3.1416 * fract(along));
  diffuseColor.rgb *= (0.93 + 0.12 * piece) * (1.0 - 0.75 * sag * smoothstep(0.24, 0.1, across));`;

/**
 * Zářivky visí těsně pod stropem a v lesklých lamelách se zrcadlí jako světlé pruhy, u každé lamely trochu jinak nakloněné.
 * Řady lamp jsou pravidelné, takže stačí spočítat, jak blízko k trubici odražený paprsek projde.
 */
const LAMP_GLINTS = `
  vec3 facing = normalize(vec3((piece - 0.5) * 0.09 + sag * 0.1, -1.0, 0.012 * sin(vPlace.z * 5.0 + piece * 40.0) + 0.02 * sin(vPlace.z * 1.7 + slat * apart)));
  vec3 bounce = reflect(normalize(vPlace - cameraPosition), facing);
  float drop = ${(HALL.height - LAMPS[0].y).toFixed(3)} / max(-bounce.y, 0.02);
  vec3 near = vPlace + bounce * drop;
  float soft = 0.03 + 0.1 * drop;
  float row = abs(abs(near.x) - ${Math.abs(LAMPS[0].x).toFixed(3)});
  float next = abs(fract((near.z - ${LAMPS[0].z.toFixed(3)}) / ${LAMP_STEP.toFixed(3)} + 0.5) - 0.5) * ${LAMP_STEP.toFixed(3)};
  float tubes = (1.0 - smoothstep(0.08 - soft * 0.5, 0.08 + soft, row)) * (1.0 - smoothstep(${(LAMPS[0].length / 2).toFixed(3)} - soft, ${(LAMPS[0].length / 2).toFixed(3)} + soft, next));
  tubes *= mix(1.0 - step(${CIRCUIT[0].toFixed(3)}, near.z) * step(near.z, ${CIRCUIT[1].toFixed(3)}), 1.0, lit);
  radiance += vec3(9.0, 8.8, 8.3) * tubes * 0.12 / (0.12 + soft) * mix(0.77, step(across, 0.9) * step(0.13, across), apart);`;

function hallMaterials(plywood: Texture, plaster: Texture): Record<HallMaterial, Material> {
  // UV haly jsou v metrech
  const tile = (t: Texture, u: number, v: number) => {
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(1 / u, 1 / v);
    t.anisotropy = 8;
    return t;
  };
  tile(plywood, PANEL, 1.6).colorSpace = SRGBColorSpace;
  tile(plaster, 1.6, 1.6);
  const grain = tile(speckle(), 0.25, 0.25);
  const paint = { normalMap: tile(lacquer(), 0.1, 0.1) };
  const satin = { ...paint, normalScale: new Vector2(0.35, 0.35) };
  const worn = tile(deckPaint(), 2.5, 2.5);
  const boards = tile(ceilingBoards(), 1, 1);
  const laminate = tile(seatLaminate(), 0.5, 0.5);
  const slats = tile(blinds(), 1, WINDOW.height);
  slats.offset.y = -WINDOW.bottom / WINDOW.height;
  return {
    floor: new MeshStandardMaterial(),
    white: baked({ color: '#dcdad4', roughness: 0.9, normalMap: plaster, normalScale: new Vector2(0.8, 0.8) }, BAKED),
    plywood: baked({ map: plywood, color: new Color('#ffd08a').multiplyScalar(1.35), roughness: 0.5, roughnessMap: plywood, bumpMap: plywood, bumpScale: 0.7 }, BAKED, SEAM),
    ceiling: baked({ map: boards, color: new Color(1.3, 1.44, 1.5), bumpMap: boards, bumpScale: 1.5, roughness: 0.34 }, 1, SLATS),
    ledge: baked({ color: '#9f9d97', roughness: 0.95 }, BAKED),
    louver: baked({ map: tile(louverGrid(), 0.25, 0.25), roughness: 0.5 }),
    dark: baked({ color: '#26282a', roughness: 0.6 }),
    blue: baked({ ...satin, color: '#1a5296', roughness: 0.32 }),
    curtain: baked({ color: '#4a5650', roughness: 0.95, normalMap: tile(weave(), 0.016, 0.016), normalScale: new Vector2(0.5, 0.5), side: DoubleSide }),
    door: baked({ map: plywood, color: '#b98456', roughness: 0.5, bumpMap: plywood, bumpScale: 0.6 }),
    sliding: baked({ color: '#9aa8b2', roughness: 0.45, bumpMap: grain, bumpScale: 0.2 }),
    deck: baked({ ...satin, map: worn, color: '#b8561d', roughness: 0.28 }, 1, WORN),
    seat: baked({ map: laminate, bumpMap: laminate, bumpScale: 1, roughness: 0.55 }),
    board: baked({ color: '#e4e4e0', roughness: 0.4 }),
    steel: baked({ color: '#c9ccce', roughness: 0.28, metalness: 0.9 }),
    red: baked({ color: '#c01c14', roughness: 0.3 }),
    window: new MeshBasicMaterial({ map: slats }),
  };
}

/** Žaluzie prosvítají denním světlem; v noci je jen slabě osvětlují lampy zevnitř. */
function lightWindows(material: Material, [r, g, b]: Sky): void {
  (material as MeshBasicMaterial).color.setRGB(0.17 + 1.12 * r, 0.17 + 1.17 * g, 0.16 + 1.2 * b);
}

/** Každá řada zářivek vrhá vlastní slabý stín, jejich součet dává měkké stíny jako v hale. */
function addLights(scene: Scene): (depth: number) => void {
  const sources = isPhone ? [[-4.4, 6], [4.4, 1.5]] : [[-4.4, 7], [4.4, 7], [-4.4, 0.5], [4.4, 0.5]];
  const lights = sources.map(([x, z]) => {
    const light = new DirectionalLight('#fff6e6', 2.1 / sources.length);
    light.position.set(x, HALL.height, z);
    light.castShadow = true;
    light.shadow.mapSize.setScalar(1024);
    light.shadow.bias = -0.0006;
    light.shadow.normalBias = 0.02;
    light.shadow.radius = 7;
    scene.add(light, light.target);
    return light;
  });
  return (depth) => {
    const more = depth / 2;
    lights.forEach((light, i) => {
      light.position.z = sources[i][1] + more;
      light.target.position.set(0, 0, 2.4 + more);
      const [side, up] = [4.5 + more, 5.5 + more];
      Object.assign(light.shadow.camera, { left: -side, right: side, top: up, bottom: -up, near: 0.5, far: 16 });
      light.shadow.camera.updateProjectionMatrix();
    });
  };
}

/** Otočení ploch na zdech kolem svislé osy. */
const TURN = { '+z': 0, '-z': Math.PI, '+x': Math.PI / 2, '-x': -Math.PI / 2 };

function addSigns(scene: Scene): void {
  for (const kind of new Set(SIGNS.map((s) => s.kind))) {
    const planes = SIGNS.filter((s) => s.kind === kind).map((s) => new PlaneGeometry(s.width, s.height).rotateY(TURN[s.facing]).translate(s.x, s.y, s.z));
    // siluety na překližce a rostliny mají průhledné okolí, ostatní obrázky jsou neprůhledné
    const cut = kind in SILHOUETTES || kind === 'plant' || kind === 'waste';
    scene.add(new Mesh(mergeGeometries(planes), new MeshStandardMaterial({ map: sign(kind), roughness: cut ? 0.6 : 0.35, transparent: cut, depthWrite: !cut, side: cut ? DoubleSide : FrontSide, forceSinglePass: true })));
  }
}

/** Drátěné sítě s oky po 6 cm; v dálce splynou v jemný závoj. */
function addWires(scene: Scene): void {
  const alphaMap = wireCell();
  for (const dark of [false, true]) {
    const planes = WIRES.filter((w) => !!w.dark === dark).map((w) => {
      const g = new PlaneGeometry(w.width, w.height);
      const uv = g.getAttribute('uv');
      const [nu, nv] = [w.width, w.height].map((size) => Math.max(1, Math.round(size / 0.06)));
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * nu, uv.getY(i) * nv);
      return g.rotateY(TURN[w.facing]).translate(w.x, w.y, w.z);
    });
    const material = new MeshStandardMaterial({ color: dark ? '#1b1c1e' : '#c3c8ca', alphaMap, transparent: true, roughness: 0.5, side: DoubleSide, depthWrite: false, forceSinglePass: true });
    scene.add(new Mesh(mergeGeometries(planes), material));
  }
}

/** Displeje tabulí. */
function addScoreboards(scene: Scene): Scoreboard {
  const board = new Scoreboard();
  const { width, height } = SCOREBOARD;
  const display = new MeshBasicMaterial({ map: board.texture, color: new Color(1.5, 1.5, 1.5) });
  const planes = SCOREBOARDS.map((s) => new PlaneGeometry(width - 0.04, height - 0.04).translate(0, 0, 0.102).rotateY(TURN[s.facing]).translate(s.x, s.y, s.z));
  scene.add(new Mesh(mergeGeometries(planes), display));
  return board;
}

let paintedRim: MeshStandardMaterial | null = null;
function rimMaterial(): MeshStandardMaterial {
  if (paintedRim) return paintedRim;
  const normalMap = lacquer();
  // jeden díl vzoru měří 10 cm
  normalMap.repeat.set(10, 10);
  return (paintedRim = new MeshStandardMaterial({ color: '#d8380c', normalMap, normalScale: new Vector2(0.55, 0.55), roughness: 0.34, metalness: 0.15 }));
}

/** Trubka obroučky; vzor laku obíhá obvod právě jednou, aby na něm nebyl šev. */
const rimTube = (sides: number, segments: number) => metric(new TorusGeometry(RIM.radius, RIM.tube, sides, segments), 2.4, 0.1);

/** Jak daleko od rohu se trubky začínají ohýbat [m]. */
const BEND = 0.04;

/** Vrátí skupinu s obručí, která se naklání kolem uchycení k desce. */
function addHoop(scene: Scene, plexi: Material): Group {
  const hoop = new Group();
  const orange = rimMaterial();
  // strukturu má i vrchní lak, jinak by ji jeho hladký odlesk překryl
  const { normalMap } = orange;
  const soft = new Vector2(0.35, 0.35);
  const grain = { normalMap, normalScale: soft, clearcoatNormalMap: normalMap, clearcoatNormalScale: soft };
  const blue = new MeshPhysicalMaterial({ ...grain, color: '#185094', roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.15 });
  const padding = new MeshPhysicalMaterial({ ...grain, color: '#1660b0', roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.35 });
  const black = new MeshStandardMaterial({ normalMap, normalScale: new Vector2(0.15, 0.15), color: '#17181a', roughness: 0.45 });
  const steel = new MeshStandardMaterial({ color: '#a9adb0', roughness: 0.3, metalness: 0.9 });
  // pod trubkou jsou přivařená očka, na kterých visí síťka
  const eyes = Array.from({ length: NET.strings }, (_, i) => {
    const angle = (i / NET.strings) * Math.PI * 2;
    return metric(new TorusGeometry(0.0095, 0.0022, 8, 18), 0.06, 0.014).rotateY(Math.PI / 2 - angle).translate(Math.cos(angle) * NET.radii[0], -RIM.tube - 0.005, Math.sin(angle) * NET.radii[0]);
  });
  const rim = new Mesh(mergeGeometries([rimTube(20, 96).rotateX(Math.PI / 2), ...eyes]), orange);
  rim.position.z = -BOARD_Z;
  const flexible = new Group();
  flexible.position.set(0, RIM.y, BOARD_Z);
  flexible.add(rim);
  hoop.add(flexible);

  const block = (material: Material, min: number[], max: number[]) => {
    const [w, h, d] = [0, 1, 2].map((i) => max[i] - min[i]);
    const box = new BoxGeometry(w, h, d);
    // souřadnice textury v metrech; stěny jdou po dvojicích x, y, z po čtyřech vrcholech
    const uv = box.getAttribute('uv');
    const faces = [[d, h], [w, d], [w, h]];
    for (let i = 0; i < uv.count; i++) {
      const [u, v] = faces[Math.floor(i / 8)];
      uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
    }
    const mesh = new Mesh(box, material);
    mesh.position.set((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
    hoop.add(mesh);
    return mesh;
  };
  const rod = (material: Material, radius: number, a: number[], b: number[]) => {
    const from = new Vector3(...a);
    const to = new Vector3(...b);
    const length = from.distanceTo(to);
    const mesh = new Mesh(metric(new CylinderGeometry(radius, radius, length, 10), 2 * Math.PI * radius, length), material);
    mesh.position.addVectors(from, to).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), to.sub(from).normalize());
    hoop.add(mesh);
  };

  /** Souvislá trubka se zaoblenými ohyby. */
  const pipe = (material: Material, radius: number, points: number[][]) => {
    const path = new CurvePath<Vector3>();
    const corners = points.map((p) => new Vector3(...p));
    let from = corners[0];
    for (let i = 1; i < corners.length; i++) {
      const corner = corners[i];
      const next = corners[i + 1];
      if (!next) {
        path.add(new LineCurve3(from, corner));
        break;
      }
      const towards = (to: Vector3) => corner.clone().add(to.clone().sub(corner).setLength(BEND));
      const [start, end] = [towards(from), towards(next)];
      path.add(new LineCurve3(from, start));
      path.add(new QuadraticBezierCurve3(start, corner, end));
      from = end;
    }
    const length = path.getLength();
    hoop.add(new Mesh(metric(new TubeGeometry(path, Math.ceil(length / 0.02), radius, 10), length, 2 * Math.PI * radius), material));
    // víčka, trubka sama je na koncích otevřená
    for (const [end, near] of [[corners[0], corners[1]], [corners[corners.length - 1], corners[corners.length - 2]]]) {
      rod(material, radius, end.toArray(), end.clone().add(near.clone().sub(end).setLength(0.002)).toArray());
    }
  };

  // viditelné díly vycházejí ze stejných kvádrů, se kterými počítá fyzika
  for (const { name, min, max } of BOXES) {
    if (name === 'board') {
      const glass = new MeshPhysicalMaterial({ color: '#dcebea', transparent: true, opacity: 0.12, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02, depthWrite: false });
      block(glass, min, max);
    } else if (name === 'bracket') {
      flexible.add(block(orange, min, max).translateY(-RIM.y).translateZ(-BOARD_Z));
    } else if (name === 'clock') {
      block(black, min, [max[0], max[1], max[2] - 0.006]);
      // čelo z tmavě rudého plexiskla v úzkém rámečku
      const front = new Mesh(new PlaneGeometry(max[0] - min[0], max[1] - min[1]), plexi);
      front.position.set(0, (min[1] + max[1]) / 2, max[2] - 0.004);
      hoop.add(front);
      const lip = 0.014;
      for (const y of [min[1], max[1] - lip]) block(black, [min[0], y, max[2] - 0.006], [max[0], y + lip, max[2]]);
      for (const x of [min[0], max[0] - lip]) block(black, [x, min[1], max[2] - 0.006], [x + lip, max[1], max[2]]);
      // stojí na dvou ohnutých trubkách, které pokračují za sklem na rám desky
      const [low, rear] = [POSTS.low[1], POSTS.high[1]];
      for (const x of [-POSTS.x, POSTS.x]) {
        pipe(black, POSTS.radius, [[x, 4.7, rear], [x, ...POSTS.high], [x, ...POSTS.low], [x, 2.94, low]]);
      }
      // houkačka na boku a kabel svázaný podél trubky
      const side = max[0];
      rod(black, 0.02, [side, 4.63, rear + 0.03], [side + 0.035, 4.63, rear + 0.03]);
      rod(black, 0.032, [side + 0.03, 4.63, rear + 0.03], [side + 0.05, 4.63, rear + 0.03]);
      pipe(black, 0.005, [[side + 0.02, 4.61, rear + 0.03], [side + 0.03, 4.5, rear - 0.01], [side - 0.002, 4.41, rear - 0.01], [0.222, 3.98, low - 0.004], [0.222, 3.8, low - 0.004]]);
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
      rod(steel, 0.008, [x, y1, z1 - 0.3], [x, HALL.height - 0.14, HALL.backZ + 0.7]);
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
    new MeshStandardMaterial({ map: boardMarkings(), transparent: true, roughness: 0.5, side: DoubleSide, alphaTest: 0.3, forceSinglePass: true }),
  );
  marks.position.set(0, 3.425, BOARD_Z + 0.002);
  hoop.add(marks);
  mergeByMaterial(hoop);
  hoop.traverse((o) => {
    if (o instanceof Mesh) o.castShadow = !o.material.transparent;
  });
  scene.add(hoop);

  // koš na protější straně visí na nástěnném rámu, ne na lankách
  const opposite = hoop.clone();
  opposite.rotation.y = Math.PI;
  opposite.position.z = 2 * MIDDLE;
  opposite.children.filter((c) => (c as Mesh).material === steel).forEach((c) => c.removeFromParent());
  const net = new NetView();
  net.update(new Net());
  net.mesh.frustumCulled = true;
  opposite.add(net.mesh);
  opposite.traverse((o) => (o.castShadow = false));
  scene.add(opposite);
  return flexible;
}

/** Spojí přímé potomky se stejným materiálem, aby se nekreslil každý díl zvlášť. */
function mergeByMaterial(group: Group): void {
  const groups = new Map<Material, Mesh[]>();
  for (const child of [...group.children]) {
    if (!(child instanceof Mesh)) continue;
    groups.set(child.material, [...(groups.get(child.material) ?? []), child]);
    child.removeFromParent();
  }
  for (const [material, meshes] of groups) {
    group.add(new Mesh(mergeGeometries(meshes.map((m) => {
      m.updateMatrix();
      return m.geometry.applyMatrix4(m.matrix);
    })), material));
  }
}

function addSideHoops(scene: Scene): void {
  const rest = new Net();
  for (const x of [-SIDE_BOARD.x, SIDE_BOARD.x]) {
    const y = SIDE_BOARD.bottom + 0.15;
    const z = SIDE_BOARD.front - BOARD_Z;
    const rim = new Mesh(rimTube(10, 40), rimMaterial());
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

/** Přičte se až ve výstupním shaderu; přikreslená do velkého obrazu by ho nutila znovu načíst a převzorkovat. */
class Glow extends UnrealBloomPass {
  private readonly quad = new FullScreenQuad();

  /** Hotová záře v polovičním rozlišení. */
  get texture(): Texture {
    return this.renderTargetsHorizontal[0].texture;
  }

  override render(renderer: WebGLRenderer, _: WebGLRenderTarget, { texture }: WebGLRenderTarget): void {
    const draw = (material: ShaderMaterial, target: WebGLRenderTarget) => {
      this.quad.material = material;
      renderer.setRenderTarget(target);
      this.quad.render(renderer);
    };
    this.materialHighPassFilter.uniforms.tDiffuse.value = texture;
    draw(this.materialHighPassFilter, this.renderTargetBright);
    let input = this.renderTargetBright;
    this.separableBlurMaterials.forEach((blur, i) => {
      const [across, down] = [this.renderTargetsHorizontal[i], this.renderTargetsVertical[i]];
      for (const [x, from, to] of [[1, input, across], [0, across, down]] as const) {
        blur.uniforms.direction.value.set(x, 1 - x);
        blur.uniforms.colorTexture.value = from.texture;
        draw(blur, to);
      }
      input = down;
    });
    this.compositeMaterial.uniforms.bloomRadius.value = this.radius;
    draw(this.compositeMaterial, this.renderTargetsHorizontal[0]);
  }
}

/** Vyvolání snímku podle fotografií haly: sytější stíny, tmavší rohy a šum, který rozbije pruhy v plynulých přechodech. */
const DEVELOP = `
  vec3 tone = clamp(gl_FragColor.rgb, 0.0, 1.0);
  tone = mix(tone, tone * tone * (3.0 - 2.0 * tone), 0.25);
  tone = max(vec3(0.0), mix(vec3(dot(tone, vec3(0.2126, 0.7152, 0.0722))), tone, 1.18));
  tone *= 1.0 - 0.28 * pow(length(vUv - 0.5) * 1.414, 3.0);
  gl_FragColor.rgb = tone + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;`;

/**
 * Stupně kvality. Hra začíná na plné a ubírá jen tehdy, když zařízení nestíhá; po klidné chvíli zase zkusí přidat.
 * `thrifty` překresluje odraz v podlaze a stíny střídavě, každý druhý snímek, což není poznat; `plain` vypne záři a vyhlazení hran i v odrazu.
 */
const LEVELS: { scale: number; thrifty?: boolean; plain?: boolean }[] = [
  { scale: 1 },
  { scale: 1, thrifty: true },
  { scale: 0.8, thrifty: true },
  { scale: 0.8, thrifty: true, plain: true },
  { scale: 0.6, thrifty: true, plain: true },
  { scale: 0.42, thrifty: true, plain: true },
];
const LEVEL_KEY = 'basket.quality';
/**
 * Slabší Adreno (Galaxy A71, Pixel 4a) se při vyhlazování hran v 16bitových barvách zasekává: každý zásek trvá 0,37 s
 * a po čtvrtém systém grafiku vypne. Bez vyhlazení běží bez záseků a dvakrát rychleji.
 */
const JAMS = /Adreno \(TM\) 6[12]\d/;
/** Nejlepší stupeň po pádu grafiky: bez záře a vyhlazení hran, které zabírají nejvíc paměti. */
const SAFE = 3;
/** Jak dlouho musí hra běžet plynule, než zkusí o stupeň lepší kvalitu [s]. */
const RETRY = 10;
/** Kolik vynechaných snímků za vteřinu už je vidět jako škubání a kolik takových vteřin hra snese, než ubere. */
const CHOPPY = 3;
const PATIENCE = 5;

/** Jak je to dlouho od času `at` [ms]. */
export const ago = (at: number) => `${((performance.now() - at) / 1000).toFixed(1).replace('.', ',')} s`;

/** Vykreslení snímku: odraz v podlaze, scéna, záře svítidel a převod barev. */
export class View {
  private readonly composer: EffectComposer;
  private readonly output = new OutputPass();
  private readonly bloom = new Glow(new Vector2(1, 1), 0.07, 0.5, 3);
  /** Pořadí v `LEVELS`; slabší zařízení začne tam, kde minule skončilo. */
  private level = Math.min(Number(load(LEVEL_KEY) ?? 0) || 0, LEVELS.length - 1);
  /** Nejlepší stupeň, který má ještě smysl zkoušet. */
  private best = 0;
  /** Grafika spadla, žádnou paměť navíc už nedostane. */
  private crashed = false;
  /** Grafika zvládá vyhlazení hran. */
  private readonly multisample: boolean;
  /** Právě zkouší lepší stupeň, než na kterém hra běžela plynule. */
  private trying = false;
  /** Ubírání nepomáhá, kvalita se už nemění. */
  private locked = false;
  private changing = false;
  /** Čas strávený pod 45 FPS [s] a počet jeho snímků. */
  private slow = 0;
  private slowFrames = 0;
  /** Právě běžící vteřina a její vynechané snímky; kolik vteřin za sebou obraz drhne. */
  private second = 0;
  private missed = 0;
  private choppy = 0;
  /** Průměr vynechaných snímků za vteřinu teď a před prvním ubráním kvůli škubání, a z jakého stupně se ubíralo. */
  private jerks = 0;
  private jerksBefore = 0;
  private choppyLevel = 0;
  /** Škubání nezpůsobuje kreslení, ubírání proto nepomáhá. */
  private stubborn = false;
  /** Průměrný snímek před prvním ubráním [s]. */
  private pace = 0;
  private smooth = 0;
  private odd = false;
  /** Odkud je zachycený současný odraz v podlaze. */
  private readonly mirroredFrom = new Vector3();
  /** Zavolá se jednou, když hra běží 3 s plynule v plném rozlišení. */
  onSmooth: (() => void) | null = null;
  private readonly postponed: (() => void)[] = [];
  /** Poslední změna kvality: z jakého stupně a kdy [ms]. */
  private switched: { from: number; at: number } | null = null;

  constructor(private readonly renderer: WebGLRenderer, private readonly world: World, private readonly camera: PerspectiveCamera) {
    const gl = renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    this.multisample = !JAMS.test(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '');
    this.composer = new EffectComposer(renderer, new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 }));
    this.composer.addPass(new RenderPass(world.scene, camera));
    this.composer.addPass(this.bloom);
    const { output } = this;
    output.material.fragmentShader = output.material.fragmentShader
      .replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse;\nuniform sampler2D glow;')
      .replace('// tone mapping', 'gl_FragColor.rgb = (gl_FragColor.rgb + texture2D(glow, vUv).rgb) * vec3(0.96, 1.0, 1.09);')
      .replace(/#endif\s*\}\s*$/, `#endif\n${DEVELOP}\n}`);
    this.composer.addPass(output);
    // jinak si dva velké obrazy po každém snímku vymění místo a oba zabírají paměť, i když se kreslí jen do jednoho
    output.needsSwap = false;
    this.apply();
    this.resize();
  }

  /** Šetří se, protože zařízení nestíhá. */
  get thrifty(): boolean {
    return !!LEVELS[this.level].thrifty;
  }

  /** Stupeň kvality a jeho poslední změna, pro hlášení o pádu grafiky. */
  get status(): string {
    const { level, switched } = this;
    return `kvalita ${level}${switched ? ` (z ${switched.from} před ${ago(switched.at)})` : ''}`;
  }

  private apply(): void {
    const { plain } = LEVELS[this.level];
    this.renderer.shadowMap.autoUpdate = !this.thrifty;
    this.bloom.enabled = !plain;
    // bez záře se čte prázdná textura
    this.output.material.uniforms.glow = { value: plain ? null : this.bloom.texture };
    const samples = plain || !this.multisample ? 0 : 4;
    this.world.floor.samples = samples;
    // odraz bez obsahu se musí hned překreslit
    this.mirroredFrom.setScalar(Infinity);
    for (const target of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      if (target.samples === samples) continue;
      target.samples = samples;
      target.dispose();
    }
  }

  /** Po pádu grafiky přejde na úsporný stupeň; lepší zkusí až po novém načtení stránky. */
  retreat(): void {
    this.crashed = true;
    this.postponed.length = 0;
    this.changing = this.trying = false;
    this.jerksBefore = 0;
    this.best = Math.max(this.best, SAFE);
    if (this.level < SAFE) this.switched = { from: this.level, at: performance.now() };
    this.level = Math.max(this.level, SAFE);
    save(LEVEL_KEY, String(this.level));
    this.apply();
    this.resize();
  }

  resize(): void {
    const ratio = Math.min(devicePixelRatio, isPhone ? 1.75 : 2) * LEVELS[this.level].scale;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(innerWidth, innerHeight);
    const mirror = ratio * (isPhone ? 0.4 : 0.75);
    this.world.floor.resize(innerWidth * mirror, innerHeight * mirror);
    // odraz v nové velikosti je prázdný, musí se hned překreslit
    this.mirroredFrom.setScalar(Infinity);
  }

  /** Odloží práci, která na chvíli zastaví obraz (nahrání textury, změna rozlišení), na dobu mimo hod. */
  postpone(task: () => void): void {
    if (!this.crashed) this.postponed.push(task);
  }

  /** Provede jednu odloženou práci; volá se v menu a při zatmění mezi hody. */
  catchUp(): void {
    this.postponed.shift()?.();
  }

  render(dt: number): void {
    const { thrifty, camera, renderer } = this;
    this.odd = !this.odd;
    this.world.cull(camera);
    // po střihu by v podlaze zůstal odraz z původního místa kamery
    if (!thrifty || this.odd || camera.position.distanceTo(this.mirroredFrom) > 0.3) {
      this.world.floor.reflect(renderer, this.world.scene, camera);
      this.mirroredFrom.copy(camera.position);
    }
    if (thrifty) renderer.shadowMap.needsUpdate = !this.odd;
    this.composer.render(dt);
    // návrat z jiné karty není pomalý snímek
    this.measure(Math.min(dt, 0.5));
  }

  /** Sleduje plynulost a podle ní volí stupeň kvality. */
  private measure(dt: number): void {
    this.smooth = dt < 1 / 50 ? this.smooth + dt : Math.max(0, this.smooth - 10 * dt);
    if (this.smooth > 3 && this.level === 0) {
      this.onSmooth?.();
      this.onSmooth = null;
    }
    if (dt > 1 / 45) {
      this.slow += dt;
      this.slowFrames++;
    } else if ((this.slow -= dt) < 0) {
      this.slow = this.slowFrames = 0;
    }
    if (dt > 1 / 45) this.missed++;
    if ((this.second += dt) > 1) {
      this.jerks += (this.missed - this.jerks) * (this.choppy ? 0.3 : 1);
      this.choppy = this.missed >= CHOPPY ? this.choppy + 1 : Math.max(0, this.choppy - 1);
      this.second = this.missed = 0;
    }
    // chvíle klidu znamená, že ubrání pomohlo; další škubání se posuzuje znovu
    if (this.smooth > 3) this.jerksBefore = 0;
    if (this.changing || this.locked) return;
    if (this.slow > 2) this.lower(this.slow / this.slowFrames);
    else if (this.choppy >= PATIENCE && !this.stubborn) this.unhitch();
    else if (this.smooth > RETRY) {
      this.smooth = 0;
      this.trying = false;
      save(LEVEL_KEY, String(this.level));
      if (this.level > this.best) {
        this.trying = true;
        this.change(this.level - 1);
      } else {
        this.pace = 0;
      }
    }
  }

  /** Ubere kvalitu; čím delší je průměrný snímek `pace` [s], tím víc najednou. */
  private lower(pace: number): void {
    const last = LEVELS.length - 1;
    this.jerksBefore = 0;
    if (this.level < last) {
      this.pace ||= pace;
      this.settle(Math.min(last, this.level + (pace > 0.04 ? 3 : pace > 0.03 ? 2 : 1)));
    } else if (this.pace && pace > 0.9 * this.pace) {
      // ubírání nepomohlo: snímky omezuje úsporný režim telefonu nebo procesor, kvalita se proto vrátí
      this.locked = true;
      const level = Math.max(1, this.best);
      save(LEVEL_KEY, String(level));
      this.change(level);
    }
  }

  /** Obraz škube, i když je průměr v pořádku: ubírá po stupni, a když nepomohou ani dva, vrátí se a dál to nezkouší. */
  private unhitch(): void {
    const last = LEVELS.length - 1;
    if (!this.jerksBefore) {
      this.choppyLevel = this.level;
      this.jerksBefore = this.jerks;
    }
    if (this.level >= Math.min(this.choppyLevel + 2, last) && this.jerks > 0.8 * this.jerksBefore) {
      this.stubborn = true;
      if (this.level > this.choppyLevel) this.settle(this.choppyLevel);
    } else if (this.level < last) this.settle(this.level + 1);
  }

  /** Přejde na jiný stupeň; ten lepší, který právě zkoušel, už zkoušet nebude. */
  private settle(level: number): void {
    if (this.trying) this.best = this.level + 1;
    this.trying = false;
    save(LEVEL_KEY, String(level));
    this.change(level);
  }

  /** Změna na chvíli zastaví obraz, proto počká na dobu mimo hod; má přednost před texturami. */
  private change(level: number): void {
    this.changing = true;
    this.postponed.unshift(() => {
      const { scale } = LEVELS[this.level];
      this.switched = { from: this.level, at: performance.now() };
      this.level = level;
      this.apply();
      if (LEVELS[level].scale !== scale) this.resize();
      // staré plochy se uvolní dřív, než vzniknou nové; na obojí nemusí mít slabý telefon paměť
      this.renderer.getContext().finish();
      this.changing = false;
      this.smooth = 0;
      this.slow = this.slowFrames = 0;
      this.second = this.missed = this.choppy = 0;
    });
  }
}

let twineNormals: Texture | null = null;
/** Provázky síťky vykreslené jako válečky mezi uzly simulace. */
export class NetView {
  readonly mesh: InstancedMesh;
  /** Uzly, ve kterých se provázky vážou. */
  private readonly knots: InstancedMesh;
  private readonly m = new Matrix4();
  private readonly mid = new Vector3();
  private readonly dir = new Vector3();
  private readonly up = new Vector3(0, 1, 0);
  private readonly q = new Quaternion();
  private readonly s = new Vector3();

  constructor() {
    const count = (NET.radii.length - 1) * NET.strings * 2;
    twineNormals ??= twine();
    const material = new MeshStandardMaterial({ color: '#eceae2', roughness: 0.9, normalMap: twineNormals });
    this.mesh = new InstancedMesh(new CylinderGeometry(NET.twine * 1.3, NET.twine * 1.3, 1, 6, 1, true), material, count);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.knots = new InstancedMesh(new SphereGeometry(NET.twine * 2.1, 6, 4), material, NET.radii.length * NET.strings);
    this.knots.frustumCulled = false;
    this.mesh.add(this.knots);
  }

  update(net: Pick<Net, 'pos' | 'links'>): void {
    const { pos } = net;
    net.links.forEach((l, i) => {
      const a = pos[l.a];
      const b = pos[l.b];
      this.dir.subVectors(b, a);
      const length = this.dir.length();
      this.q.setFromUnitVectors(this.up, this.dir.divideScalar(length));
      this.mid.addVectors(a, b).multiplyScalar(0.5);
      this.mesh.setMatrixAt(i, this.m.compose(this.mid, this.q, this.s.set(1, length, 1)));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.q.identity();
    pos.forEach((p, i) => this.knots.setMatrixAt(i, this.m.compose(p, this.q, this.s.setScalar(1))));
    this.knots.instanceMatrix.needsUpdate = true;
  }
}

interface Shot {
  at: [number, number, number];
  look: [number, number, number];
  fov: number;
}
interface Framing {
  /** Záběr před hodem a po vypuštění míče: na šířku a na výšku. */
  landscape: [Shot, Shot];
  portrait: [Shot, Shot];
  /** Záběry pro leváky s ukazatelem tahu vlevo; bez nich se záběr jen zrcadlí na druhou stranu haly. */
  lefty?: { landscape: [Shot, Shot]; portrait: [Shot, Shot] };
}
interface CameraView extends Framing {
  label: string;
  /** Jak silně pohled sleduje letící míč. */
  track: number;
  /** Poloha do strany se počítá od hráče, ne od osy koše; každý stojí trochu jinde. */
  follows?: boolean;
  /** Záběry pro střelbu trojek, aby v nich byl hráč i vzdálenější koš. */
  three: Framing;
}
const mirror = ({ at, look, fov }: Shot): Shot => ({ at: [-at[0], at[1], at[2]], look: [-look[0], look[1], look[2]], fov });
export const CAMERA_VIEWS = {
  behind: {
    label: 'Za hráčem',
    landscape: [{ at: [1.15, 1.7, 9.2], look: [0.1, 1.95, 0], fov: 54 }, { at: [0.95, 1.95, 7.7], look: [0, 2.5, 0], fov: 42 }],
    portrait: [{ at: [0.75, 1.85, 8.8], look: [0.02, 2, 0], fov: 62 }, { at: [0.6, 2, 7.6], look: [0, 2.5, 0], fov: 48 }],
    three: {
      landscape: [{ at: [1.15, 1.7, 11.73], look: [0.1, 1.95, 0], fov: 50 }, { at: [0.95, 1.95, 10.23], look: [0, 2.5, 0], fov: 40 }],
      portrait: [{ at: [0.75, 1.85, 11.33], look: [0.02, 2, 0], fov: 58 }, { at: [0.6, 2, 10.13], look: [0, 2.5, 0], fov: 45 }],
    },
    track: 0.3,
  },
  shoulder: {
    label: 'Přes rameno',
    follows: true,
    landscape: [{ at: [0.5, 2.1, 6.6], look: [0, 2.25, 0], fov: 50 }, { at: [0.5, 2.15, 6.5], look: [0, 2.4, 0], fov: 42 }],
    portrait: [{ at: [0.5, 2.05, 6.85], look: [0.05, 2.25, 0], fov: 60 }, { at: [0.5, 2.15, 6.75], look: [0.05, 2.4, 0], fov: 52 }],
    three: {
      landscape: [{ at: [0.5, 2.1, 9.13], look: [0, 2.25, 0], fov: 48 }, { at: [0.5, 2.15, 9.03], look: [0, 2.4, 0], fov: 40 }],
      portrait: [{ at: [0.5, 2.05, 9.38], look: [0.05, 2.25, 0], fov: 57 }, { at: [0.5, 2.15, 9.28], look: [0.05, 2.4, 0], fov: 49 }],
    },
    track: 0.3,
  },
  tribune: {
    label: 'Z tribuny',
    landscape: [{ at: [8.9, 3.3, 4.6], look: [0, 2.1, 2.1], fov: 40 }, { at: [8.6, 3.3, 3.6], look: [0, 2.4, 1.7], fov: 36 }],
    portrait: [{ at: [10.6, 4, 4], look: [0, 2, 1], fov: 78 }, { at: [10.4, 4, 3.8], look: [0, 2.3, 1], fov: 74 }],
    lefty: {
      landscape: [{ at: [8.9, 3.3, 7], look: [0, 2.1, 3], fov: 44 }, { at: [8.6, 3.3, 6.4], look: [0, 2.4, 2.4], fov: 41 }],
      portrait: [{ at: [8.9, 3.6, 8.7], look: [0, 2.1, 3.7], fov: 72 }, { at: [8.8, 3.6, 8.5], look: [0, 2.4, 3.3], fov: 70 }],
    },
    three: {
      landscape: [{ at: [8.9, 3.3, 5.9], look: [0, 2.1, 2.6], fov: 48 }, { at: [8.6, 3.3, 5.2], look: [0, 2.5, 2.2], fov: 46 }],
      portrait: [{ at: [8.9, 3.6, 9], look: [0, 2.1, 2], fov: 95 }, { at: [8.8, 3.6, 8.8], look: [0, 2.5, 2], fov: 95 }],
      lefty: {
        landscape: [{ at: [8.9, 3.3, 9], look: [0, 2.1, 4.7], fov: 44 }, { at: [8.6, 3.3, 8.4], look: [0, 2.5, 4], fov: 42 }],
        portrait: [{ at: [8.9, 3.6, 14.5], look: [0, 2.1, 6.2], fov: 72 }, { at: [8.8, 3.6, 14.2], look: [0, 2.5, 6], fov: 71 }],
      },
    },
    track: 0.15,
  },
  bench: {
    label: 'Od lavičky',
    landscape: [{ at: [-7.3, 2.1, 6.6], look: [1.2, 2.1, 2.2], fov: 50 }, { at: [-7, 2.2, 5.8], look: [0.6, 2.3, 1.5], fov: 44 }],
    portrait: [{ at: [-6.9, 2.4, 8.5], look: [-0.23, 2.1, 4.08], fov: 76 }, { at: [-6.8, 2.4, 8.3], look: [-0.5, 2.4, 3.7], fov: 74 }],
    lefty: {
      landscape: [{ at: [-7.3, 2.1, 6.6], look: [0, 2.1, 1.2], fov: 50 }, { at: [-7, 2.2, 5.8], look: [0, 2.3, 0.8], fov: 46 }],
      portrait: [{ at: [-6.9, 2.4, 8.5], look: [0, 2.1, 1], fov: 76 }, { at: [-6.8, 2.4, 8.3], look: [0, 2.4, 0.9], fov: 76 }],
    },
    three: {
      landscape: [{ at: [-7.3, 2.1, 7.4], look: [1.2, 2.1, 3.7], fov: 56 }, { at: [-7, 2.2, 7.2], look: [0.6, 2.4, 3.9], fov: 52 }],
      portrait: [{ at: [-6.9, 2.4, 14], look: [0, 2.1, 6.3], fov: 72 }, { at: [-6.8, 2.4, 13.8], look: [0, 2.4, 5.9], fov: 70 }],
      lefty: {
        landscape: [{ at: [-7.3, 2.1, 7.4], look: [0, 2.1, 1.8], fov: 56 }, { at: [-7, 2.2, 7.2], look: [0, 2.4, 1.6], fov: 54 }],
        portrait: [{ at: [-6.9, 2.4, 14], look: [0, 2.1, 1.5], fov: 72 }, { at: [-6.8, 2.4, 13.8], look: [0, 2.4, 1.3], fov: 70 }],
      },
    },
    track: 0.15,
  },
  hoop: {
    label: 'Od koše',
    landscape: [{ at: [-2.1, 3.7, -2.3], look: [0.4, 2, 3.2], fov: 56 }, { at: [-1.9, 3.7, -2], look: [0.2, 2.7, 1.6], fov: 52 }],
    portrait: [{ at: [-1.4, 4.5, -2.5], look: [-0.15, 2, 3], fov: 80 }, { at: [-1.4, 4.4, -2.2], look: [-0.25, 2.7, 1.2], fov: 75 }],
    three: {
      landscape: [{ at: [-2.1, 3.7, -2.3], look: [0.4, 2, 4.7], fov: 50 }, { at: [-1.9, 3.7, -2], look: [0.2, 2.7, 3.1], fov: 50 }],
      portrait: [{ at: [-1.3, 4.5, -2.5], look: [-0.1, 2, 4.5], fov: 84 }, { at: [-1.3, 4.4, -2.2], look: [-0.1, 2.7, 2.7], fov: 83 }],
    },
    track: 0.25,
  },
} satisfies Record<string, CameraView>;
export type CameraName = keyof typeof CAMERA_VIEWS;

/** Obdélník na podélné stěně, s `facing: '+z'` čelem ke hráči: střed a rozměr. */
interface Mounted {
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  facing?: string;
}

/** Než hráč nakopne míč, zvolený pohled se o kousek zúží a natočí k němu. */
const KICK_ZOOM = 0.86;
const KICKER = new Vector3(-0.17, 1, 4.2);
const THREE_DEPTH = SPOTS.three.depth;

/** Kamera zvoleného pohledu; po vypuštění se přiblíží ke koši a sleduje míč. */
export class CameraRig {
  readonly camera = new PerspectiveCamera(45, 1, 0.1, 60);
  private readonly look = new Vector3();
  private readonly goalLook = new Vector3();
  private readonly goal = new Vector3();
  private name: CameraName = 'behind';
  /** Míč se nakopává. */
  kicking = false;
  /** Střílí se trojky. */
  three = false;
  /** Ukazatel tahu je vlevo. */
  lefty = false;
  /** Kde stojí hráč. */
  player: { readonly side: number } = { side: 0 };
  /** Předmět na zdi za tribunou, na který kamera najela. */
  private subject: Mounted | null = null;

  private get depth(): number {
    return this.three ? THREE_DEPTH : 0;
  }

  setView(name: CameraName): void {
    this.name = name;
    this.reset();
  }

  /** Záběr zpomaleného koše. */
  replay(replay: Replay): void {
    const portrait = this.camera.aspect < 1;
    replay.camera(this.camera.position, this.look, portrait);
    this.camera.fov = portrait ? 68 : 46;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.look);
  }

  /** Je bod obrazovky [px] na předmětu? */
  hits(subject: Mounted, at: { x: number; y: number }): boolean {
    const rect = this.rect(subject);
    if (!rect) return false;
    const { left, top, width, height } = rect;
    // i vzdálený předmět musí jít pohodlně trefit prstem
    const reach = (size: number) => Math.max(size / 2 + 6, 22);
    return Math.abs(at.x - left - width / 2) < reach(width) && Math.abs(at.y - top - height / 2) < reach(height);
  }

  /** Kde na obrazovce je bod haly [px]; null, když je za kamerou. */
  screen(point: Vector3): { x: number; y: number } | null {
    const { x, y, z } = point.clone().project(this.camera);
    return z > 1 ? null : { x: ((x + 1) / 2) * innerWidth, y: ((1 - y) / 2) * innerHeight };
  }

  /** Obrys předmětu na obrazovce [px]; null, když je za kamerou. */
  rect({ x, y, z, width, height, facing }: Mounted): { left: number; top: number; width: number; height: number } | null {
    const [a, b] = [-0.5, 0.5].map((e) => (facing === '+z' ? new Vector3(x + e * width, y + e * height, z) : new Vector3(x, y + e * height, z + e * width)).project(this.camera));
    if (a.z > 1 || b.z > 1) return null;
    const [left, right] = [a.x, b.x].map((v) => ((v + 1) / 2) * innerWidth).sort((p, q) => p - q);
    const [top, bottom] = [a.y, b.y].map((v) => ((1 - v) / 2) * innerHeight).sort((p, q) => p - q);
    return { left, top, width: right - left, height: bottom - top };
  }

  /** Najede zblízka na předmět na pravé stěně, s null se vrátí ke hře. */
  closeUp(subject: Mounted | null): void {
    this.subject = subject;
  }

  /** Kamera míří kolmo na předmět, který zabírá většinu obrazu. */
  private frame({ x, y, z, width, height }: Mounted): Shot {
    const fov = 45;
    const size = Math.max(height / 0.7, width / 0.85 / this.camera.aspect);
    return { at: [x - size / (2 * Math.tan((fov * Math.PI) / 360)), y, z], look: [x, y, z], fov };
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / height;
    this.reset();
  }

  private get shots(): [Shot, Shot] {
    const chosen: CameraView = CAMERA_VIEWS[this.name];
    const view = this.three ? chosen.three : chosen;
    const format = this.camera.aspect < 1 ? 'portrait' : 'landscape';
    const shots = this.lefty ? view.lefty?.[format] ?? view[format].map(mirror) : view[format];
    return (chosen.follows ? shots.map((s) => ({ ...s, at: [s.at[0] + this.player.side, s.at[1], s.at[2]] })) : shots) as [Shot, Shot];
  }

  reset(): void {
    const [home] = this.shots;
    this.camera.position.set(...home.at);
    this.camera.fov = home.fov;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.look.set(...home.look));
  }

  update(dt: number, followedBall: Vector3 | null): void {
    const { camera } = this;
    const shot = this.subject ? this.frame(this.subject) : this.shots[followedBall ? 1 : 0];
    // přes rameno je hráč tak blízko, že by ho přiblížení vytlačilo z obrazu
    const closer = this.kicking && !followedBall && this.name !== 'shoulder';
    this.goalLook.set(...shot.look);
    if (closer) this.goalLook.lerp(this.goal.copy(KICKER).setZ(KICKER.z + this.depth), 0.2);
    if (followedBall) this.goalLook.lerp(followedBall, CAMERA_VIEWS[this.name].track);
    // za nakopnutým míčem, který proletí zpátky kolem kamery, se neotáčí
    if (this.kicking) this.goalLook.z = Math.min(this.goalLook.z, 5 + this.depth);
    const ease = 1 - Math.exp((this.subject ? -3.5 : -1.4) * dt);
    camera.position.lerp(this.goal.set(...shot.at), ease);
    camera.fov += (shot.fov * (closer ? KICK_ZOOM : 1) - camera.fov) * ease;
    camera.updateProjectionMatrix();
    this.look.lerp(this.goalLook, 1 - Math.exp((this.subject ? -5 : -2.5) * dt));
    camera.lookAt(this.look);
  }
}
