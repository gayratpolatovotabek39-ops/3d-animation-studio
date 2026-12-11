import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  Matrix4,
  Skeleton,
  SkinnedMesh,
  Vector3,
  type Material,
  type Mesh,
  type Object3D,
} from "three";
import type { Vec3 } from "@/types/scene";
import { heatWeights } from "./heatWeights";

/**
 * Auto-rig: give a static (unskinned) humanoid model a skeleton so Motion
 * library clips can move it. The skeleton uses Mixamo bone names, so the
 * retargeter (retarget.ts) recognises every body part. Joints are stored in
 * the model's own space (the loaded file's root, before baseScale).
 *
 * Skin weights are computed from each vertex's distance to the bones (scaled
 * by how thick that body part usually is), so it works on any mesh without a
 * manual weight paint. Good for statues and game models; fine details such as
 * capes or long weapons follow the nearest bone.
 */

/**
 * Version of the skin-weight generation (heat weights, rigid parts, bridges,
 * paint). Bump it whenever a change makes the same joints and paint give
 * different weights: saved weight repairs made on top of the old weights
 * (ModelAsset.weightOverride) are then not applied without the user's say.
 */
export const AUTO_RIG_VERSION = 1;

export const JOINTS = [
  "hips",
  "spine",
  "chest",
  "neck",
  "head",
  "headTop",
  "shoulderL",
  "armL",
  "elbowL",
  "handL",
  "shoulderR",
  "armR",
  "elbowR",
  "handR",
  "legL",
  "kneeL",
  "footL",
  "toeL",
  "legR",
  "kneeR",
  "footR",
  "toeR",
] as const;
export type JointId = (typeof JOINTS)[number];
export type RigJoints = Record<JointId, Vec3>;

export const JOINT_LABELS: Record<JointId, string> = {
  hips: "Bel",
  spine: "Qorin",
  chest: "Ko'krak",
  neck: "Bo'yin",
  head: "Bosh",
  headTop: "Bosh tepasi",
  shoulderL: "Chap yelka",
  armL: "Chap yelka bo'g'imi",
  elbowL: "Chap tirsak",
  handL: "Chap qo'l",
  shoulderR: "O'ng yelka",
  armR: "O'ng yelka bo'g'imi",
  elbowR: "O'ng tirsak",
  handR: "O'ng qo'l",
  legL: "Chap son",
  kneeL: "Chap tizza",
  footL: "Chap to'piq",
  toeL: "Chap barmoqlar",
  legR: "O'ng son",
  kneeR: "O'ng tizza",
  footR: "O'ng to'piq",
  toeR: "O'ng barmoqlar",
};

/** Mirror partner of a joint (L ↔ R), or itself for the centre line. */
export const mirrorOf = (j: JointId): JointId =>
  j.endsWith("L") ? (`${j.slice(0, -1)}R` as JointId) : j.endsWith("R") ? (`${j.slice(0, -1)}L` as JointId) : j;

/**
 * Bones built from the joints: [bone name, joint it starts at, parent bone,
 * joint the bone points to (for weights), thickness as a share of the height].
 */
const BONES: [string, JointId, string | null, JointId | null, number][] = [
  ["mixamorigHips", "hips", null, "spine", 0.09],
  ["mixamorigSpine", "spine", "mixamorigHips", "chest", 0.09],
  ["mixamorigSpine1", "chest", "mixamorigSpine", null, 0],
  ["mixamorigSpine2", "chest", "mixamorigSpine1", "neck", 0.09],
  ["mixamorigNeck", "neck", "mixamorigSpine2", "head", 0.035],
  ["mixamorigHead", "head", "mixamorigNeck", "headTop", 0.06],
  ["mixamorigHeadTop_End", "headTop", "mixamorigHead", null, 0],
  ["mixamorigLeftShoulder", "shoulderL", "mixamorigSpine2", "armL", 0.045],
  ["mixamorigLeftArm", "armL", "mixamorigLeftShoulder", "elbowL", 0.04],
  ["mixamorigLeftForeArm", "elbowL", "mixamorigLeftArm", "handL", 0.035],
  ["mixamorigLeftHand", "handL", "mixamorigLeftForeArm", null, 0.035],
  ["mixamorigRightShoulder", "shoulderR", "mixamorigSpine2", "armR", 0.045],
  ["mixamorigRightArm", "armR", "mixamorigRightShoulder", "elbowR", 0.04],
  ["mixamorigRightForeArm", "elbowR", "mixamorigRightArm", "handR", 0.035],
  ["mixamorigRightHand", "handR", "mixamorigRightForeArm", null, 0.035],
  ["mixamorigLeftUpLeg", "legL", "mixamorigHips", "kneeL", 0.055],
  ["mixamorigLeftLeg", "kneeL", "mixamorigLeftUpLeg", "footL", 0.045],
  ["mixamorigLeftFoot", "footL", "mixamorigLeftLeg", "toeL", 0.035],
  ["mixamorigLeftToeBase", "toeL", "mixamorigLeftFoot", null, 0.03],
  ["mixamorigRightUpLeg", "legR", "mixamorigHips", "kneeR", 0.055],
  ["mixamorigRightLeg", "kneeR", "mixamorigRightUpLeg", "footR", 0.045],
  ["mixamorigRightFoot", "footR", "mixamorigRightLeg", "toeR", 0.035],
  ["mixamorigRightToeBase", "toeR", "mixamorigRightFoot", null, 0.03],
];

