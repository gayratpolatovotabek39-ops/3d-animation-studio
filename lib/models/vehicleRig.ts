import { Box3, BufferAttribute, Group, Matrix4, Mesh, Vector3, type BufferGeometry, type Object3D } from "three";
import { poseAt } from "@/lib/animation";
import type { SceneObject } from "@/types/scene";

/**
 * Wheels for vehicle models (cars, motorcycles). The files come in many
 * shapes (wheels as separate parts, or merged into one mesh), so the wheels
 * are found from the geometry itself: the tyres are what touches the ground.
 *
 * 1. Vertices at the very bottom are the tyre contact patches; they are
 *    grouped into front / back (and left / right for cars).
 * 2. Each wheel's radius is the circle (seen from the side) that the most
 *    vertices of that patch's column lie on.
 * 3. Triangles inside that cylinder are moved into their own mesh under a
 *    steer pivot (turns around Y) and a spin pivot (turns around X).
 *
 * The model's front must be +Z (see ModelAsset.forwardYaw).
 */

export interface WheelInfo {
  front: boolean;
  radius: number;
}

const STEER = "wheel-steer";
const SPIN = "wheel-spin";

function meshesOf(root: Object3D) {
  const out: Mesh[] = [];
  root.traverse((o) => {
    const m = o as Mesh;
    if (m.isMesh && !(m as { isSkinnedMesh?: boolean }).isSkinnedMesh && m.geometry?.attributes.position && !m.geometry.groups.length)
      out.push(m);
  });
  return out;
}

interface Cluster {
  x0: number;
  x1: number;
  z: number;
  front: boolean;
}

/** Split sorted values at the biggest gap (two groups), or null when there's no clear gap. */
function splitAtGap(values: number[], minGap: number): number | null {
  const s = [...values].sort((a, b) => a - b);
  let best = 0, at = 0;
  for (let i = 1; i < s.length; i++) if (s[i] - s[i - 1] > best) [best, at] = [s[i] - s[i - 1], i];
  return best > minGap ? (s[at - 1] + s[at]) / 2 : null;
}

const median = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];

