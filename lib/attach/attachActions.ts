import { Box3, Euler, Matrix4, Quaternion, Vector3, type Mesh } from "three";
import { newStrip } from "@/lib/models/strips";
import { STEP_UP, supportAt } from "@/lib/physics/ground";
import { useAssetStore } from "@/store/assetStore";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import type { DropPose, HoldPose, SceneObject, ShowRange, Vec3 } from "@/types/scene";
import { anchorMatrix, getObject3D, worldTransform } from "./registry";

/**
 * Attaching objects to each other ("where") and showing them only for part
 * of the timeline ("when"). Used by the node editor and the Properties panel.
 */

/** Cameras keep their own aim system, so they take no part in attaching. */
export const canLink = (o: SceneObject | undefined) => !!o && o.type !== "camera";

/** Would attaching child → parent make a loop (parent already hangs on child)? */
export function makesLoop(childId: string, parentId: string): boolean {
  const { objects } = useSceneStore.getState();
  for (let id: string | undefined = parentId, n = 0; id && n < 100; n++) {
    if (id === childId) return true;
    id = objects[id]?.attach?.parentId;
  }
  return false;
}

/**
 * Attach `childId` to `parentId` (optionally to a bone). The child jumps onto
 * that spot; move it afterwards to set the offset. Lights stay where they
 * were placed instead (their offset is measured from the spot).
 */
export function attachTo(childId: string, parentId: string, bone: string | null = null) {
  const scene = useSceneStore.getState();
  const child = scene.objects[childId];
  if (!canLink(child) || !canLink(scene.objects[parentId]) || makesLoop(childId, parentId)) return false;
  // Keep how it follows (and its grab / drop frames) when only the bone changes.
  const same = child.attach?.parentId === parentId ? child.attach : null;
  if (child.type === "light") {
    // A light stays exactly where it was placed: its offset from the spot is
    // measured so it keeps its world position (and aim) and moves on with it.
    const local = offsetFromSpot(childId, parentId, bone, same?.follow ?? "all");
    if (local) scene.updateTransform(childId, local);
  } else if (!same) {
    // A fresh attach (not just a bone change) starts right on the spot.
    scene.updateTransform(childId, { position: [0, 0, 0] });
  }
  scene.setAttach(childId, same ? { ...same, bone } : { parentId, bone });
  return true;
}

/**
 * The object's current world pose expressed relative to a spot (parent bone
 * or origin), i.e. the local transform that keeps it where it is now.
 */
function offsetFromSpot(
  childId: string,
  parentId: string,
  bone: string | null,
  follow: "all" | "position",
): { position: Vec3; rotation: Vec3 } | null {
  const child = getObject3D(childId);
  const anchor = new Matrix4();
  if (!child || !anchorMatrix(parentId, bone, anchor, follow)) return null;
  child.updateWorldMatrix(true, false);
  const local = anchor.invert().multiply(child.matrixWorld);
  const p = new Vector3(), q = new Quaternion(), s = new Vector3();
  local.decompose(p, q, s);
  const e = new Euler().setFromQuaternion(q, "XYZ");
  return { position: p.toArray() as Vec3, rotation: [e.x, e.y, e.z] };
}

/** Change how an attached object moves with its spot (keeps its offset). */
export function setFollow(childId: string, follow: "all" | "position") {
  const scene = useSceneStore.getState();
  const a = scene.objects[childId]?.attach;
  if (!a) return;
  // A light keeps its place when the spot's turning stops (or starts) counting.
  if (scene.objects[childId].type === "light") {
    const local = offsetFromSpot(childId, a.parentId, a.bone, follow);
    if (local) scene.updateTransform(childId, local);
  }
  scene.setAttach(childId, { ...a, follow });
}

/** Detach and leave the object where it is in the world. */
export function detach(childId: string) {
  const scene = useSceneStore.getState();
  const child = scene.objects[childId];
  if (!child?.attach) return;
  const world = worldTransform(childId);
  const parent = scene.objects[child.attach.parentId];
  scene.setAttach(childId, null);
  if (world) scene.updateTransform(childId, world);
  else if (parent)
    scene.updateTransform(childId, { position: child.position.map((v, i) => v + parent.position[i]) as Vec3 });
}

// ---------- grab and drop on the timeline (ushlash / tashlash) ----------

/** Current world pose of an object as drawn in the viewport. */
function worldPose(id: string): HoldPose | null {
  const w = worldTransform(id);
  return w ? { position: w.position, rotation: w.rotation, scale: w.scale } : null;
}

/** The object's bounds in its own space (from what the viewport draws). */
function localBounds(id: string): Box3 | null {
  const o = getObject3D(id);
  if (!o) return null;
  o.updateWorldMatrix(true, true);
  const inv = new Matrix4().copy(o.matrixWorld).invert();
  const box = new Box3();
  const m = new Matrix4();
  o.traverse((c) => {
    const mesh = c as Mesh;
    if (!mesh.isMesh || c.userData.editorOnly || !mesh.geometry) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    box.union(mesh.geometry.boundingBox!.clone().applyMatrix4(m.multiplyMatrices(inv, mesh.matrixWorld)));
  });
  return box.isEmpty() ? null : box;
}

/**
 * How a dropped object comes to rest: its longest side turns flat (a sword
 * lies down instead of standing on its tip) and it sits on the ground or on a
 * solid surface under the hand.
 */
