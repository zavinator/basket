import {
  Bone, Group, LoadingManager, MeshStandardMaterial, Quaternion, SkinnedMesh, SRGBColorSpace, TextureLoader, Vector3, type Texture,
} from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { RELEASE } from './input';
import { BALL } from './physics/constants';
import { launchVelocity, type Launch } from './physics/simulation';
import { ASSETS } from './scene';
import { basis, JointHelper, Limb, rotateWorld, setWorldQuat, worldPos, worldQuat } from './skeleton';

/** Střelec stojí těsně za čárou, vlevo od osy, aby střílející rameno mířilo na koš. */
const STAND = new Vector3(-0.17, 0, 4.48);
const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

// Fáze pohybu: 0 postoj, 1 podřep, 2 míč nad čelem, 3 vypuštění, 4 doznění, 5 spuštěné ruce, 6 ruce připravené chytit míč (shodné s 0)
const STAGE = { idle: 0, dip: 1, set: 2, release: 3, follow: 4, relaxed: 5, ready: 6 };
const DURATION = { toDip: 0.24, toSet: 0.26, push: 0.17, follow: 0.16, hold: 0.75, relax: 0.7, ready: 0.5 };

interface Body {
  crouch: number;
  heel: number;
  lean: number;
  head: number;
  shoulder: number;
}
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

/** Směr dlaně `palm` (k míči) a prstů `fingers`. */
const hand = (palm: Vector3, fingers: Vector3) => basis(palm, fingers);
/** Střílející ruka: úhel prstů od svislice směrem ke koši. */
const flick = (deg: number) => {
  const a = (deg * Math.PI) / 180;
  return hand(v(0, -Math.sin(a), -Math.cos(a)), v(0, Math.cos(a), -Math.sin(a)));
};
const RIGHT_HAND = [
  hand(v(-0.85, 0.2, -0.45), v(-0.2, 0.35, -0.9)),
  hand(v(-0.5, 0.45, -0.75), v(-0.1, 0.9, 0.35)),
  flick(-52),
  flick(8),
  flick(95),
  hand(v(-1, 0, 0.15), v(0, -1, -0.15)),
];
const LEFT_HAND = [
  hand(v(0.9, 0.2, -0.35), v(0.2, 0.35, -0.9)),
  hand(v(0.95, 0.15, -0.2), v(0.1, 0.7, -0.6)),
  hand(v(1, 0, -0.1), v(0, 0.9, -0.4)),
  hand(v(1, -0.05, 0), v(0, 0.95, -0.3)),
  hand(v(1, -0.1, 0), v(0, 0.95, -0.35)),
  hand(v(1, 0, 0.15), v(0, -1, -0.15)),
];
/** Ohnutí prstů [rad na článek]. */
const RIGHT_CURL = [0.22, 0.2, 0.2, 0.1, 0.22, 0.25];
const LEFT_CURL = [0.22, 0.2, 0.18, 0.14, 0.12, 0.25];

for (const poses of [RIGHT_HAND, LEFT_HAND]) poses.push(poses[STAGE.idle]);
for (const curls of [RIGHT_CURL, LEFT_CURL]) curls.push(curls[STAGE.idle]);

/** Míč v rukou v základním postoji; sem se také vrací. */
export const BALL_IDLE = v(-0.13, 1.13, 4.13);
const BALL_DIP = v(-0.08, 1.0, 4.12);
const BALL_SET = v(0.05, 1.74, 4.22);

const PALM_GAP = BALL.radius + 0.022;
const PALM_LENGTH = 0.085;

const smooth = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function hermite(p0: Vector3, v0: Vector3, p1: Vector3, v1: Vector3, time: number, t: number): Vector3 {
  const s = t * t;
  const c = s * t;
  return p0.clone().multiplyScalar(2 * c - 3 * s + 1)
    .addScaledVector(v0, (c - 2 * s + t) * time)
    .addScaledVector(p1, -2 * c + 3 * s)
    .addScaledVector(v1, (c - s) * time);
}

