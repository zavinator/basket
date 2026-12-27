import {
  Bone, Group, LoadingManager, type Object3D, Quaternion, SkinnedMesh, SRGBColorSpace, TextureLoader, Vector3, type MeshStandardMaterial, type Texture,
} from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { RELEASE } from './input';
import { JUMP, jumpHeight, jumpPose, jumpVelocity } from './jump';
import { KICK_DROP, KICK_END, KICK_FROM, KICK_HIT, KICK_READY, kickBall, kickPose } from './kick';
import { Wardrobe, type LookName } from './looks';
import { moveAt, moveLength, type Arm, type Move } from './moves';
import { BALL } from './physics/constants';
import { launchVelocity, type Launch } from './physics/simulation';
import { track } from './progress';
import { assetUrl, fetchAsset } from './scene';
import { playerMaterial } from './skin';
import { basis, JointHelper, Limb, rotateWorld, setWorldQuat, worldPos, worldQuat } from './skeleton';
import { flick, hand, hurried, jumper, STYLES, type Body, type Style } from './styles';

/** Střelec stojí těsně za čárou, vlevo od osy, aby střílející rameno mířilo na koš; do strany podle svého stylu. */
const STAND = new Vector3(STYLES.cepa.stand, 0, 4.48);
/** Kop je rozvržený na postoj dál od osy; hráč k němu krokem uhne a zase se vrátí. */
const KICK_STAND = -0.17;
const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

// Trvání prvních tří fází určuje styl hráče.
// Fáze pohybu: 0 postoj, 1 podřep, 2 míč nad čelem, 3 vypuštění, 4 doznění, 5 spuštěné ruce, 6 ruce připravené chytit míč
const STAGE = { idle: 0, dip: 1, set: 2, release: 3, follow: 4, relaxed: 5, ready: 6 };
const DURATION = { follow: 0.16, hold: 0.6, relax: 0.8, ready: 0.75 };

// pokles boků [m], zvednutí pat [rad], předklon [rad], záklon hlavy [rad], zvednutí ramene [rad]
const BODY: Body[] = [
  { crouch: 0.03, heel: 0, lean: 0.06, head: 0.28, shoulder: 0 },
  { crouch: 0.15, heel: 0.02, lean: 0.2, head: 0.42, shoulder: 0 },
  { crouch: 0.12, heel: 0.12, lean: 0.1, head: 0.36, shoulder: 0.12 },
  { crouch: 0.005, heel: 0.55, lean: 0.03, head: 0.3, shoulder: 0.32 },
  { crouch: 0.005, heel: 0.5, lean: 0.05, head: 0.3, shoulder: 0.32 },
  { crouch: 0.02, heel: 0, lean: 0.03, head: 0.26, shoulder: 0 },
];

BODY.push(BODY[STAGE.idle]);
/** Po výponu střelec dopadne na celá chodidla, zatímco ruka ještě doznívá. */
const LANDED: Body = { crouch: 0.05, heel: 0, lean: 0.06, head: 0.32, shoulder: 0.24 };
const LANDING = 0.4;
/** Jak dlouho po koši nechá při gestu `follow` ruku nahoře [s]. */
const SAVOR = 0.75;
/** Kdy po doznění začne klesat druhá ruka a jak dlouho jí to trvá [s]. */
const HELPER_DOWN = [0.02, 0.95];

/** O kolik míč uhne, než za ním kromě očí pohne i hlavou: do strany a nahoru nebo dolů [rad]. */
const EYES = { side: 0.12, up: 0.18 };
const beyond = (angle: number, reach: number) => Math.sign(angle) * Math.max(0, Math.abs(angle) - reach);
/** Bližší míč se při sledování nahoru a dolů bere, jako by byl takhle daleko [m]. */
const NEAR = 2;
/** Svižnost otáčení a kývání hlavy [1/s]. */
const TURN_PACE = 6;
const NOD_PACE = 4;

// v podřepu je předloktí ještě vodorovně; s prsty nahoru by se zápěstí zlomilo
const RIGHT_HAND = [
  hand(v(-0.85, 0.2, -0.45), v(-0.2, 0.35, -0.9)),
  hand(v(-0.6, -0.3, -0.75), v(-0.2, 0.4, -0.88)),
  flick(-52),
  flick(8),
  flick(95),
  hand(v(-0.9, 0, 0.45), v(-0.1, -1, -0.3)),
];
const LEFT_HAND = [
  hand(v(0.9, 0.2, -0.35), v(0.2, 0.35, -0.9)),
  hand(v(0.95, 0, -0.3), v(0.15, 0.3, -0.95)),
  hand(v(1, 0, -0.1), v(0, 0.9, -0.4)),
  hand(v(1, -0.05, 0), v(0, 0.95, -0.3)),
  hand(v(1, -0.1, 0), v(0, 0.95, -0.35)),
  hand(v(0.95, 0, 0.3), v(0.1, -1, -0.22)),
];
/** Ohnutí prstů [rad na článek]. */
const RIGHT_CURL = [0.22, 0.2, 0.2, 0.1, 0.22, 0.36];
const LEFT_CURL = [0.22, 0.2, 0.18, 0.14, 0.12, 0.3];

for (const poses of [RIGHT_HAND, LEFT_HAND]) poses.push(poses[STAGE.idle]);
for (const curls of [RIGHT_CURL, LEFT_CURL]) curls.push(curls[STAGE.idle]);
/** O kolik ruce cestou k míči vyjdou naproti a od sebe, než se kolem něj zavřou [m]. */
const REACH = v(0.055, 0.035, -0.045);

/** Míč v rukou v základním postoji; sem se také vrací. */
const BALL_IDLE = v(-0.06, 1.13, 4.13);

/** Zasalutování dresu: začátek a konec jednotlivých částí [s]. Otočka tam a zpět, míč do podpaží a zpět, ruka k čelu a dolů. */
const SALUTE = { turn: [0, 1.3], tuck: [0.35, 1.2], raise: [1.25, 1.65], lower: [3, 3.4], untuck: [3.5, 4.3], back: [3.3, 4.6] };
/** Část otočky, ve které vykročí noha na straně otáčení, a kdy se k ní přisune druhá. */
const STEPS = [[0.05, 0.5], [0.48, 0.95]];
/** Míč v levém podpaží a bod, kudy ho tam ruka obloukem přenese. */
const BALL_TUCKED = v(-0.405, 1.13, 4.46);
const BALL_AROUND = v(-0.43, 1.12, 4.12);
const TUCK_HAND = hand(v(0.72, 0.6, 0.35), v(0.3, 0.1, -0.95));
const SALUTE_HAND = hand(v(-0.35, -0.44, -0.82), v(-0.78, 0.62, 0));

/** Před výkopem drží míč jako brankář: ze stran a zespodu, dlaněmi k sobě a prsty dopředu. */
const KICK_HANDS = [-1, 1].map((x) => hand(v(x * 0.78, 0.6, -0.18), v(x * 0.12, 0.1, -1)));

/** Kudy se dlaně po hodu otáčejí dolů: prsty jdou s předloktím dopředu, jinak by se zápěstí zlomilo. */
const LOWERING = [hand(v(-0.4, -0.5, -0.8), v(-0.1, 0.9, -0.5)), hand(v(0.8, -0.4, -0.45), v(0.1, 0.8, -0.6))];
const PALM_GAP = BALL.radius + 0.022;
const PALM_LENGTH = 0.085;
/** Temeno v souřadnicích kosti hlavy [cm]. */
const CROWN = v(24, 0, 0);
/** Číslo na zádech v souřadnicích kosti hrudníku [cm]. */
const NUMBER = v(-11, -8.4, 0);
/** Střed lebky ve stejných souřadnicích a její poloměr [m]. */
const SKULL = v(8, 2, 0);
const SKULL_RADIUS = 0.1;