/** The bone list (name, start joint, parent, end joint, thickness), for the bone studio. */
export const RIG_BONES = BONES;

/**
 * A weight-paint brush dab (Blender Weight Paint), stored with the model so the
 * auto-rig repeats it: in the model file's own space (like the joints).
 * s > 0 adds weight to the bone, s < 0 takes it away.
 */
export interface RigPaintStroke {
  bone: string;
  p: Vec3;
  r: number;
  s: number;
}

/** Short stable text for cache keys (changes when the paint changes). */
export const paintKey = (p: RigPaintStroke[] | null | undefined) =>
  p && p.length ? `${p.length}:${p[p.length - 1].p.map((v) => v.toFixed(3)).join(",")}:${p.reduce((a, x) => a + x.s * 1000 + x.r, 0).toFixed(2)}` : "";

/**
 * Apply brush dabs to skin weights (4 per vertex): the painted bone gains or
 * loses weight with a soft falloff, the other bones share the rest. `pos` is in
 * the same space as the dabs. Returns the vertices that changed.
 */
export function paintRigWeights(
  pos: { count: number; getX(i: number): number; getY(i: number): number; getZ(i: number): number },
  idx: { [i: number]: number },
  wts: { [i: number]: number },
  strokes: RigPaintStroke[],
  boneIndex: (name: string) => number,
): number[] {
  const changed: number[] = [];
  for (const st of strokes) {
    const b = boneIndex(st.bone);
    if (b < 0 || st.r <= 0) continue;
    const r2 = st.r * st.r;
    for (let i = 0; i < pos.count; i++) {
      const dx = pos.getX(i) - st.p[0], dy = pos.getY(i) - st.p[1], dz = pos.getZ(i) - st.p[2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > r2) continue;
      const f = (1 - d2 / r2) ** 2, amt = st.s * f, o = i * 4;
      let k = -1;
      for (let j = 0; j < 4; j++) if (idx[o + j] === b && wts[o + j] > 0) k = j;
      if (k < 0) {
        if (amt <= 0) continue;
        k = 0;
        for (let j = 1; j < 4; j++) if (wts[o + j] < wts[o + k]) k = j;
        idx[o + k] = b;
        wts[o + k] = 0;
      }
      const nw = Math.max(0, Math.min(1, wts[o + k] + amt));
      let rest = 0;
      for (let j = 0; j < 4; j++) if (j !== k) rest += wts[o + j];
      if (rest > 1e-6) {
        for (let j = 0; j < 4; j++) if (j !== k) wts[o + j] *= (1 - nw) / rest;
        wts[o + k] = nw;
      } else wts[o + k] = 1; // nothing else holds this vertex: it stays fully on the bone
      changed.push(i);
    }
  }
  return changed;
}

/** Lines between joints, for drawing the skeleton in the editor. */
export const RIG_LINES: [JointId, JointId][] = BONES.flatMap(([, from, , to]) =>
  to ? [[from, to] as [JointId, JointId]] : [],
);

const AUTO_RIG = "autoRig";

/** Has the model its own skeleton (skinned meshes)? Then it needs no auto-rig. */
export function hasOwnSkeleton(root: Object3D): boolean {
  let found = false;
  root.traverse((o) => {
    if ((o as SkinnedMesh).isSkinnedMesh && !o.userData[AUTO_RIG]) found = true;
  });
  return found;
}

/** Every vertex of the model, in the root's space (stride 3). */
function vertices(root: Object3D, maxPerMesh = 40000): Float32Array {
  root.updateWorldMatrix(true, true);
  const inv = new Matrix4().copy(root.matrixWorld).invert();
  const parts: Float32Array[] = [];
  const v = new Vector3();
  const m = new Matrix4();
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || !mesh.geometry?.attributes.position || o.userData.editorOnly) return;
    const pos = mesh.geometry.attributes.position;
    const step = Math.max(1, Math.floor(pos.count / maxPerMesh));
    m.multiplyMatrices(inv, mesh.matrixWorld);
    const out = new Float32Array(Math.ceil(pos.count / step) * 3);
    let k = 0;
    for (let i = 0; i < pos.count; i += step) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m);
      out[k++] = v.x;
      out[k++] = v.y;
      out[k++] = v.z;
    }
    parts.push(out.subarray(0, k));
  });
  const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    all.set(p, o);
    o += p.length;
  }
  return all;
}