export function rigWheels(root: Object3D, kind: "car" | "bike"): boolean {
  root.updateWorldMatrix(true, true);
  const inv = new Matrix4().copy(root.matrixWorld).invert();
  // Flat horizontal sheets (ground / shadow planes, decals) would fake the "bottom".
  const meshes = meshesOf(root).filter((m) => {
    const b = new Box3().setFromObject(m);
    const s = b.getSize(new Vector3());
    return s.y > Math.max(s.x, s.z) * 0.01;
  });
  if (!meshes.length) return false;

  // All vertices in the root's space.
  const local = new Map<Mesh, Float32Array>();
  let minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity, minX = Infinity, maxX = -Infinity;
  const v = new Vector3();
  for (const m of meshes) {
    const mat = new Matrix4().multiplyMatrices(inv, m.matrixWorld);
    const pos = m.geometry.attributes.position;
    const arr = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mat);
      arr.set([v.x, v.y, v.z], i * 3);
      minY = Math.min(minY, v.y);
      maxY = Math.max(maxY, v.y);
      minZ = Math.min(minZ, v.z);
      maxZ = Math.max(maxZ, v.z);
      minX = Math.min(minX, v.x);
      maxX = Math.max(maxX, v.x);
    }
    local.set(m, arr);
  }
  const L = maxZ - minZ, H = maxY - minY, W = maxX - minX;
  if (!(L > 0 && H > 0)) return false;

  // 1. Contact patches.
  const contact: [number, number][] = [];
  for (const arr of local.values())
    for (let i = 0; i < arr.length; i += 3) if (arr[i + 1] < minY + H * 0.015) contact.push([arr[i], arr[i + 2]]);
  if (contact.length < 4) return false;
  const zCut = splitAtGap(
    contact.map((c) => c[1]),
    L * 0.2,
  );
  if (zCut === null) return false;
  const clusters: Cluster[] = [];
  for (const front of [true, false]) {
    const group = contact.filter((c) => (c[1] > zCut) === front);
    if (!group.length) continue;
    const xs = group.map((c) => c[0]);
    const xCut = kind === "car" ? splitAtGap(xs, W * 0.3) : null;
    const sides = xCut === null ? [xs] : [xs.filter((x) => x < xCut), xs.filter((x) => x >= xCut)];
    for (const side of sides) {
      if (!side.length) continue;
      const pts = group.filter((c) => side.includes(c[0]));
      clusters.push({ x0: Math.min(...side), x1: Math.max(...side), z: median(pts.map((p) => p[1])), front });
    }
  }
  if (clusters.length < 2) return false;

  // 2. Radius from the tyre's width (seen from the side) just above the
  //    ground: a chord c at height h of a circle touching the ground has
  //    r = (c²/4 + h²) / 2h. Low down only the tyres are there (the body has
  //    ground clearance), so wheel arches don't confuse it.
  const wheels = clusters.map((c) => {
    const pad = Math.max((c.x1 - c.x0) * 0.6, W * 0.04);
    const x0 = c.x0 - pad, x1 = c.x1 + pad;
    const radii: number[] = [];
    for (const h of [0.02, 0.03, 0.04].map((k) => k * L)) {
      const tol = L * 0.004;
      const zs: number[] = [];
      for (const arr of local.values())
        for (let i = 0; i < arr.length; i += 3)
          if (arr[i] > x0 && arr[i] < x1 && Math.abs(arr[i + 1] - (minY + h)) < tol && Math.abs(arr[i + 2] - c.z) < L * 0.2)
            zs.push(arr[i + 2]);
      if (zs.length < 2) continue;
      zs.sort((p, q) => p - q);
      // The run of vertices around the contact point (gaps < 3% of the length).
      let k = 0;
      for (let i = 1; i < zs.length; i++) if (Math.abs(zs[i] - c.z) < Math.abs(zs[k] - c.z)) k = i;
      let lo = k, hi = k;
      while (lo > 0 && zs[lo] - zs[lo - 1] < L * 0.03) lo--;
      while (hi < zs.length - 1 && zs[hi + 1] - zs[hi] < L * 0.03) hi++;
      const chord = zs[hi] - zs[lo];
      const r = (chord * chord) / 4 / (2 * h) + h / 2;
      if (r > L * 0.03 && r < L * 0.16) radii.push(r);
    }
    // Body parts near the tyre (bumpers, skirts) only make chords longer: take the smallest.
    const radius = radii.length ? Math.min(...radii) : L * 0.07;
    return { ...c, x0, x1, radius, centre: new Vector3((c.x0 + c.x1) / 2, minY + radius, c.z) };
  });
  // Wheels on one axle have the same size.
  for (const front of [true, false]) {
    const axle = wheels.filter((w) => w.front === front);
    if (!axle.length) continue;
    const r = median(axle.map((w) => w.radius));
    for (const w of axle) {
      w.radius = r;
      w.centre.y = minY + r;
    }
  }

  // 3. Cut each wheel's triangles out into its own pivoted mesh.
  let made = 0;
  for (const w of wheels) {
    const steer = new Group();
    steer.name = STEER;
    steer.position.copy(w.centre);
    steer.userData.wheel = { front: w.front, radius: w.radius } satisfies WheelInfo;
    const spin = new Group();
    spin.name = SPIN;
    steer.add(spin);
    const inside = (arr: Float32Array, i: number) =>
      arr[i * 3] > w.x0 &&
      arr[i * 3] < w.x1 &&
      Math.hypot(arr[i * 3 + 2] - w.centre.z, arr[i * 3 + 1] - w.centre.y) < w.radius * 1.04;
    for (const m of meshes) {
      const arr = local.get(m)!;
      const geo = m.geometry as BufferGeometry;
      const count = geo.attributes.position.count;
      const index = geo.index ? Array.from(geo.index.array) : Array.from({ length: count }, (_, i) => i);
      const keep: number[] = [], take: number[] = [];
      for (let t = 0; t < index.length; t += 3) {
        const tri = [index[t], index[t + 1], index[t + 2]];
        (tri.every((i) => inside(arr, i)) ? take : keep).push(...tri);
      }
      if (!take.length) continue;
      // The wheel part: same vertex data, its own triangles, placed in root space.
      const part = geo.clone();
      part.setIndex(take);
      const toRoot = new Matrix4().multiplyMatrices(inv, m.matrixWorld);
      part.applyMatrix4(toRoot);
      part.translate(-w.centre.x, -w.centre.y, -w.centre.z);
      if (toRoot.determinant() < 0) {
        const a = part.index!.array;
        for (let i = 0; i < a.length; i += 3) [a[i + 1], a[i + 2]] = [a[i + 2], a[i + 1]];
      }
      const wheelMesh = new Mesh(part, m.material);
      wheelMesh.name = `${m.name}-wheel`;
      wheelMesh.castShadow = m.castShadow;
      wheelMesh.receiveShadow = m.receiveShadow;
      spin.add(wheelMesh);
      // The body keeps the rest (a new geometry: others may share the old one).
      const body = geo.clone();
      body.setIndex(new BufferAttribute(new Uint32Array(keep), 1));
      m.geometry = body;
    }
    if (spin.children.length) {
      root.add(steer);
      made++;
    }
  }
  return made > 0;
}

