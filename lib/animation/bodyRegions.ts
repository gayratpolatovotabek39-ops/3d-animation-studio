import { AnimationClip, PropertyBinding, type Object3D } from "three";
import type { BodyPart } from "@/types/scene";
import { boneKey, humanoidBones } from "./retarget";

/**
 * Upper / lower body split for animation lanes ("👕 Yuqori" / "🦵 Oyoq"):
 * lower = the hips and both legs, upper = everything else (spine, arms, head,
 * fingers, tails…). Lets a character walk on one lane and wave on another.
 */

export type Region = "upper" | "lower";

/** Names of the lower-body nodes of a model; null when its legs can't be found (lanes then drive the whole body). */
const lowerCache = new WeakMap<Object3D, Set<string> | null>();

export function lowerBodyNodes(scene: Object3D): Set<string> | null {
  if (lowerCache.has(scene)) return lowerCache.get(scene)!;
  const bones: Object3D[] = [];
  scene.traverse((o) => void ((o as { isBone?: boolean }).isBone && bones.push(o)));
  let hips: Object3D | undefined;
  let legs: Object3D[] = [];
  // By name first (Mixamo, auto-rig, Blender…), then by the skeleton's shape.
  for (const b of bones) {
    const k = boneKey(b.name);
    if (k === "hips" && !hips) hips = b;
    if (k === "upleg.L" || k === "upleg.R") legs.push(b);
  }
  if (!hips || legs.length < 2) {
    scene.updateMatrixWorld(true);
    const found = humanoidBones(bones).byKey;
    hips = found.get("hips");
    legs = ["upleg.L", "upleg.R"].flatMap((k) => (found.has(k) ? [found.get(k)!] : []));
  }
  let out: Set<string> | null = null;
  if (hips && legs.length === 2) {
    out = new Set([hips.name]);
    for (const leg of legs) leg.traverse((o) => void (o.name && out!.add(o.name)));
  }
  lowerCache.set(scene, out);
  return out;
}

/** The regions a lane's body part drives. */
export const regionsOf = (part: BodyPart): Region[] => (part === "upper" ? ["upper"] : part === "lower" ? ["lower"] : ["upper", "lower"]);

const regionCache = new WeakMap<AnimationClip, Map<string, AnimationClip>>();

/** The clip with only the tracks of one body region (cached per clip). */
export function regionClip(clip: AnimationClip, region: Region, lower: Set<string>): AnimationClip {
  let per = regionCache.get(clip);
  if (!per) regionCache.set(clip, (per = new Map()));
  const key = `${region}:${lower.size}`;
  let c = per.get(key);
  if (!c) {
    const tracks = clip.tracks.filter((t) => lower.has(PropertyBinding.parseTrackName(t.name).nodeName) === (region === "lower"));
    c = new AnimationClip(`${clip.name} (${region})`, clip.duration, tracks);
    per.set(key, c);
  }
  return c;
}