const smooth = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Kolik z úseku `span` už uplynulo (0 až 1, s plynulým začátkem i koncem). */
const during = (time: number, [from, to]: number[]) => smooth(clamp((time - from) / (to - from), 0, 1));
/** Podíl `part` časového úseku `span`. */
const within = ([a, b]: number[], [from, to]: number[]) => [lerp(a, b, from), lerp(a, b, to)];
const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x));

/** Hodnota na cestě z `a` přes `b` do `c`, která v `b` nezastaví ani nepřestřelí; `second` je druhá část cesty. */
function through(a: number, b: number, c: number, second: boolean, t: number, toSet: number, push: number): number {
  const [before, after] = [(b - a) / toSet, (c - b) / push];
  const slope = before * after > 0 ? (2 * before * after) / (before + after) : 0;
  const [p, q, time] = second ? [b, c, push] : [a, b, toSet];
  return lerp(p, q, smooth(t)) + slope * time * (second ? t * (1 - t) ** 2 : -t * t * (1 - t));
}

function hermite(p0: Vector3, v0: Vector3, p1: Vector3, v1: Vector3, time: number, t: number): Vector3 {
  const s = t * t;
  const c = s * t;
  return p0.clone().multiplyScalar(2 * c - 3 * s + 1)
    .addScaledVector(v0, (c - 2 * s + t) * time)
    .addScaledVector(p1, -2 * c + 3 * s)
    .addScaledVector(v1, (c - s) * time);
}

/** Odtažení palce, když dlaň leží na míči [rad]; jinak by byl uvnitř míče. */
const THUMB = 0.6;

class Hand {
  readonly limb: Limb;
  private readonly offset: Quaternion;
  private readonly thumb: { bone: Bone; bind: Quaternion; out: Vector3 };
  private readonly fingers: { bone: Bone; bind: Quaternion; axis: Vector3; fan: Vector3 | null }[] = [];

  constructor(bones: Map<string, Bone>, side: 'L' | 'R') {
    const get = (name: string) => bones.get(`Bip01_${side}_${name}`)!;
    this.limb = new Limb(get('UpperArm'), get('Forearm'), get('Hand'));
    const wrist = worldPos(get('Hand'));
    const fingers = worldPos(get('Finger2')).sub(wrist);
    const thumbSide = worldPos(get('Finger1')).sub(worldPos(get('Finger4')));
    const palm = new Vector3().crossVectors(thumbSide, fingers).multiplyScalar(side === 'R' ? 1 : -1);
    this.offset = basis(palm, fingers).invert().multiply(worldQuat(get('Hand')));
    const curlAxis = new Vector3().crossVectors(fingers, palm).normalize();
    const thumb = get('Finger0');
    const out = fingers.clone().normalize().multiplyScalar(side === 'R' ? 1 : -1).applyQuaternion(worldQuat(thumb.parent!).invert());
    this.thumb = { bone: thumb, bind: thumb.quaternion.clone(), out };
    for (const f of [1, 2, 3, 4]) {
      for (const joint of ['', '1', '2']) {
        const bone = get(`Finger${f}${joint}`);
        const axis = curlAxis.clone().applyQuaternion(worldQuat(bone.parent!).invert());
        // u kořene jde prst i do strany, ukazovák na jednu a malík na druhou
        const fan = joint ? null : palm.clone().normalize().multiplyScalar((side === 'R' ? 1 : -1) * (f - 2.4)).applyQuaternion(worldQuat(bone.parent!).invert());
        this.fingers.push({ bone, bind: bone.quaternion.clone(), axis, fan });
      }
    }
  }

  /** Délka natažené paže [m]. */
  get length(): number {
    return this.limb.length;
  }

  /** `fan` je roztažení prstů od sebe [rad mezi sousedními], `grip` jak moc dlaň leží na míči (0 až 1). */
  pose(wrist: Vector3, orientation: Quaternion, pole: Vector3, curl: number, fan: number, grip: number): void {
    const q = new Quaternion();
    const { thumb } = this;
    thumb.bone.quaternion.copy(q.setFromAxisAngle(thumb.out, THUMB * grip)).multiply(thumb.bind);
    for (const f of this.fingers) {
      f.bone.quaternion.copy(q.setFromAxisAngle(f.axis, curl)).multiply(f.bind);
      if (f.fan && fan) f.bone.quaternion.premultiply(q.setFromAxisAngle(f.fan.clone().normalize(), f.fan.length() * fan));
    }
    this.limb.solve(wrist, pole, orientation.clone().multiply(this.offset), 0.6);
  }
}

/** Zrcadlový obraz podle roviny x = 0; dlaň zůstane dlaní. */
const flipped = (p: Vector3) => v(-p.x, p.y, p.z);
const flippedHand = (q: Quaternion) => basis(flipped(v(1, 0, 0).applyQuaternion(q)), flipped(v(0, 1, 0).applyQuaternion(q)));

/** Poloha zápěstí, při které dlaň leží na míči. */
function wristOnBall(ball: Vector3, orientation: Quaternion): Vector3 {
  const palm = new Vector3(1, 0, 0).applyQuaternion(orientation);
  const fingers = new Vector3(0, 1, 0).applyQuaternion(orientation);
  return ball.clone().addScaledVector(palm, -PALM_GAP).addScaledVector(fingers, -PALM_LENGTH);
}

export class Shooter {
  readonly root = new Group();
  /** Míč v rukou (platí, dokud ho střelec nevypustí). */
  readonly ballPos = BALL_IDLE.clone();
  /** Totéž v souřadnicích hráče na čáře trestného hodu, ve kterých se počítá celá póza. */
  private readonly ball = BALL_IDLE.clone();
  /** O kolik dál od koše hráč stojí [m]. */
  private depth = 0;
  readonly ballQuat = new Quaternion();
  holding = true;
  /** Natočení míče v rukou před hodem. */
  private readonly grip = new Quaternion();
  /** Čas od chycení míče [s]; ruce se při něm krátce pohoupnou k tělu. */
  private caught = Infinity;

  /** Míč, který střelec sleduje očima; null, když míří na koš. */
  watched: Vector3 | null = null;
  /** Za jak dlouho přihraný míč doletí do rukou [s]; null, když neletí. */
  incoming: number | null = null;
  /** Jak moc má při volání otevřená ústa 0–1. */
  mouth = 0;
  /** Pootočení hlavy za míčem: do strany a nahoru [rad] a rychlost toho pohybu [rad/s]. */
  private readonly gaze = { yaw: 0, pitch: 0, yawSpeed: 0, pitchSpeed: 0 };

  /** Čas od začátku salutování [s] a směr, kam se při něm střelec otočí [rad]; null, když nesalutuje. */
  private salute: { time: number; yaw: number } | null = null;

  /** Gesto po hodu a čas od jeho začátku [s]. */
  private move: { name: Move; time: number } | null = null;
  /** Jak moc gesto ještě smí ovládat tělo; před přihrávkou zmizí. */
  private free = 1;

  /** Čas od doražení do podřepu [s]. */
  private low = Infinity;

  /** Čas od začátku nakopnutí [s]; null, když se nekope. */
  private kick: number | null = null;
  /** Kam pohyb právě směřuje: do předpažení, do konce, nebo zpátky do postoje. */
  private kickGoal = 0;
  /** Skutečný stav hráče po dobu zpomaleného záběru kopu. */
  private present: { kick: number | null; stage: number; holding: boolean } | null = null;