class Hand {
  readonly limb: Limb;
  private readonly offset: Quaternion;
  private readonly fingers: { bone: Bone; bind: Quaternion; axis: Vector3 }[] = [];

  constructor(bones: Map<string, Bone>, side: 'L' | 'R') {
    const get = (name: string) => bones.get(`Bip01_${side}_${name}`)!;
    this.limb = new Limb(get('UpperArm'), get('Forearm'), get('Hand'));
    const wrist = worldPos(get('Hand'));
    const fingers = worldPos(get('Finger2')).sub(wrist);
    const thumbSide = worldPos(get('Finger1')).sub(worldPos(get('Finger4')));
    const palm = new Vector3().crossVectors(thumbSide, fingers).multiplyScalar(side === 'R' ? 1 : -1);
    this.offset = basis(palm, fingers).invert().multiply(worldQuat(get('Hand')));
    const curlAxis = new Vector3().crossVectors(fingers, palm).normalize();
    for (const f of [1, 2, 3, 4]) {
      for (const joint of ['', '1', '2']) {
        const bone = get(`Finger${f}${joint}`);
        const axis = curlAxis.clone().applyQuaternion(worldQuat(bone.parent!).invert());
        this.fingers.push({ bone, bind: bone.quaternion.clone(), axis });
      }
    }
  }

