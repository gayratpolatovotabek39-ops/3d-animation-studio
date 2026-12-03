import { Euler, Matrix4, Quaternion, Vector3 } from "three";
import type { AimKey, CameraObject, SceneObject, Vec3 } from "@/types/scene";

export const DEFAULT_FOV = 40;

/** Focal length (mm, full-frame) ↔ vertical FOV, so users can think in lenses. */
export const fovToLens = (fov: number) => 12 / Math.tan((fov * Math.PI) / 360);
export const lensToFov = (mm: number) => (2 * Math.atan(12 / mm) * 180) / Math.PI;

/** Euler rotation that points a camera (looking down -Z) from `eye` at `target`. */
export function lookRotation(eye: Vec3, target: Vec3): Vec3 {
  const m = new Matrix4().lookAt(new Vector3(...eye), new Vector3(...target), new Vector3(0, 1, 0));
  const e = new Euler().setFromQuaternion(new Quaternion().setFromRotationMatrix(m));
  return [e.x, e.y, e.z];
}

/** A point `distance` metres in front of the camera. */
export function pointAhead(cam: SceneObject, distance = 5): Vec3 {
  const dir = new Vector3(0, 0, -1).applyEuler(new Euler(...cam.rotation));
  return cam.position.map((v, i) => +(v + dir.getComponent(i) * distance).toFixed(2)) as Vec3;
}

/** Where an aim key looks right now: the target's (chest-high) position or the fixed point. */
function resolveAim(aim: AimKey, objects: Record<string, SceneObject>): Vec3 | null {
  if (!aim.targetId) return aim.point;
  const t = objects[aim.targetId];
  if (!t) return null; // target was deleted
  const lift = t.type === "model" ? 1.2 * t.scale[1] : 0; // characters: look at the chest, not the feet
  return [t.position[0], t.position[1] + lift, t.position[2]];
}

/** The point the camera should look at on `frame`, or null when it has no (valid) aims. */
export function aimPointAt(cam: CameraObject, frame: number, objects: Record<string, SceneObject>): Vec3 | null {
  const aims = cam.aims
    .map((a) => ({ a, p: resolveAim(a, objects) }))
    .filter((x): x is { a: AimKey; p: Vec3 } => x.p !== null)
    .sort((x, y) => x.a.frame - y.a.frame);
  if (!aims.length) return null;
  if (frame <= aims[0].a.frame) return aims[0].p;
  const last = aims[aims.length - 1];
  if (frame >= last.a.frame) return last.p;
  let i = 0;
  while (aims[i + 1].a.frame <= frame) i++;
  const from = aims[i], to = aims[i + 1];
  let t = (frame - from.a.frame) / (to.a.frame - from.a.frame);
  if (from.a.ease) t = t * t * (3 - 2 * t);
  return from.p.map((v, k) => v + (to.p[k] - v) * t) as Vec3;
}

export function newAimKey(frame: number, targetId: string | null, point: Vec3): AimKey {
  return { id: `aim-${crypto.randomUUID().slice(0, 8)}`, frame, targetId, point, ease: true };
}