  /** Čas od stisku při střele z výskoku [s]; null, když hráč neskáče. */
  private jump: number | null = null;
  /** Hráč se teprve přikrčil a hod si rozmyslel. */
  private unjump = false;
  /** Zbývá do natažení paže, aby hod odešel přesně podle konce tahu, ne až podle snímku [s]. */
  private wait = 0;

  /** Hraje se na čas. */
  hurry = false;
  /** Střílející ruka zůstane po hodu nahoře; hráč si věří nebo si koš užívá. */
  savor = false;
  private look: LookName = 'cepa';
  private style: Style = STYLES.cepa;
  private stage = STAGE.idle;
  private target = STAGE.idle;
  private clock = 0;
  private time = 0;
  private launch: Launch | null = null;
  private readonly restPose: { bone: Bone; position: Vector3; quaternion: Quaternion }[] = [];
  private readonly bones = new Map<string, Bone>();
  private right!: Hand;
  private left!: Hand;
  private shoulders!: JointHelper[];
  /** Převod natočení kosti hlavy na natočení hlavy oproti přímému pohledu. */
  private headRest!: Quaternion;
  private legs!: { limb: Limb; toe: Bone; ankle: Vector3; pivot: Vector3; foot: Quaternion; toeQuat: Quaternion }[];

  /** Textury, které mají i jemnější verzi. */
  readonly textures = new Map<string, Texture>();
  private body!: MeshStandardMaterial;
  private wardrobe!: Wardrobe;

  async load(): Promise<void> {
    const loader = new TextureLoader();
    const load = async (name: string, srgb = false): Promise<Texture> => {
      const t = await track('Stahuji hráče', 100, loader.loadAsync(assetUrl(`player_${name}.webp`)));
      if (srgb) t.colorSpace = SRGBColorSpace;
      t.anisotropy = 8;
      this.textures.set(`player_${name}.webp`, t);
      return t;
    };
    const [data, bodyColor, bodyNormal, headColor, headNormal] = await Promise.all([
      track('Stahuji hráče', 540, fetchAsset(assetUrl('player.fbx'))),
      load('body_color', true), load('body_normal'), load('head_color', true), load('head_normal'), load('away_color', true),
    ]);
    // model odkazuje na původní textury TGA; nahrazují je naše, proto se nestahují
    const manager = new LoadingManager();
    manager.setURLModifier(() => 'data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=');
    const model = new FBXLoader(manager).parse(data, '');
    model.scale.setScalar(0.01);
    model.rotation.y = Math.PI;
    this.root.add(model);
    this.root.position.copy(STAND);
    const body = (this.body = playerMaterial(bodyColor, bodyNormal, 'body'));
    const head = playerMaterial(headColor, headNormal, 'head');
    const meshes: SkinnedMesh[] = [];
    model.traverse((o) => {
      if (o instanceof Bone) {
        this.bones.set(o.name, o);
        this.restPose.push({ bone: o, position: o.position.clone(), quaternion: o.quaternion.clone() });
      } else if (o instanceof SkinnedMesh) {
        o.material = [o.material].flat().map((m) => (m.name.includes('head') ? head : body));
        o.castShadow = o.receiveShadow = true;
        o.frustumCulled = false;
        meshes.push(o);
      }
    });
    model.children.filter((c) => c.type === 'AmbientLight').forEach((c) => c.removeFromParent());
    this.root.updateMatrixWorld(true);
    this.wardrobe = new Wardrobe(meshes[0], this.bone('Head'));

    this.shoulders = ['R', 'L'].map((side) => new JointHelper(this.bone(`${side}_UpperArm`), meshes));
    this.headRest = worldQuat(this.bone('Head')).invert();
    this.right = new Hand(this.bones, 'R');
    this.left = new Hand(this.bones, 'L');
    this.legs = (['R', 'L'] as const).map((side) => {
      const foot = this.bone(`${side}_Foot`);
      const toe = this.bone(`${side}_Toe0`);
      const forward = v(0, 0, side === 'R' ? -0.03 : 0.05);
      return {
        limb: new Limb(this.bone(`${side}_Thigh`), this.bone(`${side}_Calf`), foot),
        toe,
        ankle: worldPos(foot).add(forward),
        pivot: worldPos(toe).add(forward),
        foot: worldQuat(foot),
        toeQuat: worldQuat(toe),
      };
    });
    this.pose();
  }

  /** Domácí hrají v bílém dresu, hosté v tmavém. */
  dress(away: boolean): void {
    this.body.map = this.textures.get(`player_${away ? 'away' : 'body'}_color.webp`)!;
  }

  /** Hlava zvoleného hráče a jeho střela: vlasy, vousy, brýle. S `compile` se vymění, až budou přeložené shadery. */
  wear(look: LookName, compile?: (object: Object3D) => Promise<void>): Promise<void> {
    this.look = look;
    this.style = this.own;
    return this.wardrobe.wear(look, compile);
  }

  /** Připraví hlavu hráče, který teprve přijde na řadu. */
  expect(look: LookName, compile: (object: Object3D) => Promise<void>): Promise<void> {
    return this.wardrobe.prepare(look, compile);
  }

  /** Jak zvolený hráč střílí tam, kde právě stojí. */
  private get own(): Style {
    if (this.depth) return jumper(this.look);
    const style = STYLES[this.look];
    return this.hurry ? hurried(style) : style;
  }

  /** Jak daleko od osy koše stojí [m]. */
  get side(): number {
    return this.style.lefty ? -this.style.stand : this.style.stand;
  }

  private get stand(): Vector3 {
    return STAND.clone().setX(this.side);
  }

  /** Každá fáze podle stylu, jinak společná. */
  private at<T>(own: Record<number, T>, common: T[], stage: number): T {
    return own[stage] ?? common[stage];
  }

  /** Postaví hráče o `depth` dál od koše než na čáru trestného hodu. */
  place(depth: number): void {
    this.depth = depth;
    this.style = this.own;
    this.pose();
  }

  /** Kde hráč drží míč v základním postoji; sem se mu vrací. */
  get hands(): Vector3 {
    return (this.style.lefty ? flipped(this.idle) : this.idle).setZ(BALL_IDLE.z + this.depth);
  }

  /** Míč v základním postoji; kdo stojí jinde, má ho posunutý s sebou. */
  private get idle(): Vector3 {
    return BALL_IDLE.clone().setX(BALL_IDLE.x + this.style.stand - STAND.x);
  }

  /** Středy obou chodidel, podle nichž podlaha počítá stín při dotyku. */
  feet(right: Vector3, left: Vector3): void {
    worldPos(this.bone('R_Foot'), right);
    worldPos(this.bone('L_Foot'), left);
  }

  /** Temeno hlavy, nad ním se drží bublina; kost hlavy začíná až u krku. */
  get crown(): Vector3 {
    return this.bone('Head').localToWorld(CROWN.clone());
  }

  /** Střed čísla 17 na zádech. */
  get number(): Vector3 {
    return this.bone('Spine2').localToWorld(NUMBER.clone());
  }

  private bone(name: string): Bone {
    return this.bones.get(`Bip01_${name}`)!;
  }

  /** Základní postoj s míčem v rukou; po chycení si míč nechá natočení, se kterým přiletěl. */
  reset(caught?: Quaternion): void {
    this.stage = this.target = STAGE.idle;
    this.clock = 0;
    this.launch = null;
    this.salute = null;
    this.kick = this.jump = null;
    this.move = this.incoming = null;
    this.savor = false;
    this.holding = true;
    if (caught) this.grip.copy(caught);
    else this.grip.identity();
    this.ballQuat.copy(this.grip);
    this.caught = caught ? 0 : Infinity;
    this.pose();
  }

