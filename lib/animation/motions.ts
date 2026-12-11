import { AnimationClip } from "three";
import { captureRig, retargetClip } from "@/lib/animation/retarget";
import { formatFromName, MAX_MODEL_BYTES, parseSource, usableClips, type LoadedModel } from "@/lib/models/modelLoader";
import type { ModelAsset, MotionAsset } from "@/types/scene";

/**
 * Motion library: animation files (Mixamo FBX: walk, jump, fall…) imported
 * once and played by any humanoid character. A strip plays a motion when its
 * clip is "motion:<id>"; the clip is retargeted to each character on demand.
 */

export const MOTION_ACCEPT = ".fbx,.glb,.gltf";
const PREFIX = "motion:";

export const motionClipName = (id: string) => `${PREFIX}${id}`;
export const motionIdOf = (clip: string) => (clip.startsWith(PREFIX) ? clip.slice(PREFIX.length) : null);

/** Clips that read as a cycle loop by default; one-shots (jump, fall, turn) hold their last pose. */
const LOOPING = /walk|run|jog|idle|sneak|swim|dance|crawl|breath|march|fly|sprint|loop/i;
export const motionLoops = (m: MotionAsset) => LOOPING.test(m.name);

const round = (v: number) => Math.round(v * 1e5) / 1e5;

/** Read an animation file into one motion per clip it contains. */
export async function createMotionAssets(file: File): Promise<MotionAsset[]> {
  const format = formatFromName(file.name);
  if (!format) throw new Error(`${file.name}: use an .fbx, .glb or .gltf file.`);
  if (file.size > MAX_MODEL_BYTES) throw new Error(`${file.name}: larger than 1 GB.`);
  // Object URL, not a data URL: a big file as base64 would not fit in one string.
  const src = URL.createObjectURL(file);
  const parsed = await parseSource({ name: file.name, format, src }).finally(() => URL.revokeObjectURL(src));
  const clips = usableClips(parsed.animations);
  if (!clips.length) throw new Error(`${file.name}: no animation in this file.`);
  const rig = captureRig(parsed.scene);
  if (rig.nodes.length < 5) throw new Error(`${file.name}: no skeleton in this file.`);
  const base = file.name.replace(/\.[^.]+$/, "").replace(/_/g, " ").trim();
  return clips.map((clip, i) => {
    const json = AnimationClip.toJSON(clip) as { tracks: { values: number[] }[] };
    for (const t of json.tracks) t.values = Array.from(t.values, round); // smaller project files
    const named = clip.name && !/mixamo\.com|^take ?\d*$|^animation/i.test(clip.name);
    return {
      id: `motion-${crypto.randomUUID().slice(0, 8)}`,
      name: named ? clip.name : clips.length > 1 ? `${base} ${i + 1}` : base,
      duration: clip.duration,
      clip: json,
      rig,
    };
  });
}

const parsedClips = new WeakMap<MotionAsset, AnimationClip>();
const retargeted = new WeakMap<LoadedModel, Map<MotionAsset, AnimationClip | null>>();

/** The motion's clip retargeted onto this model (null: the model has no humanoid skeleton). */
export function motionClipFor(loaded: LoadedModel, motion: MotionAsset): AnimationClip | null {
  let perModel = retargeted.get(loaded);
  if (!perModel) retargeted.set(loaded, (perModel = new Map()));
  if (perModel.has(motion)) return perModel.get(motion)!;
  let clip = parsedClips.get(motion);
  if (!clip) parsedClips.set(motion, (clip = AnimationClip.parse(motion.clip as Parameters<typeof AnimationClip.parse>[0])));
  let out: AnimationClip | null = null;
  try {
    out = retargetClip(clip, motion.rig, loaded.rig);
  } catch (err) {
    console.warn(`Could not retarget "${motion.name}"`, err);
  }
  perModel.set(motion, out);
  return out;
}

/** Name to show for a strip's clip. */
export function clipLabel(clip: string, motions: Record<string, MotionAsset>) {
  const id = motionIdOf(clip);
  return id ? (motions[id]?.name ?? "missing motion") : clip;
}

/** Seconds of a strip's clip (0 if unknown). */
export function clipDuration(clip: string, asset: ModelAsset | undefined, motions: Record<string, MotionAsset>) {
  const id = motionIdOf(clip);
  if (id) return motions[id]?.duration ?? 0;
  return asset?.clips.find((c) => c.name === clip)?.duration ?? 0;
}
