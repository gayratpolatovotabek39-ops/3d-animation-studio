import { bakePathKeys } from "@/lib/trajectory";
import { useAssetStore } from "@/store/assetStore";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";
import { hasTimelineSelection, useTimelineStore } from "@/store/timelineStore";
import type { ClipStrip, Keyframe, Trajectory } from "@/types/scene";

/**
 * Copy / paste on the timeline (Ctrl+C / Ctrl+V / Ctrl+X / Delete): keyframes,
 * animation strips and the trajectory of the selected object. Pasting puts the
 * earliest copied item at the current frame, on the active object (it can be
 * another character: the same walk or path for it).
 */

interface TimelineClipboard {
  keys: Keyframe[];
  strips: ClipStrip[];
  path: Trajectory | null;
  /** Earliest frame of what was copied. */
  from: number;
}

let clip: TimelineClipboard | null = null;

export const hasTimelineClipboard = () => !!clip;

/** Copy the picked timeline items. Returns how many were copied. */
export function copyTimeline(): number {
  if (!hasTimelineSelection()) return 0;
  const sel = useTimelineStore.getState();
  const obj = useSceneStore.getState().objects[sel.objectId!];
  if (!obj) return 0;
  const keys = (obj.keyframes ?? []).filter((k) => sel.keys.includes(k.frame)).map((k) => structuredClone(k));
  const strips = obj.type === "model" ? obj.strips.filter((s) => sel.strips.includes(s.id)).map((s) => structuredClone(s)) : [];
  const path = sel.path && obj.path ? structuredClone(obj.path) : null;
  const frames = [...keys.map((k) => k.frame), ...strips.map((s) => s.startFrame), ...(path ? [path.startFrame] : [])];
  if (!frames.length) return 0;
  clip = { keys, strips, path, from: Math.min(...frames) };
  return keys.length + strips.length + (path ? 1 : 0);
}

/** Paste at the current frame onto the active object (or the one the items came from). */
export function pasteTimeline(): boolean {
  if (!clip) return false;
  const scene = useSceneStore.getState();
  const targetId = useSelectionStore.getState().selectedId ?? useTimelineStore.getState().objectId;
  const target = targetId ? scene.objects[targetId] : undefined;
  if (!target) return false;
  const shift = useEditorStore.getState().currentFrame - clip.from;
  let pastedKeys: number[] = [];
  let pastedStrips: string[] = [];
  let pastedPath = false;

  // Trajectory first: setting a path regenerates its own keys.
  if (clip.path) {
    const p = clip.path;
    scene.setPath(target.id, { ...p, startFrame: p.startFrame + shift, endFrame: p.endFrame + shift });
    pastedPath = true;
  }
  if (clip.keys.length) {
    const fresh = useSceneStore.getState().objects[target.id]!;
    // Pasted keys become hand-made keys (no longer tied to a path or a physics bake).
    const keys: Keyframe[] = clip.keys.map((k) => {
      const key: Keyframe = { ...k, frame: k.frame + shift };
      delete key.fromPath;
      delete key.fromPhysics;
      return key;
    });
    const frames = new Set(keys.map((k) => k.frame));
    scene.setKeyframes(
      target.id,
      [...(fresh.keyframes ?? []).filter((k) => !frames.has(k.frame)), ...keys].sort((a, b) => a.frame - b.frame),
    );
    pastedKeys = [...frames];
  }
  if (clip.strips.length && target.type === "model") {
    const asset = useAssetStore.getState().models[target.modelId];
    // A strip needs its clip on this model (Motion library clips work on any character).
    const usable = clip.strips.filter((s) => s.clip.startsWith("motion:") || asset?.clips.some((c) => c.name === s.clip));
    const strips = usable.map((s) => ({ ...s, id: `strip-${crypto.randomUUID().slice(0, 8)}`, startFrame: s.startFrame + shift }));
    const fresh = useSceneStore.getState().objects[target.id];
    if (strips.length && fresh?.type === "model") scene.setStrips(target.id, [...fresh.strips, ...strips]);
    pastedStrips = strips.map((s) => s.id);
  }
  // Keep the path keys in step when keys were pasted onto an object with a path.
  const after = useSceneStore.getState().objects[target.id];
  if (after?.path && pastedKeys.length) scene.setKeyframes(target.id, bakePathKeys(after, after.path));
  useTimelineStore.getState().setSelection(target.id, pastedKeys, pastedStrips, pastedPath);
  return pastedKeys.length + pastedStrips.length + (pastedPath ? 1 : 0) > 0;
}

/** Delete the picked timeline items. */
export function deleteTimeline(): boolean {
  if (!hasTimelineSelection()) return false;
  const sel = useTimelineStore.getState();
  const scene = useSceneStore.getState();
  const obj = scene.objects[sel.objectId!];
  if (!obj) return false;
  if (sel.path && obj.path) scene.setPath(obj.id, null);
  if (sel.keys.length) {
    const fresh = useSceneStore.getState().objects[obj.id]!;
    scene.setKeyframes(obj.id, (fresh.keyframes ?? []).filter((k) => !sel.keys.includes(k.frame)));
  }
  if (sel.strips.length && obj.type === "model") scene.setStrips(obj.id, obj.strips.filter((s) => !sel.strips.includes(s.id)));
  useTimelineStore.getState().setSelection(obj.id, [], [], false);
  return true;
}

/** Ctrl+X on the timeline. */
export function cutTimeline(): boolean {
  return copyTimeline() > 0 && deleteTimeline();
}

/** The timeline has the keyboard: it was clicked last and something is picked (or can be pasted). */
export const timelineHasFocus = () => useTimelineStore.getState().active;