  /** Nastaví ruce proti letícímu míči. */
  prepareCatch(): void {
    this.savor = false;
    this.target = STAGE.ready;
  }

  press(): void {
    this.target = STAGE.dip;
  }

  cancel(): void {
    this.target = STAGE.idle;
  }

  /** Přikrčí se a vyskočí; ve vzduchu čeká na `shoot`. Stisk přišel `since` sekund po posledním snímku. */
  startJump(since = 0): void {
    if (this.jump !== null || this.stage !== STAGE.idle) return;
    this.jump = -since;
    this.unjump = false;
    this.target = STAGE.set;
  }

  /** Bez hodu: z podřepu se narovná, z výskoku dopadne i s míčem. */
  cancelJump(): void {
    this.target = STAGE.idle;
    this.unjump = this.jump !== null && this.jump < JUMP.dip;
  }

  /** Čas od stisku při střele z výskoku [s]; null, když hráč neskáče. */
  get jumpTime(): number | null {
    return this.jump;
  }

  /** Hod si rozmyslel a teprve dopadá nebo se narovnává. */
  get landing(): boolean {
    return this.jump !== null && this.target === STAGE.idle;
  }

  /** `wait` je u hodu z výskoku doba od posledního snímku do konce tahu [s]. */
  shoot(launch: Launch, wait = 0): void {
    this.launch = launch;
    this.wait = wait;
    this.target = STAGE.relaxed;
  }

  /** Radost nebo vztek po hodu. */
  react(name: Move): void {
    this.move = { name, time: 0 };
    this.free = 1;
    this.savor = name === 'follow';
  }

  get saluting(): boolean {
    return this.salute !== null;
  }

  /** Klidně stojí s míčem v rukou a nechystá se házet. */
  get standing(): boolean {
    return this.stage === STAGE.idle && this.target === STAGE.idle;
  }

  get gesturing(): boolean {
    return this.move !== null;
  }

  /** Mává na pozdrav a míč drží v podpaží. */
  get waving(): boolean {
    return this.move?.name === 'hello';
  }

  /** Otočí se k bodu `to`, vezme míč do podpaží, zasalutuje a vrátí se. */
  startSalute(to: Vector3): void {
    this.salute = { time: 0, yaw: Math.atan2(this.stand.x - to.x, STAND.z + this.depth - to.z) };
  }

  /** Předpaží míč a čeká na `releaseKick` nebo `cancelKick`. */
  startKick(): void {
    this.target = STAGE.idle;
    this.kick = 0;
    this.kickGoal = KICK_READY;
  }

  /** Pustí míč z rukou a nakopne ho; okamžik nárazu ohlásí `update` stejně jako vypuštění při hodu. */
  releaseKick(): void {
    this.kickGoal = KICK_END;
  }

  /** Odkud nakopnutý míč odlétá a kam: levák kope levou, zrcadlově. */
  get kickFrom(): Vector3 {
    return (this.style.lefty ? flipped(KICK_FROM) : KICK_FROM.clone()).setZ(KICK_FROM.z + this.depth);
  }
  mirrored(kick: Launch): Launch {
    return this.style.lefty ? { ...kick, azimuth: -kick.azimuth } : kick;
  }

  cancelKick(): void {
    this.kickGoal = 0;
  }

  get kicking(): boolean {
    return this.kick !== null;
  }

  /** Čas od nárazu nohy do míče [s], před ním záporný. */
  get sinceKick(): number {
    return (this.kick ?? 0) - KICK_HIT;
  }

  /** Pro zpomalený záběr ukáže hráče v okamžiku `sinceKick`; s null ho vrátí tam, kde byl. */
  showKick(sinceKick: number | null): void {
    if (sinceKick === null) {
      if (this.present) Object.assign(this, this.present);
      this.present = null;
    } else {
      this.present ??= { kick: this.kick, stage: this.stage, holding: this.holding };
      this.kick = Math.min(KICK_HIT + sinceKick, KICK_END);
      this.holding = sinceKick < 0;
      this.stage = this.holding ? STAGE.idle : STAGE.relaxed;
    }
    this.pose();
  }

  /** Posune animaci. Po vypuštění míče vrátí čas [s], který od něj ve snímku uplynul, jinak null. */
  update(dt: number): number | null {
    this.time += dt;
    this.caught += dt;
    // než začne házet, kopat nebo salutovat, vezme míč z podpaží zpátky do rukou
    if (this.waving && (this.target !== STAGE.idle || this.salute || this.kick !== null || this.free < 1)) {
      this.free = Math.max(0, this.free - dt / 0.25);
      if (this.free === 0) this.move = null;
      this.follow(dt);
      this.pose();
      return null;
    }
    if (this.jump !== null) {
      this.jump += this.unjump ? -dt : dt;
      if ((this.unjump && this.jump <= 0) || this.jump >= JUMP.end) {
        this.jump = null;
        if (this.holding) this.target = STAGE.idle;
      }
    }
    let released: number | null = null;
    let left = dt;
    if (this.stage > STAGE.dip || (this.stage === STAGE.dip && this.target === STAGE.dip)) this.low += dt;
    while (left > 0) {
      const base = Math.floor(this.stage);
      if (this.target < this.stage) {
        this.stage = Math.max(this.target, this.stage - left / this.style.toDip);
        break;
      }
      if (this.stage >= this.target) break;
      if (this.stage === STAGE.follow && (this.savor || this.clock < DURATION.hold)) {
        const wait = this.savor ? left : Math.min(left, DURATION.hold - this.clock);
        this.clock += wait;
        left -= wait;
        continue;
      }
      // na míč se nečeká s připravenýma rukama: jdou mu naproti podle toho, za jak dlouho doletí
      if (base === STAGE.relaxed) {
        if (this.incoming !== null) this.stage = clamp(STAGE.ready - this.incoming / DURATION.ready, this.stage, STAGE.ready - 1e-6);
        break;
      }
      if (base === STAGE.set && this.wait > 0) {
        const wait = Math.min(left, this.wait);
        this.wait -= wait;
        left -= wait;
        continue;
      }
      if (this.jump === null && this.stage === STAGE.dip && this.low < this.style.dwell) {
        const wait = Math.min(left, this.style.dwell - this.low);
        this.low += wait;
        left -= wait;
        continue;
      }
      const duration = [this.style.toDip, this.style.toSet, this.style.push, DURATION.follow, DURATION.relax][base];
      const need = (base + 1 - this.stage) * duration;
      // rozhoduje výsledná fáze: součet se umí zaokrouhlit na celé číslo dřív než `need` a vypuštění by se přeskočilo
      const next = this.stage + left / duration;
      if (next < base + 1) {
        this.stage = next;
        break;
      }
      left = Math.max(0, left - need);
      this.stage = base + 1;
      if (this.stage === STAGE.dip) this.low = 0;
      if (this.stage === STAGE.release) {
        this.holding = false;
        released = left;
      }
    }
    if (this.salute && this.stage === STAGE.idle && this.jump === null) {
      this.salute.time += dt;
      if (this.salute.time > SALUTE.back[1]) this.salute = null;
    }
    if (this.kick !== null && (this.kick > 0 || (this.stage === STAGE.idle && this.jump === null))) {
      const before = this.kick;
      this.kick = this.kickGoal < before ? Math.max(this.kickGoal, before - dt) : Math.min(this.kickGoal, before + dt);
      if (before < KICK_HIT && this.kick >= KICK_HIT) {
        // dál už pokračuje stejně jako po hodu: volně stojí a čeká na míč
        this.stage = this.target = STAGE.relaxed;
        this.holding = false;
        released = this.kick - KICK_HIT;
      }
      if ((this.kick === 0 && this.kickGoal === 0) || this.kick === KICK_END) this.kick = null;
    }
    if (this.move) {
      this.move.time += dt;
      if (this.move.time > SAVOR) this.savor = false;
      if (this.target === STAGE.ready) this.free = Math.max(0, this.free - dt / 0.35);
      if (this.move.time > moveLength(this.move.name) || this.free === 0) this.move = null;
    }
    this.follow(dt);
    this.pose();
    return released;
  }