const median = (a: number[], fallback: number) => {
  if (!a.length) return fallback;
  const s = [...a].sort((x, y) => x - y);
  return s[s.length >> 1];
};

/**
 * Guess where the joints are from the mesh alone, using usual human
 * proportions. Assumes the model stands upright (Y up) and faces +Z, so its
 * left side is +X. Good enough to start from; the joints can be dragged.
 */
export function estimateJoints(root: Object3D): RigJoints {
  const pts = vertices(root);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < pts.length; i += 3) {
    minX = Math.min(minX, pts[i]);
    maxX = Math.max(maxX, pts[i]);
    minY = Math.min(minY, pts[i + 1]);
    maxY = Math.max(maxY, pts[i + 1]);
    minZ = Math.min(minZ, pts[i + 2]);
    maxZ = Math.max(maxZ, pts[i + 2]);
  }
  if (!Number.isFinite(minY)) {
    minX = minY = minZ = -0.5;
    maxX = maxY = maxZ = 0.5;
  }
  const H = Math.max(maxY - minY, 1e-6);
  const y = (f: number) => minY + f * H;

  // Body centre line: the middle of the vertices near the torso height.
  const midX: number[] = [];
  for (let i = 0; i < pts.length; i += 3) if (pts[i + 1] > y(0.45) && pts[i + 1] < y(0.8)) midX.push(pts[i]);
  const cx = median(midX, (minX + maxX) / 2);

  /** Depth (z) of the body's core at a height: middle of the vertices near the centre line. */
  const coreZ = (f: number, halfWidth = 0.08) => {
    const zs: number[] = [];
    for (let i = 0; i < pts.length; i += 3)
      if (Math.abs(pts[i + 1] - y(f)) < 0.04 * H && Math.abs(pts[i] - cx) < halfWidth * H) zs.push(pts[i + 2]);
    if (!zs.length) return (minZ + maxZ) / 2;
    zs.sort((a, b) => a - b);
    return (zs[Math.floor(zs.length * 0.1)] + zs[Math.floor(zs.length * 0.9)]) / 2;
  };

  /** Middle of one leg (side +1: left) between two heights. */
  const legAt = (side: 1 | -1, f0: number, f1: number, maxDx = 0.25 * H) => {
    const xs: number[] = [], zs: number[] = [];
    for (let i = 0; i < pts.length; i += 3) {
      const dx = (pts[i] - cx) * side;
      if (pts[i + 1] > y(f0) && pts[i + 1] < y(f1) && dx > 0.01 * H && dx < maxDx) {
        xs.push(pts[i]);
        zs.push(pts[i + 2]);
      }
    }
    return [median(xs, cx + side * 0.06 * H), median(zs, coreZ(f0))] as const;
  };

  const J = {} as RigJoints;
  const zHips = coreZ(0.52);
  const zChest = coreZ(0.74);
  J.hips = [cx, y(0.52), zHips];
  J.spine = [cx, y(0.62), (zHips + zChest) / 2];
  J.chest = [cx, y(0.74), zChest];
  J.neck = [cx, y(0.85), coreZ(0.85, 0.05)];
  const zHead = coreZ(0.92, 0.06);
  J.head = [cx, y(0.88), zHead];
  J.headTop = [cx, y(1), zHead];

  // Feet first: near the ground only the legs reach (long hanging arms don't).
  const feet = { 1: legAt(1, 0.03, 0.1), [-1]: legAt(-1, 0.03, 0.1) } as Record<1 | -1, readonly [number, number]>;
  const legDx = Math.max(0.03 * H, Math.min(0.14 * H, (Math.abs(feet[1][0] - cx) + Math.abs(feet[-1][0] - cx)) / 2));
  // Legs apart (a gap at the crotch, no dress): arms may hang lower than the hips.
  let centre = 0;
  for (let i = 0; i < pts.length; i += 3)
    if (pts[i + 1] > y(0.12) && pts[i + 1] < y(0.3) && Math.abs(pts[i] - cx) < 0.02 * H) centre++;
  const legsApart = centre < Math.max(5, (pts.length / 3) * 0.002);

  for (const side of [1, -1] as const) {
    const s = side === 1 ? "L" : "R";
    const shoulder: Vec3 = [cx + side * 0.03 * H, y(0.81), zChest];
    const arm: Vec3 = [cx + side * 0.1 * H, y(0.8), zChest];
    // Hand: the farthest point of the model on that side, within arm's reach.
    let best = -1, tip: Vec3 = [arm[0], y(0.4), arm[2]];
    for (let i = 0; i < pts.length; i += 3) {
      const dx = (pts[i] - cx) * side;
      if (dx < 0.08 * H) continue;
      // Below the hips only points clearly outside the legs (a long, hanging arm).
      if (pts[i + 1] < y(0.3) && !(legsApart && pts[i + 1] > y(0.04) && dx > Math.max(legDx * 1.6, legDx + 0.05 * H))) continue;
      const d = Math.hypot(pts[i] - arm[0], pts[i + 1] - arm[1], pts[i + 2] - arm[2]);
      if (d > best && d < 0.7 * H) {
        best = d;
        tip = [pts[i], pts[i + 1], pts[i + 2]];
      }
    }
    const reach = new Vector3(...tip).sub(new Vector3(...arm));
    const len = Math.min(reach.length(), 0.66 * H);
    if (len < 0.15 * H) reach.set(side * 0.06, -1, 0).normalize().multiplyScalar(0.36 * H);
    else reach.setLength(len * 0.86); // the wrist sits a bit before the fingertips
    const hand = new Vector3(...arm).add(reach);
    // Elbow halfway, slightly behind (arms bend forward).
    const elbow = new Vector3(...arm).lerp(hand, 0.5).add(new Vector3(0, 0, -0.015 * H));
    J[`shoulder${s}`] = shoulder;
    J[`arm${s}`] = arm;
    // Depth of elbow and wrist: the middle of the arm there (arms often hang in front of or behind the body).
    const armZ = (p: Vector3) => {
      const zs: number[] = [];
      for (let i = 0; i < pts.length; i += 3)
        if (Math.abs(pts[i] - p.x) < 0.035 * H && Math.abs(pts[i + 1] - p.y) < 0.035 * H) zs.push(pts[i + 2]);
      if (zs.length < 4) return p.z;
      zs.sort((a, b) => a - b);
      return (zs[Math.floor(zs.length * 0.1)] + zs[Math.floor(zs.length * 0.9)]) / 2;
    };
    elbow.z = armZ(elbow);
    hand.z = armZ(hand);
    J[`elbow${s}`] = elbow.toArray() as Vec3;
    J[`hand${s}`] = hand.toArray() as Vec3;

    // Knee: only points within the leg's own column (not a hand hanging beside it).
    const [fx, fz] = feet[side];
    const [kx, kz] = legAt(side, 0.2, 0.34, legDx * 1.35 + 0.02 * H);
    J[`leg${s}`] = [cx + side * Math.max(0.035 * H, Math.min(0.1 * H, legDx * 0.9)), y(0.5), zHips];
    J[`knee${s}`] = [kx, y(0.27), kz + 0.01 * H];
    J[`foot${s}`] = [fx, y(0.045), fz - 0.01 * H];
    J[`toe${s}`] = [fx, y(0.01), fz + 0.07 * H];
  }
  return J;
}