/** How far the object has driven by each frame (signed: reversing counts back). */
interface Track {
  dist: number[];
  steer: number[];
  lean: number[];
}
const tracks = new Map<string, { keys: unknown; path: unknown; pos: unknown; wheelbase: number; track: Track }>();

function trackOf(obj: SceneObject, frames: number, fps: number, wheelbase: number): Track {
  const c = tracks.get(obj.id);
  const pos = obj.keyframes?.length || obj.path ? null : obj.position;
  if (c && c.keys === obj.keyframes && c.path === obj.path && c.pos === pos && c.wheelbase === wheelbase && c.track.dist.length > frames)
    return c.track;
  const P: [number, number, number][] = [];
  for (let f = 0; f <= frames + 1; f++) {
    const p = poseAt(obj, f);
    const pos = p?.position ?? obj.position;
    const yaw = p?.rotation[1] ?? obj.rotation[1];
    P.push([pos[0], pos[2], yaw]);
  }
  const dist = [0], heading: number[] = [];
  for (let f = 1; f < P.length; f++) {
    const dx = P[f][0] - P[f - 1][0], dz = P[f][1] - P[f - 1][1];
    const d = Math.hypot(dx, dz);
    // Moving the way the nose points counts forward.
    const fwd = Math.sin(P[f][2]) * dx + Math.cos(P[f][2]) * dz;
    dist.push(dist[f - 1] + (fwd < 0 ? -d : d));
    heading.push(d > 1e-6 ? Math.atan2(dx, dz) : (heading[f - 2] ?? P[f][2]));
  }
  heading.unshift(heading[0] ?? 0);
  const steer: number[] = [], lean: number[] = [];
  for (let f = 0; f < P.length; f++) {
    // Turn rate over ±3 frames (smooth), per metre driven.
    const a = Math.max(0, f - 3), b = Math.min(P.length - 1, f + 3);
    let dh = heading[b] - heading[a];
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    const ds = Math.abs(dist[b] - dist[a]);
    const curvature = ds > 1e-4 ? dh / ds : 0;
    steer.push(Math.max(-0.6, Math.min(0.6, Math.atan(wheelbase * curvature))));
    const speed = (ds / Math.max(1, b - a)) * fps;
    lean.push(Math.max(-0.7, Math.min(0.7, Math.atan((speed * speed * curvature) / 9.81))));
  }
  const t = { dist, steer, lean };
  tracks.set(obj.id, { keys: obj.keyframes, path: obj.path, pos, wheelbase, track: t });
  return t;
}

/**
 * Pose the wheels for this frame: spin by the distance driven, front wheels
 * steer into the turn; motorcycles also lean into it. `root` is the model
 * instance, `scale` the model's size in the world (baseScale × object scale).
 */
export function driveWheels(
  root: Object3D,
  obj: SceneObject,
  frame: number,
  lastFrame: number,
  fps: number,
  scale: number,
  kind: "car" | "bike",
) {
  const pivots: Object3D[] = [];
  root.traverse((o) => o.name === STEER && o.userData.wheel && pivots.push(o));
  if (!pivots.length) return;
  const zs = pivots.map((p) => p.position.z);
  const wheelbase = (Math.max(...zs) - Math.min(...zs)) * scale || 2.5;
  const t = trackOf(obj, Math.max(frame, lastFrame, 1), fps, wheelbase);
  const f = Math.max(0, Math.min(t.dist.length - 1, Math.round(frame)));
  for (const p of pivots) {
    const info = p.userData.wheel as WheelInfo;
    p.rotation.y = info.front ? t.steer[f] : 0;
    p.children[0].rotation.x = t.dist[f] / (info.radius * scale);
  }
  root.rotation.z = kind === "bike" ? -t.lean[f] : 0;
}