  /** Za míčem jdou hlavně oči; hlava se otáčí, až když nestačí, a na každý odraz od země nekývne. */
  private follow(dt: number): void {
    const { gaze } = this;
    let yaw = 0;
    let pitch = 0;
    if (this.watched) {
      const to = this.watched.clone().sub(worldPos(this.bone('Head')));
      const side = Math.atan2(-to.x, -to.z);
      // za míčem, který je vzadu, se nepřetočí přes druhé rameno
      yaw = clamp(beyond(Math.abs(side) > 2.2 && gaze.yaw ? Math.abs(side) * Math.sign(gaze.yaw) : side, EYES.side), -0.8, 0.8);
      // v základním postoji hlava míří zhruba 0,22 rad nad vodorovnou; míč, který letí těsně kolem, by hlavou mával
      pitch = clamp(beyond(Math.atan2(to.y, Math.max(Math.hypot(to.x, to.z), NEAR)) - 0.22, EYES.up), -0.65, 0.3);
    }
    // pružina s kritickým tlumením: rozjede se i zastaví plynule a rychlé poskakování míče vyhladí
    gaze.yawSpeed += (TURN_PACE ** 2 * (yaw - gaze.yaw) - 2 * TURN_PACE * gaze.yawSpeed) * dt;
    gaze.pitchSpeed += (NOD_PACE ** 2 * (pitch - gaze.pitch) - 2 * NOD_PACE * gaze.pitchSpeed) * dt;
    gaze.yaw += gaze.yawSpeed * dt;
    gaze.pitch += gaze.pitchSpeed * dt;
  }

  /** Jak moc má střelec spuštěné ruce (0 až 1). */
  private get loose(): number {
    return smooth(clamp(this.stage <= STAGE.relaxed ? this.stage - STAGE.follow : STAGE.ready - this.stage, 0, 1));
  }

  /** Jak moc jdou ruce míči naproti (0 až 1); těsně před chycením se zase vracejí k držení. */
  private get reaching(): number {
    const t = clamp(this.stage - STAGE.relaxed, 0, 1);
    return smooth(t < 0.65 ? t / 0.65 : (1 - t) / 0.35);
  }