/** Mirror the joints of one side onto the other, across the body's centre line. */
export function mirrorJoints(j: RigJoints, from: "L" | "R"): RigJoints {
  const out = { ...j };
  const cx = j.hips[0];
  for (const id of JOINTS) {
    if (!id.endsWith(from)) continue;
    const p = j[id];
    out[mirrorOf(id)] = [2 * cx - p[0], p[1], p[2]];
  }
  return out;
}

/** Short stable text for cache keys (changes when any joint moves). */
export const rigKey = (j: RigJoints | null | undefined) =>
  j ? JOINTS.map((id) => j[id].map((v) => v.toFixed(4)).join(",")).join(";") : "";

/** Flip the triangle winding (for meshes mirrored by a negative scale). */
function flipWinding(g: BufferGeometry) {
  if (g.index) {
    const a = g.index.array;
    for (let i = 0; i < a.length; i += 3) [a[i + 1], a[i + 2]] = [a[i + 2], a[i + 1]];
    g.index.needsUpdate = true;
  }
}

/**
 * The mesh as a graph: vertices at the same spot (UV / normal seams) become
 * one, and each one lists its neighbours along the triangle edges (CSR form).
 */
function weldGraph(geo: BufferGeometry, eps: number) {
  const pos = geo.attributes.position;
  const rep = new Int32Array(pos.count);
  const ids = new Map<number, number>();
  const q = 1 / Math.max(eps, 1e-9);
  // Grid cell as one number (17 bits per axis): much faster than text keys.
  const cell = (v: number) => Math.min(131071, Math.max(0, Math.round(v * q) + 65536));
  for (let i = 0; i < pos.count; i++) {
    const k = cell(pos.getX(i)) + cell(pos.getY(i)) * 131072 + cell(pos.getZ(i)) * 17179869184;
    let id = ids.get(k);
    if (id === undefined) ids.set(k, (id = ids.size));
    rep[i] = id;
  }
  const count = ids.size;
  const index = geo.index;
  const tri = index ? index.count : pos.count - (pos.count % 3);
  const at = (t: number) => rep[index ? index.getX(t) : t];
  const deg = new Int32Array(count + 1);
  for (let t = 0; t < tri; t += 3) {
    const a = at(t), b = at(t + 1), c = at(t + 2);
    deg[a] += 2;
    deg[b] += 2;
    deg[c] += 2;
  }
  const adjStart = new Int32Array(count + 1);
  for (let v = 0; v < count; v++) adjStart[v + 1] = adjStart[v] + deg[v];
  const fill = adjStart.slice(0, count);
  const adj = new Int32Array(adjStart[count]);
  const link = (x: number, y: number) => {
    adj[fill[x]++] = y;
  };
  for (let t = 0; t < tri; t += 3) {
    const a = at(t), b = at(t + 1), c = at(t + 2);
    link(a, b);
    link(a, c);
    link(b, a);
    link(b, c);
    link(c, a);
    link(c, b);
  }
  return { rep, count, adj, adjStart };
}

