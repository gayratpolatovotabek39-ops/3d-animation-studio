import { CatmullRomCurve3, Vector3 } from "three";
import type { Keyframe, SceneObject, Trajectory, Vec3 } from "@/types/scene";

// Curves are rebuilt only when the points array changes (store updates are immutable).
const curveCache = new WeakMap<Vec3[], CatmullRomCurve3>();

/** Smooth curve through the trajectory's points (null with fewer than 2 points). */
export function getPathCurve(path: Trajectory): CatmullRomCurve3 | null {
  if (path.points.length < 2) return null;
  let curve = curveCache.get(path.points);
  if (!curve) {
    // Centripetal Catmull-Rom: no loops or overshoot at sharp corners.
    curve = new CatmullRomCurve3(path.points.map((p) => new Vector3(...p)), false, "centripetal");
    curveCache.set(path.points, curve);
  }
  return curve;
}

export interface PathSample {
  x: number;
  z: number;
  /** Heading around Y (radians) so the object's +Z faces the travel direction. */
  yaw: number;
}

/** Where an object on this path is at `frame` (evenly spaced along the length). */
export function samplePath(path: Trajectory, frame: number): PathSample | null {
  const curve = getPathCurve(path);
  if (!curve) return null;
  const span = Math.max(1, path.endFrame - path.startFrame);
  let u = Math.min(1, Math.max(0, (frame - path.startFrame) / span));
  if (path.ease) u = u * u * (3 - 2 * u);
  const p = curve.getPointAt(u);
  const t = curve.getTangentAt(u);
  return { x: p.x, z: p.z, yaw: Math.atan2(t.x, t.z) };
}

/** Walking / running speeds (m/s) used to time a path, as in Chizma Sahna. */
export const PATH_SPEEDS = { walk: 1.7, run: 4.2 } as const;

/** Frames needed to cover the path at `speed` m/s. */
export function framesForSpeed(path: Trajectory, speed: number, fps: number): number {
  const curve = getPathCurve(path);
  return curve ? Math.max(1, Math.round((curve.getLength() / speed) * fps)) : 1;
}

/** Inverse of smoothstep on [0,1] (bisection; used to time keys on eased paths). */
function invSmoothstep(y: number) {
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++) {
    const m = (lo + hi) / 2;
    if (m * m * (3 - 2 * m) < y) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

/**
 * Timeline keys that follow the path: one at every control point, timed by
 * distance along the curve. Existing hand-made keys are kept (they win on the
 * same frame); previous path keys are replaced.
 */
export function bakePathKeys(obj: SceneObject, path: Trajectory | null): Keyframe[] {
  const manual = (obj.keyframes ?? []).filter((k) => !k.fromPath);
  const curve = path && path.autoKeys !== false ? getPathCurve(path) : null;
  if (!path || !curve) return manual;

  const n = path.points.length;
  const divisions = 200;
  const lengths = curve.getLengths(divisions);
  const total = lengths[divisions] || 1;
  const span = Math.max(1, path.endFrame - path.startFrame);
  const taken = new Set(manual.map((k) => k.frame));
  const keys: Keyframe[] = [];

  for (let i = 0; i < n; i++) {
    const u = lengths[Math.round((i / (n - 1)) * divisions)] / total; // distance fraction
    const t = path.ease ? invSmoothstep(u) : u;
    const frame = Math.round(path.startFrame + t * span);
    if (taken.has(frame)) continue;
    taken.add(frame);
    const s = samplePath(path, frame);
    if (!s) continue;
    keys.push({
      frame,
      position: [s.x, obj.position[1], s.z],
      rotation: path.faceDirection
        ? [obj.rotation[0], s.yaw + (path.headingOffset ?? 0) + (obj.type === "camera" ? Math.PI : 0), obj.rotation[2]]
        : [...obj.rotation],
      scale: [...obj.scale],
      easing: "linear",
      fromPath: true,
    });
  }
  return [...manual, ...keys].sort((a, b) => a.frame - b.frame);
}

/** Ramer–Douglas–Peucker: thin a freehand stroke to the points that shape it. */
export function simplifyStroke(points: Vec3[], epsilon: number): Vec3[] {
  if (points.length < 3) return points;
  const [a, b] = [points[0], points[points.length - 1]];
  const dx = b[0] - a[0], dz = b[2] - a[2];
  const len = Math.hypot(dx, dz) || 1;
  let maxD = 0, idx = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    const d = Math.abs(dz * p[0] - dx * p[2] + b[0] * a[2] - b[2] * a[0]) / len;
    if (d > maxD) [maxD, idx] = [d, i];
  }
  if (maxD <= epsilon) return [a, b];
  return [...simplifyStroke(points.slice(0, idx + 1), epsilon).slice(0, -1), ...simplifyStroke(points.slice(idx), epsilon)];
}

export function createTrajectory(startFrame: number, endFrame: number): Trajectory {
  return { points: [], startFrame, endFrame, faceDirection: true };
}
