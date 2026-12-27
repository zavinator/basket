import { Bone, Matrix4, Object3D, Quaternion, Skeleton, Vector3, type SkinnedMesh } from 'three';

const m = new Matrix4();
const q1 = new Quaternion();
const q2 = new Quaternion();
const v1 = new Vector3();
const v2 = new Vector3();
const v3 = new Vector3();

/** Natočení, jehož osa X je `x` a osa Y leží v rovině `x`, `y`. */
export function basis(x: Vector3, y: Vector3, out = new Quaternion()): Quaternion {
  v1.copy(x).normalize();
  v3.crossVectors(v1, y).normalize();
  v2.crossVectors(v3, v1);
  return out.setFromRotationMatrix(m.makeBasis(v1, v2, v3));
}

export function worldPos(o: Object3D, out = new Vector3()): Vector3 {
  return out.setFromMatrixPosition(o.matrixWorld);
}

export function worldQuat(o: Object3D, out = new Quaternion()): Quaternion {
  return o.getWorldQuaternion(out);
}

/** Nastaví kosti natočení ve světě. Předky si `worldQuat` přepočítá sám, matice kosti a jejích potomků čekají na `updateMatrixWorld`. */
export function setWorldQuat(bone: Object3D, q: Quaternion): void {
  bone.quaternion.copy(worldQuat(bone.parent!, q1).invert()).multiply(q);
}

/** Pootočí kost kolem osy zadané ve světě. */
export function rotateWorld(bone: Object3D, axis: Vector3, angle: number): void {
  setWorldQuat(bone, worldQuat(bone, q2).premultiply(new Quaternion().setFromAxisAngle(axis, angle)));
}

/**
 * Pomocná kost v kloubu, která se natáčí jen o polovinu. Kůže, kterou si dříve dělily přímo rodič a kost,
 * přechází přes ni; bez ní by se při velkém zvednutí paže rameno zaškrtilo.
 */
export class JointHelper {
  private readonly helper = new Bone();
  private readonly rest: Quaternion;

  constructor(private readonly bone: Bone, meshes: SkinnedMesh[]) {
    this.rest = bone.quaternion.clone();
    this.helper.position.copy(bone.position);
    this.helper.scale.copy(bone.scale);
    bone.parent!.add(this.helper);
    for (const mesh of meshes) {
      const { bones, boneInverses } = mesh.skeleton;
      const joint = bones.indexOf(bone);
      if (joint < 0) continue;
      const helper = bones.length;
      const skeleton = new Skeleton([...bones, this.helper], [...boneInverses, boneInverses[joint].clone()]);
      const below = new Set<number>();
      bone.traverse((o) => below.add(bones.indexOf(o as Bone)));
      const index = mesh.geometry.getAttribute('skinIndex');
      const weight = mesh.geometry.getAttribute('skinWeight');
      for (let i = 0; i < index.count; i++) {
        const slots = [0, 1, 2, 3];
        const own = slots.find((k) => index.getComponent(i, k) === joint && weight.getComponent(i, k) > 0);
        const others = slots.filter((k) => k !== own && !below.has(index.getComponent(i, k)) && weight.getComponent(i, k) > 0);
        if (own === undefined || !others.length) continue;
        const w = weight.getComponent(i, own);
        const rest = others.reduce((sum, k) => sum + weight.getComponent(i, k), 0);
        const share = w / (w + rest);
        if (share < 0.5) {
          index.setComponent(i, own, helper);
          weight.setComponent(i, own, 2 * w);
          for (const k of others) weight.setComponent(i, k, weight.getComponent(i, k) * ((rest - w) / rest));
        } else {
          weight.setComponent(i, own, w - rest);
          others.forEach((k, n) => weight.setComponent(i, k, n ? 0 : 2 * rest));
          index.setComponent(i, others[0], helper);
        }
      }
      mesh.bind(skeleton, mesh.bindMatrix);
    }
  }

  update(): void {
    this.helper.quaternion.slerpQuaternions(this.rest, this.bone.quaternion, 0.5);
    this.helper.updateMatrixWorld(true);
  }
}

/** Dvoukostní inverzní kinematika (paže nebo noha). */
export class Limb {
  private readonly lengthA: number;
  private readonly lengthB: number;
  private readonly offsetA: Quaternion;
  private readonly offsetB: Quaternion;
  private readonly offsetEnd: Quaternion;

  constructor(readonly a: Bone, readonly b: Bone, readonly end: Bone) {
    const pa = worldPos(a);
    const pb = worldPos(b);
    const pe = worldPos(end);
    const da = pb.clone().sub(pa);
    const db = pe.clone().sub(pb);
    this.lengthA = da.length();
    this.lengthB = db.length();
    const axis = new Vector3().crossVectors(da, db);
    this.offsetA = basis(da, axis).invert().multiply(worldQuat(a));
    this.offsetB = basis(db, axis).invert().multiply(worldQuat(b));
    this.offsetEnd = worldQuat(b).invert().multiply(worldQuat(end));
  }

  /** Délka natažené končetiny [m]. */
  get length(): number {
    return this.lengthA + this.lengthB;
  }

  /** Přesune konec končetiny do `target`, kloub se ohne směrem `pole`, konec dostane natočení `endQuat`. */
  solve(target: Vector3, pole: Vector3, endQuat: Quaternion, twistShare = 0): void {
    const start = worldPos(this.a);
    const dir = target.clone().sub(start);
    const reach = Math.min(dir.length(), (this.lengthA + this.lengthB) * 0.998);
    dir.normalize();
    const side = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
    const cos = (this.lengthA ** 2 + reach ** 2 - this.lengthB ** 2) / (2 * this.lengthA * reach);
    const sin = Math.sqrt(Math.max(0, 1 - cos * cos));
    const da = dir.clone().multiplyScalar(cos).addScaledVector(side, sin);
    const db = dir.clone().multiplyScalar(reach).addScaledVector(da, -this.lengthA).normalize();
    const axis = side.cross(dir);
    setWorldQuat(this.a, basis(da, axis).multiply(this.offsetA));
    const forearm = basis(db, axis).multiply(this.offsetB);
    if (twistShare) {
      // část přetočení zápěstí převezme předloktí, jinak by se kůže zaškrtila
      const natural = forearm.clone().multiply(this.offsetEnd);
      const delta = endQuat.clone().multiply(natural.invert());
      if (delta.w < 0) delta.set(-delta.x, -delta.y, -delta.z, -delta.w);
      const twist = 2 * Math.atan2(delta.x * db.x + delta.y * db.y + delta.z * db.z, delta.w);
      forearm.premultiply(new Quaternion().setFromAxisAngle(db, twist * twistShare));
    }
    setWorldQuat(this.b, forearm);
    setWorldQuat(this.end, endQuat);
    this.a.updateMatrixWorld(true);
  }
}
