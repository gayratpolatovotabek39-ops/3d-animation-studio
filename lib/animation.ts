import type { Easing, Keyframe, SceneObject, Vec3 } from "@/types/scene";
import { samplePath } from "@/lib/trajectory";

export interface TransformSample {
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
}

const ease = (t: number, e: Easing) =>
  e === "constant" ? 0 : e === "ease" ? t * t * (3 - 2 * t) : t; // smoothstep for "ease"

const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** Interpolated transform at `frame`; holds the first/last key outside the keyed range. */
export function evaluateKeyframes(keys: Keyframe[], frame: number): TransformSample | null {
  if (!keys.length) return null;
  if (frame <= keys[0].frame) return keys[0];
  const last = keys[keys.length - 1];
  if (frame >= last.frame) return last;
  let i = 0;
  while (keys[i + 1].frame <= frame) i++;
  const a = keys[i], b = keys[i + 1];
  const t = ease((frame - a.frame) / (b.frame - a.frame), a.easing);
  return {
    position: lerp3(a.position, b.position, t),
    rotation: lerp3(a.rotation, b.rotation, t),
    scale: lerp3(a.scale, b.scale, t),
  };
}

/**
 * Keys that drive the object. Once physics has been baked, the baked keys take over
 * completely (hand-made keys come back when the bake is cleared).
 */
export function activeKeys(obj: SceneObject): Keyframe[] {
  const keys = obj.keyframes ?? [];
  return keys.some((k) => k.fromPhysics) ? keys.filter((k) => k.fromPhysics) : keys;
}

/** True when the object's motion currently comes from a physics bake. */
export const isPhysicsBaked = (obj: SceneObject) => !!obj.keyframes?.some((k) => k.fromPhysics);

/**
 * Where the object is at `frame`: keyframes first, then its trajectory on top
 * (drives X/Z and heading). Null when nothing animates it.
 */
export function poseAt(obj: SceneObject, frame: number): { position: Vec3; rotation: Vec3; scale?: Vec3 } | null {
  const keys = activeKeys(obj);
  const k = keys.length ? evaluateKeyframes(keys, frame) : null;
  const position: Vec3 = k ? [...k.position] : [...obj.position];
  const rotation: Vec3 = k ? [...k.rotation] : [...obj.rotation];
  // A physics bake already contains the whole motion, so the path is ignored.
  const s = obj.path && !isPhysicsBaked(obj) ? samplePath(obj.path, frame) : null;
  if (s && obj.path) {
    position[0] = s.x; // keep the (keyed) height
    position[2] = s.z;
    // Cameras look down -Z, everything else faces +Z.
    if (obj.path.faceDirection)
      rotation[1] = s.yaw + (obj.path.headingOffset ?? 0) + (obj.type === "camera" ? Math.PI : 0);
  }
  if (!k && !s) return null;
  return { position, rotation, ...(k ? { scale: [...k.scale] as Vec3 } : {}) };
}

/** Insert (or replace) a key with the object's current transform. Returns a new sorted array. */
export function withKeyframe(obj: SceneObject, frame: number): Keyframe[] {
  const keys = obj.keyframes ?? [];
  const existing = keys.find((k) => k.frame === frame);
  const key: Keyframe = {
    frame,
    position: [...obj.position],
    rotation: [...obj.rotation],
    scale: [...obj.scale],
    easing: existing?.easing ?? "ease",
  };
  return [...keys.filter((k) => k.frame !== frame), key].sort((a, b) => a.frame - b.frame);
}
