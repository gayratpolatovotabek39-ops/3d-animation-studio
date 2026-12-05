import { Euler, Quaternion, type Object3D } from "three";
import { useAssetStore } from "@/store/assetStore";
import { useSceneStore } from "@/store/sceneStore";
import type { BoneChain, BoneKey, SceneObject, Vec3 } from "@/types/scene";

/**
 * Posing hand-placed bones on the timeline: each bone keeps its turns at
 * frames (on top of its rest pose, or of a wing's / tail's own motion), and
 * the frames between are blended smoothly.
 */

const qa = new Quaternion();
const qb = new Quaternion();
const e = new Euler();
const ease = (t: number) => t * t * (3 - 2 * t);

/** The bone's turn at a frame (identity before any key). */
export function keyRotation(keys: BoneKey[] | undefined, frame: number, out: Quaternion): Quaternion {
  if (!keys?.length) return out.identity();
  if (frame <= keys[0].frame) return out.setFromEuler(e.set(...keys[0].rotation, "XYZ"));
  const last = keys[keys.length - 1];
  if (frame >= last.frame) return out.setFromEuler(e.set(...last.rotation, "XYZ"));
  let i = 0;
  while (keys[i + 1].frame <= frame) i++;
  const a = keys[i], b = keys[i + 1];
  const t = ease((frame - a.frame) / Math.max(1, b.frame - a.frame));
  qa.setFromEuler(e.set(...a.rotation, "XYZ"));
  qb.setFromEuler(e.set(...b.rotation, "XYZ"));
  return out.copy(qa).slerp(qb, t);
}

/**
 * Turn the named bones by their keys at this frame. Each bone's pose before
 * the keys is kept in userData.baseQ, so the posing gizmo can measure its turn.
 */
export function applyBoneKeys(root: Object3D, names: string[], boneKeys: SceneObject["boneKeys"], frame: number) {
  for (const name of names) {
    const bone = root.getObjectByName(name);
    if (!bone) continue;
    const base = (bone.userData.baseQ as Quaternion | undefined) ?? new Quaternion();
    base.copy(bone.quaternion);
    bone.userData.baseQ = base;
    const keys = boneKeys?.[name];
    if (keys?.length) bone.quaternion.multiply(keyRotation(keys, frame, qa));
  }
}

/** The turn a bone has on top of its base pose now (after the gizmo moved it). */
export function boneOffset(bone: Object3D): Vec3 {
  const base = bone.userData.baseQ as Quaternion | undefined;
  const q = base ? qa.copy(base).invert().multiply(bone.quaternion) : qa.copy(bone.quaternion);
  e.setFromQuaternion(q, "XYZ");
  return [e.x, e.y, e.z];
}

/** Every frame that has a bone key (sorted). */
export function boneKeyFrames(obj: SceneObject): number[] {
  const set = new Set<number>();
  for (const keys of Object.values(obj.boneKeys ?? {})) for (const k of keys) set.add(k.frame);
  return [...set].sort((a, b) => a - b);
}

// ---------- where an object's bones live ----------

/** The object's hand-placed bone chains: a model's from its asset, a shape's from itself. */
export function hostChains(obj: SceneObject | undefined): BoneChain[] {
  if (!obj) return [];
  if (obj.type === "model") return useAssetStore.getState().models[obj.modelId]?.boneChains ?? [];
  return obj.boneChains ?? [];
}

/** Save the object's bone chains (autosaved with the project like every edit). */
export function saveHostChains(objectId: string, chains: BoneChain[]) {
  const obj = useSceneStore.getState().objects[objectId];
  if (!obj) return;
  if (obj.type === "model") {
    const asset = useAssetStore.getState().models[obj.modelId];
    if (asset) useAssetStore.getState().putModel({ ...asset, boneChains: chains });
  } else {
    useSceneStore.getState().setBones(objectId, { boneChains: chains });
  }
}

/** Set (or replace) a bone's key at a frame. */
export function setBoneKey(objectId: string, bone: string, frame: number, rotation: Vec3) {
  const obj = useSceneStore.getState().objects[objectId];
  if (!obj) return;
  const keys = (obj.boneKeys?.[bone] ?? []).filter((k) => k.frame !== frame);
  keys.push({ frame, rotation });
  keys.sort((a, b) => a.frame - b.frame);
  useSceneStore.getState().setBones(objectId, { boneKeys: { ...obj.boneKeys, [bone]: keys } });
}

/** Remove every bone's key at a frame (or only one bone's). */
export function deleteBoneKeys(objectId: string, frame: number, bone?: string) {
  const obj = useSceneStore.getState().objects[objectId];
  if (!obj?.boneKeys) return;
  const next: Record<string, BoneKey[]> = {};
  for (const [name, keys] of Object.entries(obj.boneKeys)) {
    const kept = bone && name !== bone ? keys : keys.filter((k) => k.frame !== frame);
    if (kept.length) next[name] = kept;
  }
  useSceneStore.getState().setBones(objectId, { boneKeys: next });
}

/** Keys of bones that no longer exist are dropped (after a chain is deleted or re-drawn shorter). */
export function pruneBoneKeys(objectId: string, names: string[]) {
  const obj = useSceneStore.getState().objects[objectId];
  if (!obj?.boneKeys) return;
  const next = Object.fromEntries(Object.entries(obj.boneKeys).filter(([n]) => names.includes(n)));
  if (Object.keys(next).length !== Object.keys(obj.boneKeys).length) useSceneStore.getState().setBones(objectId, { boneKeys: next });
}
