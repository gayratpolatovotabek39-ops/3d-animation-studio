import { Quaternion, Vector3, type Object3D } from "three";
import type { AudioSource } from "@/types/audio";
import type { SceneObject, Vec3 } from "@/types/scene";

/**
 * 3D sound, done by hand so the live preview and the offline render compute
 * exactly the same thing: [gain, pan] for a source heard from a camera.
 * - distance attenuation (inverse distance, full volume inside refDistance),
 * - stereo position from the camera's right axis,
 * - sounds behind the listener are a little quieter,
 * - object sources are directional: louder in front of the object.
 */

export interface SpatialPoint {
  position: Vec3;
  /** Facing angle (rotation Y) for directional sources. */
  yaw?: number;
}

/** Ears height above an object's origin (characters stand on the ground). */
const HEAD = 1.2;

export function sourcePoint(src: AudioSource, objects: Record<string, SceneObject>): SpatialPoint | null {
  if (src.kind === "point") return { position: src.point };
  if (src.kind === "object") {
    const o = objects[src.objectId];
    if (!o) return null;
    const lift = o.type === "model" ? HEAD : 0;
    return { position: [o.position[0], o.position[1] + lift, o.position[2]], yaw: o.type === "camera" ? undefined : o.rotation[1] };
  }
  return null;
}

const _p = new Vector3(), _l = new Vector3(), _q = new Quaternion(), _r = new Vector3(), _f = new Vector3();

export function spatialGainPan(point: SpatialPoint | null, listener: Object3D | null, refDistance: number): [number, number] {
  if (!point || !listener) return [1, 0];
  listener.getWorldPosition(_l);
  listener.getWorldQuaternion(_q);
  _p.set(point.position[0], point.position[1], point.position[2]).sub(_l);
  const d = Math.max(0.001, _p.length());
  const ref = Math.max(0.5, refDistance);
  let g = d <= ref ? 1 : ref / (ref + (d - ref));
  if (d > 60) g *= Math.max(0, 1 - (d - 60) / 40);
  _p.divideScalar(d);
  _r.set(1, 0, 0).applyQuaternion(_q);
  _f.set(0, 0, -1).applyQuaternion(_q);
  const pan = Math.max(-1, Math.min(1, _p.dot(_r) * 0.9));
  const front = _p.dot(_f);
  if (front < 0) g *= 0.75 + 0.25 * (1 + front);
  if (point.yaw !== undefined) {
    // cos of the angle between where the source faces (+Z rotated) and the listener
    const toListener = -(_p.x * Math.sin(point.yaw) + _p.z * Math.cos(point.yaw));
    g *= 0.55 + 0.45 * (toListener * 0.5 + 0.5);
  }
  return [Math.min(1.5, g), pan];
}
