import { Raycaster, Vector3, type Object3D } from "three";
import { getObject3D } from "@/lib/attach/registry";
import { getPathCurve } from "@/lib/trajectory";
import type { SceneObject, Trajectory } from "@/types/scene";

/**
 * Solid surfaces (Qattiq yuza): characters that follow a path walk on top of
 * solid objects — ramps, boxes, bridges — instead of through them.
 *
 * The height under the path is found by casting rays straight down onto the
 * solid objects, sample by sample from the start of the path. A character
 * steps up at most STEP_UP per sample, so it climbs a ramp or a low step but
 * walks around (through) a tall wall, and drops down when it walks off an edge.
 * The lift is applied in the viewport only (the stored position stays the
 * ground height), so keys and paths never pile the lift up.
 */

/** Highest step a walker climbs in one go (metres). */
export const STEP_UP = 0.45;
/** Distance between height samples along the path (metres). */
const SAMPLE = 0.08;

/** Solid on purpose, or a fixed physics obstacle. */
export const isSolid = (o: SceneObject | undefined) =>
  !!o && o.visible && o.type !== "camera" && o.type !== "light" && (!!o.solid || o.physics?.body === "static");

const solidCache = new WeakMap<Record<string, SceneObject>, SceneObject[]>();

/** The solid objects of a scene (cached per scene state). */
export function solidObjects(objects: Record<string, SceneObject>): SceneObject[] {
  let s = solidCache.get(objects);
  if (!s) {
    s = Object.values(objects).filter(isSolid);
    solidCache.set(objects, s);
  }
  return s;
}

/** Changes whenever a solid object is added, removed, moved or reshaped. */
export function solidsSignature(objects: Record<string, SceneObject>): string {
  return solidObjects(objects)
    .map((o) => `${o.id}:${o.position}:${o.rotation}:${o.scale}:${o.type === "mesh" ? `${o.geometry}${o.cuts?.length ?? 0}` : ""}`)
    .join("|");
}

const ray = new Raycaster();
const down = new Vector3(0, -1, 0);
const origin = new Vector3();

/** Three objects of the solids (except `skipId`); null when one isn't in the viewport yet. */
function targets(solids: SceneObject[], skipId?: string): Object3D[] | null {
  const out: Object3D[] = [];
  for (const o of solids) {
    if (o.id === skipId) continue;
    const t = getObject3D(o.id);
    if (!t) return null;
    t.updateWorldMatrix(true, true);
    out.push(t);
  }
  return out;
}

/** Top of the highest solid surface at (x, z) that is not above `maxY` (0 = the ground). */
function surfaceBelow(objs: Object3D[], x: number, z: number, maxY: number): number {
  if (!objs.length) return 0;
  origin.set(x, maxY + 0.001, z);
  ray.set(origin, down);
  ray.far = maxY + 200;
  for (const hit of ray.intersectObjects(objs, true)) {
    if (hit.object.userData.editorOnly || !hit.object.visible) continue;
    return Math.max(0, hit.point.y);
  }
  return 0;
}

/** Height of the solid surface (or ground) under a point, starting from `fromY` + a step. */
export function supportAt(objects: Record<string, SceneObject>, x: number, z: number, fromY = 0, skipId?: string): number {
  const objs = targets(solidObjects(objects), skipId) ?? [];
  return surfaceBelow(objs, x, z, fromY + STEP_UP);
}

interface Profile {
  points: Trajectory["points"];
  sig: string;
  heights: Float32Array;
}
const profiles = new Map<string, Profile>();

/**
 * Ground height along the object's path at `u` (0–1, fraction of the
 * length), walking from the start. 0 when nothing solid is under the path.
 */
export function groundAlongPath(obj: SceneObject, objects: Record<string, SceneObject>, u: number): number {
  const path = obj.path;
  if (!path || path.followGround === false) return 0;
  const solids = solidObjects(objects);
  if (!solids.length) return 0;
  const curve = getPathCurve(path);
  if (!curve) return 0;
  const sig = solidsSignature(objects);
  let p = profiles.get(obj.id);
  if (!p || p.points !== path.points || p.sig !== sig) {
    const objs = targets(solids, obj.id);
    if (!objs) return 0; // a solid isn't drawn yet: try again next frame, don't cache
    const n = Math.min(4000, Math.max(16, Math.ceil(curve.getLength() / SAMPLE)));
    const heights = new Float32Array(n + 1);
    let y = 0;
    const q = new Vector3();
    for (let i = 0; i <= n; i++) {
      curve.getPointAt(i / n, q);
      y = surfaceBelow(objs, q.x, q.z, y + STEP_UP);
      heights[i] = y;
    }
    p = { points: path.points, sig, heights };
    profiles.set(obj.id, p);
  }
  const h = p.heights;
  const f = Math.min(1, Math.max(0, u)) * (h.length - 1);
  const i = Math.floor(f);
  return i >= h.length - 1 ? h[h.length - 1] : h[i] + (h[i + 1] - h[i]) * (f - i);
}
