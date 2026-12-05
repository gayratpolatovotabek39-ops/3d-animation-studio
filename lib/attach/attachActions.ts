import { newStrip } from "@/lib/models/strips";
import { useAssetStore } from "@/store/assetStore";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import type { SceneObject, ShowRange, Vec3 } from "@/types/scene";
import { worldTransform } from "./registry";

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
 * that spot; move it afterwards to set the offset.
 */
export function attachTo(childId: string, parentId: string, bone: string | null = null) {
  const scene = useSceneStore.getState();
  const child = scene.objects[childId];
  if (!canLink(child) || !canLink(scene.objects[parentId]) || makesLoop(childId, parentId)) return false;
  const zero: Vec3 = [0, 0, 0];
  // A fresh attach (not just a bone change) starts right on the spot.
  if (child.attach?.parentId !== parentId) scene.updateTransform(childId, { position: zero });
  // Keep how it follows when only the bone changes.
  const follow = child.attach?.parentId === parentId ? child.attach.follow : undefined;
  scene.setAttach(childId, { parentId, bone, ...(follow ? { follow } : {}) });
  return true;
}

/** Change how an attached object moves with its spot (keeps its offset). */
export function setFollow(childId: string, follow: "all" | "position") {
  const scene = useSceneStore.getState();
  const a = scene.objects[childId]?.attach;
  if (a) scene.setAttach(childId, { ...a, follow });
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