export function restingPose(id: string, pose: HoldPose): DropPose {
  const q = new Quaternion().setFromEuler(new Euler(...pose.rotation, "XYZ"));
  const box = localBounds(id);
  const scale = new Vector3(...pose.scale);
  let rest = q.clone();
  if (box) {
    const size = box.getSize(new Vector3()).multiply(scale).toArray().map(Math.abs);
    const axis = size.indexOf(Math.max(...size));
    const along = new Vector3().setComponent(axis, 1).applyQuaternion(q);
    const flat = new Vector3(along.x, 0, along.z);
    if (flat.lengthSq() < 1e-4) flat.set(Math.sin(pose.rotation[1]), 0, Math.cos(pose.rotation[1]));
    // Turn the long side onto the floor (only if it isn't already nearly flat).
    if (Math.abs(along.y) > 0.35) rest = new Quaternion().setFromUnitVectors(along.normalize(), flat.normalize()).multiply(q);
  }
  // Lowest point once lying there, below the object's origin.
  let low = 0;
  if (box) {
    const c = new Vector3();
    low = Infinity;
    for (let i = 0; i < 8; i++) {
      c.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
      low = Math.min(low, c.multiply(scale).applyQuaternion(rest).y);
    }
  }
  const { objects } = useSceneStore.getState();
  const floor = supportAt(objects, pose.position[0], pose.position[2], pose.position[1] - STEP_UP, id);
  const e = new Euler().setFromQuaternion(rest, "XYZ");
  return {
    ...pose,
    restY: Math.min(pose.position[1], floor - low),
    restRotation: [e.x, e.y, e.z],
  };
}

/**
 * ✋ The character picks the object up at this frame: until then it lies where
 * it is now; from here it is in the hand (spot `bone`).
 */
export function grabAt(childId: string, parentId: string, bone: string | null, frame: number) {
  const scene = useSceneStore.getState();
  const child = scene.objects[childId];
  if (!child) return false;
  // Where it lies now, before the grab (the world pose, also when it hangs on something else).
  const before = worldPose(childId) ?? { position: [...child.position], rotation: [...child.rotation], scale: [...child.scale] };
  if (!attachTo(childId, parentId, bone)) return false;
  const a = useSceneStore.getState().objects[childId]?.attach;
  if (!a) return false;
  const to = a.to != null && a.to > frame ? a.to : null;
  scene.setAttach(childId, { ...a, from: frame, before, to, dropped: to != null ? a.dropped : null });
  return true;
}

/** 🫳 The character lets go at this frame: the object falls from the hand and lies on the ground. */
export function dropAt(childId: string, frame: number) {
  const scene = useSceneStore.getState();
  const a = scene.objects[childId]?.attach;
  if (!a) return false;
  if (a.from != null && frame <= a.from) return false;
  // Measure where it is in the hand right now (the viewport shows this frame).
  const held = worldPose(childId);
  if (!held) return false;
  scene.setAttach(childId, { ...a, to: frame, dropped: restingPose(childId, held) });
  return true;
}

/** Hold for the whole timeline again (no grab / drop frames). */
export function clearHoldTimes(childId: string) {
  const scene = useSceneStore.getState();
  const a = scene.objects[childId]?.attach;
  if (!a) return;
  scene.setAttach(childId, { parentId: a.parentId, bone: a.bone, ...(a.follow ? { follow: a.follow } : {}) });
}

/** Detach every object hanging on one of these (before they are deleted). */
export function detachChildrenOf(ids: string[]) {
  const { objects } = useSceneStore.getState();
  for (const o of Object.values(objects)) if (o.attach && ids.includes(o.attach.parentId)) detach(o.id);
}

const SHOW_STRIP = "strip-show-";

/**
 * Show the object only between two frames (null = always). For models with
 * their own animation (fire, explosion…) the animation is laid on the
 * timeline to start when the object appears and loop until it disappears.
 */
export function setShowRange(id: string, range: ShowRange | null) {
  const scene = useSceneStore.getState();
  const obj = scene.objects[id];
  if (!obj) return;
  const fixed = range && {
    start: Math.round(Math.min(range.start, range.end)),
    end: Math.round(Math.max(range.start, range.end)),
  };
  scene.setShow(id, fixed);
  if (obj.type !== "model") return;
  const own = obj.strips.filter((s) => !s.id.startsWith(SHOW_STRIP));
  const clip = useAssetStore.getState().models[obj.modelId]?.clips[0];
  // Only when the model brings its own animation and nothing else was placed by hand.
  if (!clip || own.length) return;
  loopOwnClip(id, fixed);
}

/**
 * Play a model's own animation in a loop over a frame range (default: the
 * whole timeline). Effects such as fire or explosions need this to move at all.
 */
export function loopOwnClip(id: string, range: ShowRange | null = null) {
  const scene = useSceneStore.getState();
  const obj = scene.objects[id];
  if (obj?.type !== "model") return;
  const clip = useAssetStore.getState().models[obj.modelId]?.clips[0];
  if (!clip) return;
  const ed = useEditorStore.getState();
  const r = range ?? { start: ed.frameStart, end: ed.frameEnd };
  const strip = newStrip(clip.name, r.start, r.end - r.start + 1, { loop: true });
  scene.setStrips(id, [
    ...obj.strips.filter((s) => !s.id.startsWith(SHOW_STRIP)),
    { ...strip, id: `${SHOW_STRIP}${strip.id.slice(6)}` },
  ]);
}

/** Default "when": from the current frame, for 3 seconds. */
export function defaultShowRange(): ShowRange {
  const ed = useEditorStore.getState();
  return { start: ed.currentFrame, end: Math.min(ed.frameEnd, ed.currentFrame + ed.fps * 3) };
}