  private pose(): void {
    const { style, stand } = this;
    const side = style.lefty ? -1 : 1;
    const from = Math.min(Math.floor(this.stage), STAGE.relaxed);
    const t = this.stage - from;
    const e = smooth(t);
    const landed = smooth(clamp(this.clock / LANDING, 0, 1));
    const body = (stage: number) => this.at(style.body, BODY, stage);
    const start = (key: keyof Body) => (from === STAGE.follow ? lerp(body(from)[key], LANDED[key], landed) : body(from)[key]);
    const kick = this.kick ?? 0;
    const jump = this.jump ?? 0;
    const jumping = during(jump, [0, 0.12]) - during(jump, [JUMP.end - 0.4, JUMP.end]);
    const air = jumpHeight(jump);
    const kicking = during(kick, [0, 0.3]) - during(kick, [2.5, KICK_END]);
    const [hipShift, trunk, tilt] = [kickPose(kick, 'hips'), kickPose(kick, 'trunk'), kickPose(kick, 'tilt')];
    // o kolik ke kopu uhne do strany: boky plynule, nohy jen při kroku; levák kope levou
    const aside = (there: number[], home: number[]) => (this.kick === null ? 0 : (KICK_STAND - style.stand) * side * (during(kick, there) - during(kick, home)));
    hipShift.x *= side;
    trunk.y *= side;
    trunk.z *= side;
    const kickBody: Body = { crouch: -hipShift.y, heel: 0, lean: trunk.x, head: tilt.z, shoulder: 0 };
    const { reaching } = this;
    // chycený míč hráče trochu zhoupne v kolenou
    const x = this.caught / 0.14;
    const give = x < 20 ? x * Math.exp(1 - x) : 0;
    // z podřepu do výponu jde tělo jedním tahem, nad čelem se nezastaví
    const swing = (key: keyof Body) => (from === STAGE.dip || from === STAGE.set ? through(body(STAGE.dip)[key], body(STAGE.set)[key], body(STAGE.release)[key], from === STAGE.set, t, style.toSet, style.push) : lerp(start(key), body(from + 1)[key], e));
    const mix = (key: keyof Body) => {
      const swung = swing(key);
      return lerp(lerp(swung, kickBody[key], kicking), key === 'shoulder' ? swung : jumpPose(jump, key), jumping);
    };
    const move = this.move && moveAt(this.move.name, this.move.time);
    const moved = move ? move.weight * smooth(this.free) : 0;
    const extra = (key: 'crouch' | 'lean' | 'nod' | 'shake' | 'shrug' | 'tilt') => (move ? lerp(move.from[key] ?? 0, move.to[key] ?? 0, move.t) * moved : 0);
    const { loose } = this;
    const breath = Math.sin(this.time * 1.9) * 0.004;
    // póza se počítá čelem ke koši, celá postava se otočí až nakonec
    const yaw = this.turn([0, 1], [0, 1]);
    this.root.rotation.y = 0;
    this.root.position.copy(stand);

    for (const r of this.restPose) {
      r.bone.position.copy(r.position);
      r.bone.quaternion.copy(r.quaternion);
    }

    // chodidla: otočení kolem špičky zvedá patu
    const heel = mix('heel');
    const lift = new Quaternion().setFromAxisAngle(X, -heel);
    // levák má vpředu levou nohu
    const shift = (i: number) => v(stand.x - STAND.x, 0, style.lefty ? (i === 0 ? 0.08 : -0.08) : 0);
    const ankles = this.legs.map((l, i) => l.ankle.clone().sub(l.pivot).applyQuaternion(lift).add(l.pivot).add(shift(i)));
    const rise = ankles[0].y - this.legs[0].ankle.y;
    const push = this.legs[0].ankle.z + shift(0).z - ankles[0].z;

    const deep = style.deep * (during(jump, [0, JUMP.dip]) - during(jump, [JUMP.dip, JUMP.up]));
    const crouch = mix('crouch') + deep + this.sunk + extra('crouch') + 0.045 * reaching + 0.025 * give;
    const hips = this.bones.get('Bip01')!;
    // model je otočený čelem ke koši, takže jeho +Z je směr ke koši
    hips.position.y += (rise - crouch + breath + air) * 100;
    hips.position.z += (push - crouch * 0.35 - hipShift.z) * 100;
    // ve volném postoji přenáší váhu z nohy na nohu
    const sway = -hipShift.x + (1 - kicking) * (1 - jumping) * loose * side * (0.022 + 0.012 * Math.sin(this.time * 0.9)) + 0.025 * (this.swing(STEPS[1], STEPS[0]) - this.swing(STEPS[0], STEPS[1]));
    hips.position.x += (sway - aside([0.1, 0.7], [2.05, 2.8])) * 100;

    const lean = mix('lean') + deep + extra('lean') + 0.06 * reaching;
    rotateWorld(hips, X, -lean);
    rotateWorld(hips, Y, trunk.y);
    rotateWorld(this.bone('Spine1'), Y, trunk.z * 0.5);
    rotateWorld(this.bone('Spine1'), X, -lean * 0.5 + breath * 2);
    rotateWorld(this.bone('Spine2'), X, lean * 0.3);
    rotateWorld(this.bone('Spine1'), Z, sway * 1.2);
    // při vrtění hlavou se nedívá na míč a trup ani ramena se nehnou
    const refusing = this.move?.name === 'no';
    const watching = refusing ? 1 - moved : 1;
    // gesto se sčítá s pohledem za míčem, dál už se hlava neotočí
    const look = clamp(this.gaze.yaw * watching + (refusing ? 0 : extra('shake')), -1.15, 1.15);
    rotateWorld(this.bone('Spine2'), Y, look * 0.2 + trunk.z * 0.5);
    const nod = mix('head') + this.gaze.pitch * watching + extra('nod');
    for (const [bone, share] of [['Neck', 0.35], ['Head', 0.65]] as const) {
      rotateWorld(this.bone(bone), X, nod * share);
      rotateWorld(this.bone(bone), Y, look * 0.8 * share);
    }
    if (refusing) this.turnHead(extra('shake'));
    const bow = extra('tilt');
    if (bow) rotateWorld(this.bone('Head'), Z, -bow * side);
    this.bone('MJaw').rotateZ(0.3 * this.mouth);
    const shoulder = mix('shoulder');
    const shrug = extra('shrug');
    const helping = style.helperShoulder * (from === STAGE.follow ? (1 - this.lowered) / Math.max(1 - e, 1e-3) : 1);
    const [raiseRight, raiseLeft] = style.lefty ? [helping, 1] : [1, helping];
    rotateWorld(this.bone('R_Clavicle'), Z, shoulder * raiseRight + shrug * (move?.to[style.lefty ? 'left' : 'right'] ? 1 : 0));
    rotateWorld(this.bone('L_Clavicle'), Z, -shoulder * raiseLeft - shrug * (move?.to[style.lefty ? 'right' : 'left'] ? 1 : 0));
    // celá kostra se přepočítá jednou, až je trup natočený
    this.root.updateMatrixWorld(true);

    this.legs.forEach((l, i) => {
      const pole = v(i === 0 ? 0.12 : -0.12, 0, -1);
      // při otočce stojí chodidla na zemi a dotočí se každé jedním krokem: doleva začíná levé, zpátky pravé
      const [there, home] = i === 0 ? [STEPS[1], STEPS[0]] : STEPS;
      const step = new Quaternion().setFromAxisAngle(Y, this.turn(there, home) - yaw);
      const swing = this.swing(there, home);
      const ankle = ankles[i].sub(stand).applyQuaternion(step).add(stand);
      ankle.y += swing * 0.035 + air;
      const roll = new Quaternion().setFromAxisAngle(X, -swing * 0.22).multiply(lift);
      if (this.kick !== null) {
        // při kopu je zadaná špička; koleno se ohýbá dopředu i u zvednuté nohy
        const kicker = (i === 0) !== style.lefty;
        const toe = kickPose(kick, kicker ? 'right' : 'left');
        toe.x = toe.x * side + (kicker ? aside([0, KICK_READY], [2, 2.42]) : aside([KICK_READY, 0.74], [2.42, KICK_END]));
        roll.setFromAxisAngle(X, kicker ? tilt.x : tilt.y);
        ankle.copy(l.ankle).sub(l.pivot).applyQuaternion(roll).add(l.pivot).add(shift(i)).add(toe);
        const leg = ankle.clone().sub(worldPos(l.limb.a)).normalize();
        pole.set(pole.x, -leg.z, leg.y);
        // ve vzduchu jdou prsty s chodidlem, na zemi leží
        step.slerp(roll, smooth(clamp(toe.y / 0.08, 0, 1)));
        l.limb.solve(ankle, pole, roll.clone().multiply(l.foot));
      } else l.limb.solve(ankle, pole.applyQuaternion(step), step.clone().multiply(roll).multiply(l.foot));
      // ve výskoku visí špičky dolů
      if (air) step.slerp(roll, smooth(clamp(air / 0.08, 0, 1)) * 0.8);
      setWorldQuat(l.toe, step.multiply(l.toeQuat));
    });

    // o kolik je tělo při výskoku výš než ve stejné chvíli trestného hodu; ve vypuštění jen o výskok, aby míč odešel přesně
    const base = { heel: 0, crouch: 0 };
    if (jumping) for (const key of ['heel', 'crouch'] as const) base[key] = swing(key);
    const settled = from === STAGE.set ? 1 - e : from === STAGE.release ? e : 1;
    const higher = jumping ? air + (rise - mix('crouch') - deep - this.heelRise(base.heel) + base.crouch) * settled : 0;
    this.poseArms(from, t, e, reaching, move && { ...move, weight: moved }, higher);
    if (this.salute || yaw) {
      this.root.rotation.y = yaw;
      const turned = new Quaternion().setFromAxisAngle(Y, yaw);
      this.ballPos.sub(stand).applyQuaternion(turned).add(stand);
      this.ballQuat.copy(this.grip).premultiply(turned);
    } else if (!this.depth) return;
    this.ballPos.z += this.depth;
    this.root.position.z += this.depth;
    this.root.updateMatrixWorld(true);
  }

  /** Otočí jen hlavu a krk; klíční kosti v kostře visí na krku, a bez ukotvení by se s ním točila i ramena. */
  private turnHead(angle: number): void {
    const [neck, head] = [this.bone('Neck'), this.bone('Head')];
    const collars = ['R_Clavicle', 'L_Clavicle'].map((name) => this.bone(name));
    neck.updateWorldMatrix(true, true);
    const anchors = collars.map((bone) => bone.matrixWorld.clone());
    rotateWorld(neck, Y, angle * 0.4);
    rotateWorld(head, Y, angle * 0.6);
    neck.updateMatrixWorld(true);
    const inverse = neck.matrixWorld.clone().invert();
    collars.forEach((bone, i) => {
      anchors[i].premultiply(inverse).decompose(bone.position, bone.quaternion, bone.scale);
    });
  }

  /** Jak daleko je druhá ruka na cestě dolů (0 až 1); uvolní se hned po hodu, zatímco střílející ještě doznívá. */
  private get lowered(): number {
    if (this.stage < STAGE.follow || this.stage >= STAGE.relaxed) return this.loose;
    return smooth(clamp((this.clock + (this.stage - STAGE.follow) * DURATION.relax - HELPER_DOWN[0]) / HELPER_DOWN[1], 0, 1));
  }

  /** Zhoupnutí v podřepu [m]; k vypuštění dojde na nulu. */
  private get sunk(): number {
    const x = this.low / 0.1;
    return this.style.sink && x < 20 ? this.style.sink * x * Math.exp(1 - x) * clamp(STAGE.release - this.stage, 0, 1) : 0;
  }

  /** O kolik zvednutí pat zvedne kotníky [m]. */
  private heelRise(heel: number): number {
    const { ankle, pivot } = this.legs[0];
    return ankle.clone().sub(pivot).applyAxisAngle(X, -heel).add(pivot).y - ankle.y;
  }

