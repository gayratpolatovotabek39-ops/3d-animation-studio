/**
 * Imported skins can carry influences that point at bones that do not exist
 * (a joint index ≥ the skeleton's bone count, a NaN / fractional index from a
 * broken exporter). three.js reads `skeleton.bones[index].matrixWorld` without
 * a check in `SkinnedMesh.applyBoneTransform`, which every CPU skinning path
 * uses: bounding box / sphere (Box3.setFromObject on import, frustum culling),
 * raycasting and getVertexPosition. One bad index made the import throw.
 *
 * `installSafeSkinning()` replaces that method (once, for every SkinnedMesh)
 * with the same computation that skips an influence whose bone or inverse is
 * missing or whose weight is not finite. Valid skins give exactly the same
 * result as three.js. The skin data itself is NOT changed: the invalid
 * influences stay in the file so Weight Repair can report and fix them.
 *
 * `findInvalidBoneIndices(root)` counts such vertices per mesh (for a warning).
 */
import { type AnimationClip, type Bone, Matrix4, type Object3D, PropertyBinding, SkinnedMesh, Vector4, type Vector3 } from "three";

const _base = new Vector4();
const _idx = new Vector4();
const _w = new Vector4();
const _v4 = new Vector4();
const _m = new Matrix4();

let installed = false;

/** three.js's own (unchecked) method, kept for reference and tests. */
export const threeApplyBoneTransform = SkinnedMesh.prototype.applyBoneTransform;

/** A bone index that addresses a real bone of `bones` (an integer in range). */
const usable = (b: number, count: number) => Number.isInteger(b) && b >= 0 && b < count;

function safeApplyBoneTransform<T extends Vector3 | Vector4>(this: SkinnedMesh, index: number, target: T): T {
  const skeleton = this.skeleton;
  const geometry = this.geometry;
  _idx.fromBufferAttribute(geometry.attributes.skinIndex as never, index);
  _w.fromBufferAttribute(geometry.attributes.skinWeight as never, index);
  const isV4 = (target as Vector4).isVector4 === true;
  if (isV4) {
    _base.copy(target as Vector4);
    (target as Vector4).set(0, 0, 0, 0);
  } else {
    _base.set(target.x, target.y, target.z, 1);
    (target as Vector3).set(0, 0, 0);
  }
  _base.applyMatrix4(this.bindMatrix);
  const bones = skeleton?.bones ?? [];
  const inverses = skeleton?.boneInverses ?? [];
  for (let i = 0; i < 4; i++) {
    const weight = _w.getComponent(i);
    if (weight === 0 || !Number.isFinite(weight)) continue;
    const b = _idx.getComponent(i);
    if (!usable(b, bones.length) || !bones[b] || !inverses[b]) continue; // no such bone: no contribution
    _m.multiplyMatrices(bones[b].matrixWorld, inverses[b]);
    (target as Vector4).addScaledVector(_v4.copy(_base).applyMatrix4(_m) as never, weight);
  }
  if (isV4) (target as Vector4).w = _base.w;
  return target.applyMatrix4(this.bindMatrixInverse) as T;
}

/** Make every SkinnedMesh's CPU skinning tolerate bone indices that point at no bone. Idempotent. */
export function installSafeSkinning() {
  if (installed) return;
  installed = true;
  (SkinnedMesh.prototype as unknown as { applyBoneTransform: typeof safeApplyBoneTransform }).applyBoneTransform = safeApplyBoneTransform;
}

export interface InvalidBoneReport {
  mesh: string;
  /** Vertices with at least one weighted influence on a bone that does not exist. */
  vertices: number;
  boneCount: number;
}

/** Skinned meshes under `root` whose skin refers to bones they do not have. Read-only. */
export function findInvalidBoneIndices(root: Object3D): InvalidBoneReport[] {
  const out: InvalidBoneReport[] = [];
  root.traverse((o) => {
    const m = o as SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    const si = m.geometry?.attributes?.skinIndex;
    const sw = m.geometry?.attributes?.skinWeight;
    if (!si || !sw) return;
    const count = m.skeleton?.bones?.length ?? 0;
    let bad = 0;
    for (let v = 0; v < si.count; v++)
      for (let k = 0; k < 4; k++) {
        const w = sw.getComponent(v, k);
        if (w !== 0 && !usable(si.getComponent(v, k), count)) {
          bad++;
          break;
        }
      }
    if (bad) out.push({ mesh: m.name || m.uuid, vertices: bad, boneCount: count });
  });
  return out;
}

/**
 * Bones without a name ("" from GLTFLoader / FBXLoader). The editor keys bones by
 * name (Rig Studio lists, selection, painting, bone moves, mirror pairs, saved
 * weight repairs), so several "" bones collided. Each gets a stable unique name,
 * `Bone_<n>` in scene order (the same file always gives the same names); the
 * original is kept in `userData.originalName` and `userData.generatedName` is set.
 *
 * Tracks of this file's own clips that addressed such a bone by uuid (GLTFLoader
 * does that for unnamed nodes) are renamed to match, so they keep working on
 * copies of the scene (which get new uuids). Returns how many bones were named.
 */
export function nameUnnamedBones(root: Object3D, clips: AnimationClip[] = []): number {
  const bones: Bone[] = [];
  const seen = new Set<Object3D>();
  const add = (b: Object3D | undefined | null) => {
    if (b && (b as Bone).isBone && !seen.has(b)) {
      seen.add(b);
      bones.push(b as Bone);
    }
  };
  root.traverse((o) => {
    add(o);
    const m = o as SkinnedMesh;
    if (m.isSkinnedMesh) for (const b of m.skeleton?.bones ?? []) add(b);
  });
  const used = new Set<string>();
  root.traverse((o) => {
    if (o.name) used.add(o.name);
  });
  for (const b of bones) if (b.name) used.add(b.name);
  const renamed = new Map<string, string>(); // uuid → new name
  let n = 0;
  for (const b of bones) {
    if (b.name.trim()) continue;
    let name: string;
    do name = `Bone_${n++}`;
    while (used.has(name));
    used.add(name);
    b.userData.originalName = b.name;
    b.userData.generatedName = true;
    renamed.set(b.uuid, name);
    b.name = name;
  }
  if (renamed.size)
    for (const clip of clips)
      for (const t of clip.tracks) {
        const parsed = PropertyBinding.parseTrackName(t.name);
        const to = renamed.get(parsed.nodeName);
        if (to) t.name = to + t.name.slice(parsed.nodeName.length);
      }
  return renamed.size;
}