/**
 * Pieces of the mesh not joined to the rest (found along the edges) that are
 * smaller than `maxSize` get one set of weights, so they move without bending.
 */
function rigidPieces(
  W: Float32Array,
  S: number,
  count: number,
  adj: Int32Array,
  adjStart: Int32Array,
  geo: BufferGeometry,
  rep: Int32Array,
  maxSize: number,
) {
  const pos = geo.attributes.position;
  const at = new Int32Array(count).fill(-1); // a vertex index for each welded vertex
  for (let i = 0; i < pos.count; i++) if (at[rep[i]] < 0) at[rep[i]] = i;
  const piece = new Int32Array(count).fill(-1);
  const stack: number[] = [];
  const members: number[] = [];
  const avg = new Float32Array(S);
  for (let start = 0; start < count; start++) {
    if (piece[start] >= 0) continue;
    members.length = 0;
    stack.push(start);
    piece[start] = start;
    let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    while (stack.length) {
      const v = stack.pop()!;
      members.push(v);
      const i = at[v];
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
      for (let e = adjStart[v]; e < adjStart[v + 1]; e++) {
        const n = adj[e];
        if (piece[n] < 0) {
          piece[n] = start;
          stack.push(n);
        }
      }
    }
    if (members.length < 2 || Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) > maxSize) continue;
    avg.fill(0);
    for (const v of members) for (let s = 0; s < S; s++) avg[s] += W[v * S + s];
    for (let s = 0; s < S; s++) avg[s] /= members.length;
    for (const v of members) W.set(avg, v * S);
  }
}

/**
 * Drop the triangles that join body parts far apart in the skeleton (a hand
 * fused to the thigh, a forearm to the ribs): `farM` marks those pairs.
 * Parts one or two bones apart (arm ↔ chest, thigh ↔ thigh, neck ↔ shoulder)
 * keep their triangles: cutting those left the body full of small holes on
 * bulky models (armour, monsters). When cutting would remove more than a
 * small share of the mesh, it is a bulky model, not a fused statue: keep it whole.
 */
function cutBridges(geo: BufferGeometry, rep: Int32Array, dom: Int32Array, farM: Uint8Array, S: number) {
  const count = geo.attributes.position.count;
  const src = geo.index ? geo.index.array : Array.from({ length: count - (count % 3) }, (_, i) => i);
  const kept: number[] = [];
  // Material groups are triangle ranges: rebuild them for the kept triangles.
  const groups = geo.groups.length ? geo.groups : [{ start: 0, count: src.length, materialIndex: 0 }];
  const newGroups: { start: number; count: number; materialIndex: number }[] = [];
  for (const g of groups) {
    const start = kept.length;
    const end = Math.min(src.length, g.start + g.count);
    for (let t = g.start; t + 2 < end; t += 3) {
      const a = dom[rep[src[t]]], b = dom[rep[src[t + 1]]], c = dom[rep[src[t + 2]]];
      if (!farM[a * S + b] && !farM[b * S + c] && !farM[a * S + c]) kept.push(src[t], src[t + 1], src[t + 2]);
    }
    newGroups.push({ start, count: kept.length - start, materialIndex: g.materialIndex ?? 0 });
  }
  const dropped = src.length - kept.length;
  if (dropped === 0 || dropped > src.length * MAX_CUT_SHARE) return;
  geo.setIndex(kept);
  if (geo.groups.length) {
    geo.clearGroups();
    for (const g of newGroups) geo.addGroup(g.start, g.count, g.materialIndex);
  }
}