  /** Natočení při salutování [rad], pokud se otáčí v části `there` otočky tam a v části `home` otočky zpět. */
  private turn(there: number[], home: number[]): number {
    if (!this.salute) return 0;
    const { time, yaw } = this.salute;
    return yaw * (during(time, within(SALUTE.turn, there)) - during(time, within(SALUTE.back, home)));
  }

  /** Jak vysoko je chodidlo uprostřed kroku (0 až 1). */
  private swing(there: number[], home: number[]): number {
    if (!this.salute) return 0;
    const { time } = this.salute;
    return Math.max(...[within(SALUTE.turn, there), within(SALUTE.back, home)].map((span) => Math.sin(during(time, span) * Math.PI)));
  }

  /** Ruce a míč v nich. */
  private poseArms(from: number, t: number, e: number, reaching: number, move: ReturnType<typeof moveAt> | null, higher: number): void {
    // počítá se vždy pravák, levák se nakonec překlopí
    const { style } = this;
    let { lefty } = style;
    const rightHand = (stage: number) => this.at(style.right, RIGHT_HAND, stage);
    const leftHand = (stage: number) => this.at(style.left, LEFT_HAND, stage);
    let rightQuat = rightHand(from).clone().slerp(rightHand(from + 1), from === STAGE.set ? t * t : e);
    let leftQuat = leftHand(from).clone().slerp(leftHand(from + 1), e);
    const velocity = this.launch ? launchVelocity(this.launch) : new Vector3();
    if (lefty) velocity.x *= -1;
    const rest = new Vector3();
    // ve výskoku míč nad čelem počká na tah a nese ho i tělo
    const passing = this.jump === null ? style.passing : rest;
    // rozhoduje rychlost těla až při vypuštění; ta okamžitá se při odrazu mění skokem a rukama by škubla
    if (this.jump !== null && from === STAGE.set) velocity.y -= jumpVelocity(this.jump + (1 - t) * style.push);

    if (from === STAGE.idle) {
      this.ball.lerpVectors(this.idle, style.dip, e).addScaledVector(style.bulge, 4 * e * (1 - e));
      const x = this.caught / 0.1;
      if (x < 20) this.ball.z += 0.07 * x * Math.exp(1 - x);
    }
    else if (from === STAGE.dip) this.ball.copy(hermite(style.dip, rest, style.set, passing, style.toSet, t));
    // tlak: dráha končí přesně v bodě a rychlosti, se kterou míč přebírá simulace
    else if (from === STAGE.set) {
      this.ball.copy(hermite(style.set, passing, RELEASE, velocity, style.push, t)).addScaledVector(style.arc, 16 * t * t * (1 - t) ** 2);
      if (this.launch) this.ballQuat.setFromAxisAngle(X, this.launch.backspin * style.push * 0.5 * t * t).multiply(this.grip);
    }

    if (from < STAGE.release) this.ball.y += higher - this.sunk;

    let [rightShoulder, leftShoulder] = [this.right, this.left].map((h) => worldPos(h.limb.a));
    if (lefty) [rightShoulder, leftShoulder] = [flipped(leftShoulder), flipped(rightShoulder)];
    const rightRelease = wristOnBall(RELEASE, rightHand(STAGE.release));
    rightRelease.y += higher;
    const leftRelease = (style.both ? wristOnBall(RELEASE, leftHand(STAGE.release)) : style.helper[0].clone()).add(v(0, higher, 0));
    const rightFollow = rightShoulder.clone().add(v(-0.05, 0.5, -0.24));
    const leftFollow = style.helper[1].clone().setY(style.helper[1].y + higher);
    let rightWrist: Vector3;
    let leftWrist: Vector3;
    if (from < STAGE.release) {
      rightWrist = wristOnBall(this.ball, rightQuat);
      leftWrist = wristOnBall(this.ball, leftQuat);
      if (from === STAGE.set && !style.both) leftWrist.lerp(leftRelease, e ** style.leave);
    } else if (from === STAGE.release) {
      velocity.multiplyScalar(0.3);
      rightWrist = hermite(rightRelease, velocity, rightFollow, rest, DURATION.follow, t);
      leftWrist = style.both ? hermite(leftRelease, velocity, leftFollow, rest, DURATION.follow, t) : leftRelease.lerp(leftFollow, e);
    } else {
      // volně svěšené ruce, každá trochu jinak a mírně v pohybu
      const drift = Math.sin(this.time * 1.3) * 0.008;
      const rightDown = rightShoulder.clone().add(v(0.05, -0.515, -0.13 + drift));
      const leftDown = leftShoulder.clone().add(v(-0.045, -0.525, -0.08 - drift));
      const catching = from === STAGE.relaxed;
      // levá ruka klesá dřív než střílející
      const right = catching ? e : smooth(clamp((t - 0.18) / 0.82, 0, 1));
      // k míči se naopak zvedá o chvilku později
      const left = catching ? smooth(clamp((t - 0.16) / 0.84, 0, 1)) : this.lowered;
      if (from === STAGE.follow) {
        const lower = (a: Quaternion, mid: Quaternion, b: Quaternion, u: number, out: Quaternion) => out.copy(a.clone().slerp(mid, u)).slerp(mid.clone().slerp(b, u), u);
        lower(rightHand(from), LOWERING[0], rightHand(from + 1), right, rightQuat);
        lower(leftHand(from), LOWERING[1], leftHand(from + 1), left, leftQuat);
      }
      if (catching) leftQuat.slerpQuaternions(LEFT_HAND[from], LEFT_HAND[from + 1], left);
      // obě se natočí za míčem
      const toward = this.watched ? clamp(((lefty ? -this.watched.x : this.watched.x) - this.idle.x) * 0.1, -0.07, 0.07) : 0;
      const rightHold = wristOnBall(this.idle, RIGHT_HAND[STAGE.idle]);
      const leftHold = wristOnBall(this.idle, LEFT_HAND[STAGE.idle]);
      rightWrist = catching ? rightDown.lerp(rightHold, right).add(v(REACH.x + toward, REACH.y, REACH.z).multiplyScalar(reaching)) : rightFollow.lerp(rightDown, right);
      leftWrist = catching ? leftDown.lerp(leftHold, left).add(v(toward - REACH.x, REACH.y, REACH.z).multiplyScalar(reaching)) : leftFollow.lerp(leftDown, left);
      // ruce klesají s pokrčenými lokty těsně před tělem
      const bow = catching ? 0.05 : 0.1;
      rightWrist.z -= Math.sin(right * Math.PI) * bow;
      leftWrist.z -= Math.sin(left * Math.PI) * bow;
    }

    const curls = [lerp(RIGHT_CURL[from], RIGHT_CURL[from + 1], e), lerp(LEFT_CURL[from], LEFT_CURL[from + 1], from === STAGE.follow ? this.lowered : e)];
    const fan = 0.05 * reaching;
    // po vypuštění se palec uvolní, k chycení se zase odtáhne
    const onBall = from < STAGE.release ? 1 : from === STAGE.release ? 1 - e : from === STAGE.relaxed ? e : 0;
    const grips = [onBall, onBall];
    let rightPole = new Vector3();
    let leftPole = new Vector3();
    /** Překlopí ruce a míč mezi pohledem praváka a skutečností. */
    const turnOver = () => {
      [rightWrist, leftWrist] = [flipped(leftWrist), flipped(rightWrist)];
      [rightQuat, leftQuat] = [flippedHand(leftQuat), flippedHand(rightQuat)];
      [rightPole, leftPole] = [flipped(leftPole), flipped(rightPole)];
      [rightShoulder, leftShoulder] = [flipped(leftShoulder), flipped(rightShoulder)];
      curls.reverse();
      grips.reverse();
      lefty = !lefty;
    };
    // salutuje se vždycky pravou
    if (lefty && this.salute) {
      turnOver();
      this.ball.copy(flipped(this.ball));
    }
    let tuck = 0;
    let raise = 0;
    if (this.waving) tuck = move!.weight;
    else if (this.salute) {
      const { time } = this.salute;
      tuck = during(time, SALUTE.tuck) - during(time, SALUTE.untuck);
      raise = during(time, SALUTE.raise) - during(time, SALUTE.lower);
    }
    if (tuck || this.salute) {
      const beside = v((lefty === style.lefty ? style.stand : -style.stand) - STAND.x, 0, 0);
      this.ball.sub(beside).multiplyScalar((1 - tuck) ** 2).addScaledVector(BALL_AROUND, 2 * tuck * (1 - tuck)).addScaledVector(BALL_TUCKED, tuck * tuck).add(beside);
      leftQuat.slerp(TUCK_HAND, tuck);
      leftWrist = wristOnBall(this.ball, leftQuat);
      const down = rightShoulder.clone().add(v(0.07, -0.51, -0.1));
      // konečky prstů u pravého obočí
      const brow = worldPos(this.bone('Head')).add(v(0.23, 0.055, -0.1));
      rightWrist.lerp(down, tuck).lerp(brow, raise);
      rightWrist.x += Math.sin(raise * Math.PI) * 0.1;
      rightWrist.z -= Math.sin(raise * Math.PI) * 0.12;
      rightQuat.slerp(RIGHT_HAND[STAGE.relaxed], tuck).slerp(SALUTE_HAND, raise);
      curls[0] = lerp(lerp(curls[0], RIGHT_CURL[STAGE.relaxed], tuck), 0.03, raise);
      grips[0] *= 1 - tuck;
    }

    let balance = 0;
    if (this.kick !== null && !this.waving) {
      const { kick } = this;
      // ruce míč předpaží, pustí a rozpaží se do rovnováhy
      const reach = during(kick, [0, KICK_READY]);
      const held = kickBall(Math.min(kick, KICK_DROP));
      // levá ruka pouští míč dřív a rozpaží se, pravá ho vede až k puštění
      const spread = [KICK_DROP, KICK_DROP - 0.12].map((from) => during(kick, [from, from + 0.2]) - during(kick, [2.3, KICK_END]));
      balance = spread[0];
      if (this.holding) {
        this.ball.lerp(kickBall(kick), reach);
        const hands = kick < KICK_DROP ? this.ball : held;
        rightQuat.slerp(KICK_HANDS[0], reach);
        leftQuat.slerp(KICK_HANDS[1], reach);
        rightWrist = wristOnBall(hands, rightQuat);
        leftWrist = wristOnBall(hands, leftQuat);
      }
      const arms = [[rightWrist, rightShoulder, rightQuat, 'rightArm', -1], [leftWrist, leftShoulder, leftQuat, 'leftArm', 1]] as const;
      arms.forEach(([wrist, shoulder, quat, part, inward], i) => {
        const arm = kickPose(kick, part);
        wrist.lerp(shoulder.clone().add(arm), spread[i]);
        // ruka pokračuje ve směru paže, dlaň míří dolů a k tělu
        const fingers = arm.normalize();
        const palm = v(inward * 0.7, -0.7, 0);
        quat.slerp(hand(palm.addScaledVector(fingers, -palm.dot(fingers)), fingers), spread[i]);
        curls[i] = lerp(curls[i], 0.25, spread[i]);
        grips[i] *= 1 - spread[i];
      });
    }

    const overhead = this.stage < STAGE.dip ? (style.early ? this.stage : 0) : this.stage < STAGE.set ? (style.early ? 1 : this.stage - 1) : this.stage <= STAGE.follow ? 1 : from === STAGE.follow ? 1 - e : 0;
    const s = smooth(overhead);
    const { loose } = this;
    rightPole = v(0.5, -0.7, 0.6).lerp(v(0.22, -0.3, 1), loose).lerp(v(0.12, -0.6, -0.8), s);
    leftPole = v(-0.5, -0.7, 0.6).lerp(v(-0.2, -0.3, 1), this.lowered).lerp(v(-0.65, -0.6, -0.45), from === STAGE.follow ? 1 - this.lowered : s);
    rightPole.lerp(v(0.22, -0.3, 1), tuck).lerp(v(1, -0.45, 0.1), raise);
    leftPole.lerp(v(-0.75, 0, 0.8), tuck);
    rightPole.lerp(v(0.3, -0.5, 1), balance);
    leftPole.lerp(v(-0.3, -0.7, 0.8), balance);
    this.ballPos.copy(lefty ? flipped(this.ball) : this.ball);
    if (lefty) turnOver();
    if (move) {
      const own = style.lefty ? (['left', 'right'] as const) : (['right', 'left'] as const);
      curls[0] = this.gesture(move, 'right', own[0], rightWrist, rightQuat, rightPole, curls[0]);
      curls[1] = this.gesture(move, 'left', own[1], leftWrist, leftQuat, leftPole, curls[1]);
      own.forEach((arm, i) => (grips[i] *= move.to[arm] ? 1 - move.weight : 1));
    }
    this.right.pose(rightWrist, rightQuat, rightPole.normalize(), curls[0], fan, grips[0]);
    this.left.pose(leftWrist, leftQuat, leftPole.normalize(), curls[1], fan, grips[1]);
    for (const s of this.shoulders) s.update();
  }