  pose(wrist: Vector3, orientation: Quaternion, pole: Vector3, curl: number): void {
    const q = new Quaternion();
    for (const f of this.fingers) f.bone.quaternion.copy(q.setFromAxisAngle(f.axis, curl)).multiply(f.bind);
    this.limb.solve(wrist, pole, orientation.clone().multiply(this.offset), 0.6);
  }
}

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
  readonly ballQuat = new Quaternion();
  holding = true;
  /** Natočení míče v rukou před hodem. */
  private readonly grip = new Quaternion();
  /** Pohup rukou k tělu po chycení [m]. */
  private give = 0;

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
  private legs!: { limb: Limb; toe: Bone; ankle: Vector3; pivot: Vector3; foot: Quaternion; toeQuat: Quaternion }[];

  /** Textury, které mají i jemnější verzi. */
  readonly textures = new Map<string, Texture>();

  async load(): Promise<void> {
    const loader = new TextureLoader().setPath(ASSETS);
    const load = async (name: string, srgb = false): Promise<Texture> => {
      const t = await loader.loadAsync(`player_${name}.webp`);
      if (srgb) t.colorSpace = SRGBColorSpace;
      t.anisotropy = 8;
      this.textures.set(`player_${name}.webp`, t);
      return t;
    };
    const [data, bodyColor, bodyNormal, headColor, headNormal] = await Promise.all([
      fetch(`${ASSETS}player.fbx`).then((r) => r.arrayBuffer()),
      load('body_color', true), load('body_normal'), load('head_color', true), load('head_normal'),
    ]);
    // model odkazuje na původní textury TGA; nahrazují je naše, proto se nestahují
    const manager = new LoadingManager();
    manager.setURLModifier(() => 'data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=');
    const model = new FBXLoader(manager).parse(data, '');
    model.scale.setScalar(0.01);
    model.rotation.y = Math.PI;
    this.root.add(model);
    this.root.position.copy(STAND);
    const body = new MeshStandardMaterial({ map: bodyColor, normalMap: bodyNormal, roughness: 0.72 });
    const head = new MeshStandardMaterial({ map: headColor, normalMap: headNormal, roughness: 0.68 });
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

    this.shoulders = ['R', 'L'].map((side) => new JointHelper(this.bone(`${side}_UpperArm`), meshes));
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

  /** Středy obou chodidel, podle nichž podlaha počítá stín při dotyku. */
  feet(right: Vector3, left: Vector3): void {
    worldPos(this.bone('R_Foot'), right);
    worldPos(this.bone('L_Foot'), left);
  }

  private bone(name: string): Bone {
    return this.bones.get(`Bip01_${name}`)!;
  }

  /** Základní postoj s míčem v rukou; po chycení si míč nechá natočení, se kterým přiletěl. */
  reset(caught?: Quaternion): void {
    this.stage = this.target = STAGE.idle;
    this.clock = 0;
    this.launch = null;
    this.holding = true;
    if (caught) this.grip.copy(caught);
    else this.grip.identity();
    this.ballQuat.copy(this.grip);
    this.give = caught ? 0.07 : 0;
    this.pose();
  }

  /** Nastaví ruce proti letícímu míči. */
  prepareCatch(): void {
    this.target = STAGE.ready;
  }

  press(): void {
    this.target = STAGE.dip;
  }

  cancel(): void {
    this.target = STAGE.idle;
  }

  shoot(launch: Launch): void {
    this.launch = launch;
    this.target = STAGE.relaxed;
  }

  /** Posune animaci. Po vypuštění míče vrátí čas [s], který od něj ve snímku uplynul, jinak null. */
  update(dt: number): number | null {
    this.time += dt;
    this.give *= Math.exp(-9 * dt);
    let released: number | null = null;
    let left = dt;
    while (left > 0) {
      const base = Math.floor(this.stage);
      if (this.target < this.stage) {
        this.stage = Math.max(this.target, this.stage - left / DURATION.toDip);
        break;
      }
      if (this.stage >= this.target) break;
      if (base === STAGE.follow && this.clock < DURATION.hold) {
        const wait = Math.min(left, DURATION.hold - this.clock);
        this.clock += wait;
        left -= wait;
        continue;
      }
      const duration = [DURATION.toDip, DURATION.toSet, DURATION.push, DURATION.follow, DURATION.relax, DURATION.ready][base];
      const need = (base + 1 - this.stage) * duration;
      if (left < need) {
        this.stage += left / duration;
        break;
      }
      left -= need;
      this.stage = base + 1;
      if (this.stage === STAGE.release) {
        this.holding = false;
        released = left;
      }
    }
    this.pose();
    return released;
  }

  private pose(): void {
    const from = Math.min(Math.floor(this.stage), STAGE.relaxed);
    const t = this.stage - from;
    const e = smooth(t);
    const mix = (key: keyof Body) => lerp(BODY[from][key], BODY[from + 1][key], e);
    const breath = Math.sin(this.time * 1.9) * 0.004;

    for (const r of this.restPose) {
      r.bone.position.copy(r.position);
      r.bone.quaternion.copy(r.quaternion);
    }

    // chodidla: otočení kolem špičky zvedá patu
    const heel = mix('heel');
    const lift = new Quaternion().setFromAxisAngle(X, -heel);
    const ankles = this.legs.map((l) => l.ankle.clone().sub(l.pivot).applyQuaternion(lift).add(l.pivot));
    const rise = ankles[0].y - this.legs[0].ankle.y;
    const push = this.legs[0].ankle.z - ankles[0].z;

    const crouch = mix('crouch');
    const hips = this.bones.get('Bip01')!;
    // model je otočený čelem ke koši, takže jeho +Z je směr ke koši
    hips.position.y += (rise - crouch + breath) * 100;
    hips.position.z += (push - crouch * 0.35) * 100;
    this.root.updateMatrixWorld(true);

    const lean = mix('lean');
    rotateWorld(hips, X, -lean);
    rotateWorld(this.bone('Spine1'), X, -lean * 0.5 + breath * 2);
    rotateWorld(this.bone('Spine2'), X, lean * 0.3);
    rotateWorld(this.bone('Neck'), X, mix('head') * 0.35);
    rotateWorld(this.bone('Head'), X, mix('head') * 0.65);
    const shoulder = mix('shoulder');
    rotateWorld(this.bone('R_Clavicle'), Z, shoulder);
    rotateWorld(this.bone('L_Clavicle'), Z, -shoulder * 0.5);

    this.legs.forEach((l, i) => {
      const pole = v(i === 0 ? 0.12 : -0.12, 0, -1);
      l.limb.solve(ankles[i], pole, lift.clone().multiply(l.foot));
      setWorldQuat(l.toe, l.toeQuat);
    });

    this.poseArms(from, t, e);
  }

  private poseArms(from: number, t: number, e: number): void {
    const rightQuat = RIGHT_HAND[from].clone().slerp(RIGHT_HAND[from + 1], from === STAGE.set ? t * t : e);
    const leftQuat = LEFT_HAND[from].clone().slerp(LEFT_HAND[from + 1], e);
    const velocity = this.launch ? launchVelocity(this.launch) : new Vector3();
    const rest = new Vector3();

    if (from === STAGE.idle) {
      this.ballPos.lerpVectors(BALL_IDLE, BALL_DIP, e);
      this.ballPos.z += this.give;
    }
    else if (from === STAGE.dip) this.ballPos.lerpVectors(BALL_DIP, BALL_SET, e);
    // tlak: dráha končí přesně v bodě a rychlosti, se kterou míč přebírá simulace
    else if (from === STAGE.set) {
      this.ballPos.copy(hermite(BALL_SET, rest, RELEASE, velocity, DURATION.push, t));
      if (this.launch) this.ballQuat.setFromAxisAngle(X, this.launch.backspin * DURATION.push * 0.5 * t * t).multiply(this.grip);
    }

    const rightShoulder = worldPos(this.right.limb.a);
    const leftShoulder = worldPos(this.left.limb.a);
    const rightRelease = wristOnBall(RELEASE, RIGHT_HAND[STAGE.release]);
    const leftRelease = v(-0.19, 1.9, 4.16);
    const rightFollow = rightShoulder.clone().add(v(-0.02, 0.5, -0.24));
    const leftFollow = v(-0.24, 1.78, 4.13);
    let rightWrist: Vector3;
    let leftWrist: Vector3;
    if (from < STAGE.release) {
      rightWrist = wristOnBall(this.ballPos, rightQuat);
      leftWrist = wristOnBall(this.ballPos, leftQuat);
      if (from === STAGE.set) leftWrist.lerp(leftRelease, e);
    } else if (from === STAGE.release) {
      rightWrist = hermite(rightRelease, velocity.multiplyScalar(0.3), rightFollow, rest, DURATION.follow, t);
      leftWrist = leftRelease.lerp(leftFollow, e);
    } else {
      const rightDown = rightShoulder.clone().add(v(0.09, -0.52, -0.05));
      const leftDown = leftShoulder.clone().add(v(-0.09, -0.52, -0.05));
      const catching = from === STAGE.relaxed;
      rightWrist = catching ? rightDown.lerp(wristOnBall(BALL_IDLE, RIGHT_HAND[STAGE.idle]), e) : rightFollow.lerp(rightDown, e);
      leftWrist = catching ? leftDown.lerp(wristOnBall(BALL_IDLE, LEFT_HAND[STAGE.idle]), e) : leftFollow.lerp(leftDown, e);
      // ruce klesají obloukem před tělem
      const bow = Math.sin(e * Math.PI) * (catching ? 0.08 : 0.22);
      rightWrist.z -= bow;
      leftWrist.z -= bow;
    }

    const overhead = this.stage < STAGE.dip ? 0 : this.stage < STAGE.set ? this.stage - 1 : this.stage <= STAGE.follow ? 1 : from === STAGE.follow ? 1 - e : 0;
    const s = smooth(overhead);
    const rightPole = v(0.5, -0.7, 0.6).lerp(v(0.12, -0.6, -0.8), s);
    const leftPole = v(-0.5, -0.7, 0.6).lerp(v(-0.65, -0.6, -0.45), s);
    this.right.pose(rightWrist, rightQuat, rightPole.normalize(), lerp(RIGHT_CURL[from], RIGHT_CURL[from + 1], e));
    this.left.pose(leftWrist, leftQuat, leftPole.normalize(), lerp(LEFT_CURL[from], LEFT_CURL[from + 1], e));
    for (const s of this.shoulders) s.update();
  }
}