/**
 * Build the skeleton and turn every mesh into a skinned mesh bound to it.
 * Meshes are moved straight under `root` with their geometry baked in root
 * space. Does nothing when the model already has its own skeleton.
 */
/** Most of the mesh a bridge cut may remove (more = a bulky model: keep it whole). */
const MAX_CUT_SHARE = 0.015;
/** Bones this many steps apart (or more) in the skeleton count as unrelated parts. */
const FAR_HOPS = 3;

/** Let the browser draw a frame and handle input between heavy steps. */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * Like {@link applyAutoRig}, but works mesh by mesh with pauses, so adding a
 * big statue (90k triangles) doesn't freeze the editor for a second.
 */
export async function applyAutoRigAsync(root: Object3D, joints: RigJoints, paint?: RigPaintStroke[]): Promise<boolean> {
  const steps = autoRigSteps(root, joints, paint);
  let r = steps.next();
  while (!r.done) {
    await breathe();
    r = steps.next();
  }
  return r.value;
}

export function applyAutoRig(root: Object3D, joints: RigJoints, paint?: RigPaintStroke[]): boolean {
  const steps = autoRigSteps(root, joints, paint);
  let r = steps.next();
  while (!r.done) r = steps.next();
  return r.value;
}

/** The auto-rig as steps: it pauses (yields) after each mesh and after each heavy pass. */
function* autoRigSteps(root: Object3D, joints: RigJoints, paint?: RigPaintStroke[]): Generator<void, boolean> {
  if (hasOwnSkeleton(root)) return false;
  root.updateWorldMatrix(true, true);
  const inv = new Matrix4().copy(root.matrixWorld).invert();

  // Bones with no rotation: the position is the offset from the parent joint.
  const bones = new Map<string, Bone>();
  const height = Math.max(joints.headTop[1] - Math.min(joints.toeL[1], joints.toeR[1], joints.footL[1]), 1e-6);
  for (const [name, at, parent] of BONES) {
    const b = new Bone();
    b.name = name;
    const p = new Vector3(...joints[at]);
    if (parent) {
      const pj = BONES.find((x) => x[0] === parent)![1];
      p.sub(new Vector3(...joints[pj]));
      bones.get(parent)!.add(b);
    }
    b.position.copy(p);
    bones.set(name, b);
  }
  const hips = bones.get("mixamorigHips")!;
  hips.userData[AUTO_RIG] = true;
  root.add(hips);
  root.updateMatrixWorld(true);
  const list = [...bones.values()];
  const skeleton = new Skeleton(list);

  // Weighting segments: start joint → end joint (or a point for end bones).
  // Spine1 shares its joint with Spine2, which takes the upper chest.
  // End bones (hand, toes) have no joint after them: they get a length along
  // the limb, so long fingers or claws stay with the hand instead of jumping
  // to the shin they hang beside.
  const tipOf = (at: JointId): Vector3 => {
    const p = new Vector3(...joints[at]);
    const parentJoint = BONES.find((x) => x[3] === at)?.[1];
    if (!parentJoint) return p;
    const d = p.clone().sub(new Vector3(...joints[parentJoint]));
    return p.addScaledVector(d, 0.75);
  };
  const segs = BONES.flatMap(([, at, , to, thick], index) =>
    thick > 0
      ? [{ index, a: new Vector3(...joints[at]), b: to ? new Vector3(...joints[to]) : tipOf(at), r: thick * height }]
      : [],
  );

  const meshes: Mesh[] = [];
  root.traverse((o) => {
    const m = o as Mesh;
    if (m.isMesh && !m.userData.editorOnly && m.geometry?.attributes.position) meshes.push(m);
  });

  // Which weighted bones touch each other (parent ↔ child, skipping unweighted
  // bones). A vertex only blends between touching bones, so a hand resting on
  // the thigh or the inner thighs never get stitched together and torn apart.
  const segOfBone = new Map(segs.map((s, i) => [BONES[s.index][0], i]));
  const near = segs.map((_, i) => new Set([i]));
  segs.forEach((s, i) => {
    for (let parent = BONES[s.index][2]; parent; parent = BONES.find((b) => b[0] === parent)![2]) {
      const pi = segOfBone.get(parent);
      if (pi === undefined) continue;
      near[i].add(pi);
      near[pi].add(i);
      break;
    }
  });

  const S = segs.length;
  const nearM = new Uint8Array(S * S);
  near.forEach((set, i) => set.forEach((j) => (nearM[i * S + j] = 1)));
  // Steps between every two weighted bones along the skeleton (breadth-first).
  const farM = new Uint8Array(S * S);
  for (let i = 0; i < S; i++) {
    const dist = new Array<number>(S).fill(Infinity);
    dist[i] = 0;
    const queue = [i];
    while (queue.length) {
      const x = queue.shift()!;
      for (const y of near[x]) if (dist[y] === Infinity) {
        dist[y] = dist[x] + 1;
        queue.push(y);
      }
    }
    for (let j = 0; j < S; j++) farM[i * S + j] = dist[j] >= FAR_HOPS ? 1 : 0;
  }
  // The same as flat lists (CSR), for the hot loops.
  const nearStart = new Int32Array(S + 1);
  near.forEach((set, i) => (nearStart[i + 1] = nearStart[i] + set.size));
  const nearCols = Int32Array.from(near.flatMap((set) => [...set]));
  // Segments as numbers: start xyz, direction xyz, 1/length², 1/radius².
  const sg = new Float64Array(S * 8);
  segs.forEach((s, i) => {
    const d = new Vector3().subVectors(s.b, s.a);
    const l2 = d.lengthSq();
    sg.set([s.a.x, s.a.y, s.a.z, d.x, d.y, d.z, l2 > 0 ? 1 / l2 : 0, 1 / (s.r * s.r)], i * 8);
  });
  for (const mesh of meshes) {
    const local = new Matrix4().multiplyMatrices(inv, mesh.matrixWorld);
    const geo = mesh.geometry.clone();
    // Morph targets would need baking too; these static models don't use them.
    geo.morphAttributes = {};
    geo.applyMatrix4(local);
    if (local.determinant() < 0) flipWinding(geo);
    const pos = geo.attributes.position;
    const { rep, count, adj, adjStart } = weldGraph(geo, height * 1e-4);

    // 1. Blender-style bone heat (heatWeights.ts): each vertex is tied to the
    //    nearest bone it can see, then the weights spread along the surface.
    //    If that fails for some odd mesh, the older distance weights are used.
    let W = new Float32Array(count * S);
    let dom = new Int32Array(count); // closest bone of each vertex
    let heated = false;
    try {
      const U = new Float32Array(count * 3);
      const done = new Uint8Array(count);
      for (let i = 0; i < pos.count; i++) {
        const r = rep[i];
        if (done[r]) continue;
        done[r] = 1;
        U[r * 3] = pos.getX(i);
        U[r * 3 + 1] = pos.getY(i);
        U[r * 3 + 2] = pos.getZ(i);
      }
      const ix = geo.index;
      const nt = ix ? ix.count : pos.count - (pos.count % 3);
      const tris = new Int32Array(nt);
      for (let t = 0; t < nt; t++) tris[t] = rep[ix ? ix.getX(t) : t];
      const h = heatWeights({ pos: U, count, adj, adjStart, tris, segs, height });
      W = h.W;
      dom = h.dom;
      // Same rule as before: a vertex blends only between its bone and the touching ones.
      for (let v = 0; v < count; v++) {
        const row = v * S, nb = dom[v] * S;
        let total = 0;
        for (let s = 0; s < S; s++) {
          if (!nearM[nb + s]) W[row + s] = 0;
          total += W[row + s];
        }
        if (total > 0) for (let s = 0; s < S; s++) W[row + s] /= total;
        else W[row + dom[v]] = 1;
      }
      heated = true;
    } catch (e) {
      console.warn("Bone heat failed, using distance weights", e);
      W = new Float32Array(count * S);
      dom = new Int32Array(count);
    }
    const seen = new Uint8Array(count);
    if (heated) seen.fill(1);
    for (let i = 0; i < pos.count; i++) {
      const r = rep[i];
      if (seen[r]) continue;
      seen[r] = 1;
      const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
      let best = 0, bestW = -1;
      const row = r * S;
      for (let s = 0; s < S; s++) {
        // Distance from the point to the bone segment, in units of the part's thickness.
        const o = s * 8;
        const dx = px - sg[o], dy = py - sg[o + 1], dz = pz - sg[o + 2];
        let t = (dx * sg[o + 3] + dy * sg[o + 4] + dz * sg[o + 5]) * sg[o + 6];
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = dx - sg[o + 3] * t, ey = dy - sg[o + 4] * t, ez = dz - sg[o + 5] * t;
        const d2 = (ex * ex + ey * ey + ez * ez) * sg[o + 7];
        const ws = 1 / (d2 * d2 + 1e-4);
        W[row + s] = ws;
        if (ws > bestW) {
          bestW = ws;
          best = s;
        }
      }
      dom[r] = best;
      let total = 0;
      const nb = best * S;
      for (let s = 0; s < S; s++) {
        if (!nearM[nb + s]) W[row + s] = 0;
        total += W[row + s];
      }
      for (let s = 0; s < S; s++) W[row + s] /= total || 1;
    }

    yield;
    // 2. Smooth the weights along the surface, so neighbouring vertices move
    //    alike and no triangle gets pulled into a spike. Smoothing doesn't
    //    cross where two unrelated parts touch (a hand fused to the thigh).
    // Only the bones a vertex may use (its own and the touching ones, at most
    // five) are smoothed, so this stays quick on big models.
    let src = W, dst = new Float32Array(W.length);
    for (let it = 0; it < (heated ? 0 : 6); it++) {
      for (let v = 0; v < count; v++) {
        const row = v * S;
        const dv = dom[v];
        const c0 = nearStart[dv], c1 = nearStart[dv + 1];
        for (let ci = c0; ci < c1; ci++) dst[row + nearCols[ci]] = 0;
        let links = 0;
        for (let e = adjStart[v]; e < adjStart[v + 1]; e++) {
          const n = adj[e];
          if (!nearM[dv * S + dom[n]]) continue;
          links++;
          const nr = n * S;
          for (let ci = c0; ci < c1; ci++) dst[row + nearCols[ci]] += src[nr + nearCols[ci]];
        }
        const k = links ? 0.5 / links : 0;
        for (let ci = c0; ci < c1; ci++) {
          const c = row + nearCols[ci];
          dst[c] = links ? 0.5 * src[c] + k * dst[c] : src[c];
        }
      }
      [src, dst] = [dst, src];
    }
    if (src !== W) W.set(src);
    for (let v = 0; v < count; v++) {
      const row = v * S;
      const c0 = nearStart[dom[v]], c1 = nearStart[dom[v] + 1];
      let total = 0;
      for (let ci = c0; ci < c1; ci++) total += W[row + nearCols[ci]];
      if (total > 0) for (let ci = c0; ci < c1; ci++) W[row + nearCols[ci]] /= total;
    }

    // 3. Small separate pieces (spikes, claws, armour plates, horns) move as
    //    one solid piece: every vertex gets the piece's average weights.
    rigidPieces(W, S, count, adj, adjStart, geo, rep, height * 0.16);

    // A statue's hand fused to its thigh (or a forearm to the ribs) has triangles
    // joining the two: when the arm swings they stretch into long webs. Cut
    // them, like a rigger separating the hand from the leg (only a few, see cutBridges).
    cutBridges(geo, rep, dom, farM, S);

    // 4. Four strongest bones per vertex.
    const idx = new Uint16Array(pos.count * 4);
    const wts = new Float32Array(pos.count * 4);
    const w = new Float32Array(S);
    for (let i = 0; i < pos.count; i++) {
      w.set(W.subarray(rep[i] * S, rep[i] * S + S));
      let total = 0;
      for (let k = 0; k < 4; k++) {
        let bi = -1, bw = 1e-6;
        for (let s = 0; s < S; s++) if (w[s] > bw) {
          bw = w[s];
          bi = s;
        }
        if (bi < 0) break;
        idx[i * 4 + k] = segs[bi].index;
        wts[i * 4 + k] = bw;
        total += bw;
        w[bi] = 0;
      }
      if (total === 0) {
        idx[i * 4] = 0; // hips
        wts[i * 4] = 1;
        total = 1;
      }
      for (let k = 0; k < 4; k++) wts[i * 4 + k] /= total;
    }
    // 5. The user's weight-paint dabs (bone studio), in root space like this geometry.
    if (paint?.length) paintRigWeights(pos, idx, wts, paint, (n) => BONES.findIndex((x) => x[0] === n));
    geo.setAttribute("skinIndex", new BufferAttribute(idx, 4));
    geo.setAttribute("skinWeight", new BufferAttribute(wts, 4));

    const skinned = new SkinnedMesh(geo, mesh.material as Material | Material[]);
    skinned.name = mesh.name;
    skinned.castShadow = mesh.castShadow;
    skinned.receiveShadow = mesh.receiveShadow;
    skinned.frustumCulled = false;
    skinned.userData[AUTO_RIG] = true;
    root.add(skinned);
    skinned.updateMatrixWorld(true);
    skinned.bind(skeleton, skinned.matrixWorld);
    mesh.parent?.remove(mesh);
    yield;
  }
  return true;
}