  /** Převede paži `side` do gesta; popis se bere z paže `own`, levák dělá pravou to, co ostatní levou. Vrátí ohnutí prstů. */
  private gesture({ from, to, t, weight }: ReturnType<typeof moveAt>, side: 'right' | 'left', own: 'right' | 'left', wrist: Vector3, quat: Quaternion, pole: Vector3, curl: number): number {
    const [a, b] = [from[own], to[own]];
    if (!a || !b) return curl;
    const { limb, length } = this[side];
    const mirror = side === 'right' ? 1 : -1;
    const flip = (p: Vector3) => v(p.x * mirror, p.y, p.z);
    const head = this.bone('Head');
    const turned = worldQuat(head).multiply(this.headRest);
    const place = (arm: Arm) => {
      if (arm.onThigh !== undefined) {
        const [out, along] = [flip(arm.palm).normalize(), flip(arm.fingers).normalize()];
        return worldPos(this.bone(side === 'right' ? 'R_Thigh' : 'L_Thigh')).lerp(worldPos(this.bone(side === 'right' ? 'R_Calf' : 'L_Calf')), arm.onThigh)
          .addScaledVector(out, -arm.wrist.x).addScaledVector(along, -PALM_LENGTH);
      }
      if (!arm.onHead) return worldPos(limb.a).addScaledVector(flip(arm.wrist), length);
      return head.localToWorld(SKULL.clone()).add(flip(arm.wrist).multiplyScalar(SKULL_RADIUS).applyQuaternion(turned));
    };
    const palm = (arm: Arm) => {
      const q = hand(flip(arm.palm), flip(arm.fingers));
      return arm.onHead ? q.premultiply(turned) : q;
    };
    // ruka jde obloukem před tělem
    const path = Math.sin(weight * Math.PI) * 0.12;
    wrist.lerp(place(a).lerp(place(b), t), weight);
    wrist.z -= path;
    wrist.x += path * 0.6 * mirror;
    quat.slerp(palm(a).slerp(palm(b), t), weight);
    pole.lerp(flip(a.elbow).lerp(flip(b.elbow), t), weight);
    return lerp(curl, lerp(a.curl, b.curl, t), weight);
  }
}
