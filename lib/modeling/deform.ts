import { BufferAttribute, BufferGeometry, Vector3 } from "three";
import type { SculptStamp, ShapeDeform } from "@/types/scene";

/**
 * 🧱 Shape deform (Shaklni o'zgartirish): Blender's Simple Deform (taper,
 * twist, bend), shear, Cast (inflate), Displace (bumpy surface) and sculpt
 * brush dabs, all as plain numbers on the object, so they stay editable and
 * undoable. The shape is first split into small triangles (a cube has only 12,
 * which can't bend), then every point is moved by a function of where it is:
 * points shared by neighbouring triangles move the same way, so no cracks.
 */

export const DEFAULT_DEFORM: ShapeDeform = {
  segments: 12,
  taper: 0,
  bulge: 0,
  tiltX: 0,
  tiltZ: 0,
  twist: 0,
  bend: 0,
  inflate: 0,
  noise: 0,
  noiseScale: 3,
  seed: 1,
  smooth: false,
  stamps: [],
};

/** Ready-made looks to start from: [label, changes]. */
export const DEFORM_PRESETS: [string, Partial<ShapeDeform>][] = [
  ["🪨 Tosh", { segments: 16, inflate: 0.35, noise: 0.08, noiseScale: 2.5, smooth: true }],
  ["🛢 Bochka", { segments: 16, bulge: 0.25, smooth: false }],
  ["⏳ Qum soat", { segments: 16, bulge: -0.45, smooth: true }],
  ["🔺 Uchli", { segments: 12, taper: 0.85 }],
  ["🌀 Buralgan", { segments: 20, twist: 90 }],
  ["🍌 Egilgan", { segments: 20, bend: 60, smooth: true }],
  ["🍬 Yostiq", { segments: 16, inflate: 0.45, smooth: true }],
  ["🗼 Qiya minora", { segments: 12, tiltX: 15 }],
];

/** Every value at rest: nothing to do. */
export function isIdentityDeform(d: ShapeDeform | null | undefined): boolean {
  return (
    !d ||
    (!d.taper && !d.bulge && !d.tiltX && !d.tiltZ && !d.twist && !d.bend && !d.inflate && !d.noise && !d.stamps.length && !d.smooth)
  );
}

// ---------- splitting into small triangles ----------

/** Most triangles a deformed shape may have (keeps weak PCs fast). */
const MAX_TRIS = 120000;

/**
 * Split every triangle into 4 (midpoints), `levels` times. All triangles are
 * split alike, so neighbours share their new points (no T-junction cracks).
 */
function subdivide(geo: BufferGeometry, levels: number): BufferGeometry {
  let pos = geo.attributes.position.array as ArrayLike<number>;
  const hasUv = !!geo.attributes.uv;
  let uv = hasUv ? (geo.attributes.uv.array as ArrayLike<number>) : null;
  for (let l = 0; l < levels; l++) {
    const tri = pos.length / 9;
    const P = new Float32Array(tri * 36);
    const U = uv ? new Float32Array(tri * 24) : null;
    for (let t = 0; t < tri; t++) {
      const p = (k: number, c: number) => pos[t * 9 + k * 3 + c];
      const m = (a: number, b: number, c: number) => (p(a, c) + p(b, c)) / 2;
      // Corners 0,1,2 and midpoints 3 (0-1), 4 (1-2), 5 (2-0).
      const pt = (k: number, c: number) => (k < 3 ? p(k, c) : k === 3 ? m(0, 1, c) : k === 4 ? m(1, 2, c) : m(2, 0, c));
      const q = (k: number, c: number) => uv![t * 6 + k * 2 + c];
      const mq = (a: number, b: number, c: number) => (q(a, c) + q(b, c)) / 2;
      const ut = (k: number, c: number) => (k < 3 ? q(k, c) : k === 3 ? mq(0, 1, c) : k === 4 ? mq(1, 2, c) : mq(2, 0, c));
      const out = [0, 3, 5, 3, 1, 4, 5, 4, 2, 3, 4, 5];
      out.forEach((k, j) => {
        for (let c = 0; c < 3; c++) P[t * 36 + j * 3 + c] = pt(k, c);
        if (U) for (let c = 0; c < 2; c++) U[t * 24 + j * 2 + c] = ut(k, c);
      });
    }
    pos = P;
    uv = U;
  }
  const out = new BufferGeometry();
  out.setAttribute("position", new BufferAttribute(pos instanceof Float32Array ? pos : Float32Array.from(pos), 3));
  if (uv) out.setAttribute("uv", new BufferAttribute(uv instanceof Float32Array ? uv : Float32Array.from(uv), 2));
  return out;
}

// ---------- noise ----------

function hash(x: number, y: number, z: number, seed: number) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647 + seed * 144665) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/** Smooth 3D value noise, about −1…1. */
function noise3(x: number, y: number, z: number, seed: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const fx = x - xi, fy = y - yi, fz = z - zi;
  const s = (t: number) => t * t * (3 - 2 * t);
  const u = s(fx), v = s(fy), w = s(fz);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash(xi + dx, yi + dy, zi + dz, seed);
  return (
    l(
      l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v),
      l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v),
      w,
    ) *
      2 -
    1
  );
}

/** Two octaves: big bumps with smaller ones on top (a rock, not a blob). */
const fbm = (x: number, y: number, z: number, seed: number) =>
  noise3(x, y, z, seed) * 0.7 + noise3(x * 2.3 + 17, y * 2.3 + 5, z * 2.3 + 11, seed + 1) * 0.3;

// ---------- the deform ----------

const DEG = Math.PI / 180;

/** Welded points (shared by triangles): deform each once, then copy back to the triangle corners. */
interface Welded {
  /** Unique positions (stride 3). */
  pts: Float32Array;
  /** Triangle corner → unique point. */
  of: Int32Array;
}

function weld(pos: ArrayLike<number>): Welded {
  const ids = new Map<string, number>();
  const n = pos.length / 3;
  const of = new Int32Array(n);
  const list: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const k = `${Math.round(x * 1e5)},${Math.round(y * 1e5)},${Math.round(z * 1e5)}`;
    let id = ids.get(k);
    if (id === undefined) {
      id = list.length / 3;
      ids.set(k, id);
      list.push(x, y, z);
    }
    of[i] = id;
  }
  return { pts: Float32Array.from(list), of };
}

/** The shape-wide deforms (everything except the brush dabs), in place on unique points. */
function deformPoints(pts: Float32Array, d: ShapeDeform) {
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < pts.length; i += 3) {
    minX = Math.min(minX, pts[i]);
    maxX = Math.max(maxX, pts[i]);
    minY = Math.min(minY, pts[i + 1]);
    maxY = Math.max(maxY, pts[i + 1]);
    minZ = Math.min(minZ, pts[i + 2]);
    maxZ = Math.max(maxZ, pts[i + 2]);
  }
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, cz = (minZ + maxZ) / 2;
  const H = Math.max(maxY - minY, 1e-6);
  const ext = [maxX - minX, maxY - minY, maxZ - minZ];
  // Flat shapes (a plane) bump along their thin axis; others outwards from the centre.
  const thin = Math.min(...ext) < Math.max(...ext) * 0.02 ? ext.indexOf(Math.min(...ext)) : -1;
  // Inflate target: a ball as big as the shape's average reach.
  let rAvg = 0;
  for (let i = 0; i < pts.length; i += 3) rAvg += Math.hypot(pts[i] - cx, pts[i + 1] - cy, pts[i + 2] - cz);
  rAvg /= Math.max(1, pts.length / 3);

  const twist = d.twist * DEG, bend = d.bend * DEG;
  const tx = Math.tan(Math.max(-80, Math.min(80, d.tiltX)) * DEG), tz = Math.tan(Math.max(-80, Math.min(80, d.tiltZ)) * DEG);
  for (let i = 0; i < pts.length; i += 3) {
    let x = pts[i] - cx, y = pts[i + 1], z = pts[i + 2] - cz;
    const t = (y - minY) / H; // 0 at the bottom, 1 at the top

    // Inflate (Cast to sphere), measured from the centre.
    if (d.inflate) {
      const dy = y - cy;
      const r = Math.hypot(x, dy, z);
      if (r > 1e-9) {
        const k = 1 + d.inflate * (rAvg / r - 1);
        x *= k;
        z *= k;
        y = cy + dy * k;
      }
    }
    // Bumpy surface.
    if (d.noise) {
      const s = d.noiseScale / Math.max(rAvg * 2, 1e-6);
      const h = d.noise * fbm(pts[i] * s, pts[i + 1] * s, pts[i + 2] * s, d.seed);
      if (thin === 0) x += h;
      else if (thin === 1) y += h;
      else if (thin === 2) z += h;
      else {
        const dy = y - cy;
        const r = Math.hypot(x, dy, z) || 1;
        x += (x / r) * h;
        y += (dy / r) * h;
        z += (z / r) * h;
      }
    }
    // Taper and bulge: width changes with height.
    let w = 1 - d.taper * t;
    if (d.bulge) w *= 1 + d.bulge * Math.sin(Math.PI * Math.min(1, Math.max(0, t)));
    x *= w;
    z *= w;
    // Twist around the up axis, more towards the top.
    if (twist) {
      const a = twist * t, c = Math.cos(a), sn = Math.sin(a);
      [x, z] = [x * c - z * sn, x * sn + z * c];
    }
    // Tilt (shear): the top leans over.
    x += tx * (y - minY);
    z += tz * (y - minY);
    // Bend over towards +X around a circle.
    if (Math.abs(bend) > 1e-4) {
      const R = H / bend;
      const phi = bend * ((y - minY) / H);
      const rr = R - x;
      x = R - rr * Math.cos(phi);
      y = minY + rr * Math.sin(phi);
    }
    pts[i] = x + cx;
    pts[i + 1] = y;
    pts[i + 2] = z + cz;
  }
}

/** Apply brush dabs in order, in place on unique points. */
export function applyStamps(pts: Float32Array, stamps: SculptStamp[]) {
  for (const s of stamps) {
    const [px, py, pz] = s.p, [nx, ny, nz] = s.n;
    const r = Math.max(s.r, 1e-6), r2 = r * r;
    const sign = s.mode === "down" ? -1 : 1;
    for (let i = 0; i < pts.length; i += 3) {
      const dx = pts[i] - px, dy = pts[i + 1] - py, dz = pts[i + 2] - pz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= r2) continue;
      const q = 1 - d2 / r2;
      const f = q * q; // soft falloff: full in the middle, nothing at the edge
      if (s.mode === "flat") {
        const h = dx * nx + dy * ny + dz * nz; // height above the dab's plane
        const k = -h * f * Math.min(1, s.a);
        pts[i] += nx * k;
        pts[i + 1] += ny * k;
        pts[i + 2] += nz * k;
      } else {
        const k = sign * s.a * f;
        pts[i] += nx * k;
        pts[i + 1] += ny * k;
        pts[i + 2] += nz * k;
      }
    }
  }
}

/** Normals: per face (flat) or averaged over the faces around each point (smooth). */
function normals(pos: Float32Array, of: Int32Array, count: number, smooth: boolean): Float32Array {
  const N = new Float32Array(pos.length);
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), fn = new Vector3();
  const acc = smooth ? new Float32Array(count * 3) : null;
  for (let t = 0; t < pos.length / 9; t++) {
    a.fromArray(pos, t * 9);
    b.fromArray(pos, t * 9 + 3);
    c.fromArray(pos, t * 9 + 6);
    fn.subVectors(c, b).cross(a.sub(b)); // area-weighted
    if (acc) {
      for (let k = 0; k < 3; k++) {
        const id = of[t * 3 + k] * 3;
        acc[id] += fn.x;
        acc[id + 1] += fn.y;
        acc[id + 2] += fn.z;
      }
    } else {
      fn.normalize();
      for (let k = 0; k < 3; k++) fn.toArray(N, t * 9 + k * 3);
    }
  }
  if (acc) {
    for (let i = 0; i < of.length; i++) {
      fn.fromArray(acc, of[i] * 3).normalize();
      fn.toArray(N, i * 3);
    }
  }
  return N;
}

/** What the last build of each object kept, so brush strokes only add their new dabs. */
interface Cached {
  base: BufferGeometry;
  key: string;
  welded: Welded;
  /** Points after the shape-wide deforms, before any dab. */
  shaped: Float32Array;
  /** Points after `stamps` dabs. */
  current: Float32Array;
  stamps: SculptStamp[];
  uv?: BufferAttribute;
}
const cache = new Map<string, Cached>();

const shapeKey = (d: ShapeDeform) =>
  [d.segments, d.taper, d.bulge, d.tiltX, d.tiltZ, d.twist, d.bend, d.inflate, d.noise, d.noiseScale, d.seed].join(",");

/**
 * The deformed shape. `base` is the shape before deforming (plain or cut);
 * `cacheId` (the object id) lets a brush stroke reuse the previous result.
 * Returns a new geometry the caller owns.
 */
export function deformGeometry(base: BufferGeometry, d: ShapeDeform, cacheId?: string): BufferGeometry {
  const key = shapeKey(d);
  let c = cacheId ? cache.get(cacheId) : undefined;
  if (!c || c.base !== base || c.key !== key) {
    const flat = base.index ? base.toNonIndexed() : base;
    // Fine enough that a side is about `segments` pieces long.
    flat.computeBoundingBox();
    const size = flat.boundingBox!.getSize(new Vector3());
    const target = Math.max(size.x, size.y, size.z, 1e-6) / Math.max(1, d.segments);
    const p = flat.attributes.position;
    let longest = 0;
    for (let t = 0; t < p.count; t += 3)
      for (let k = 0; k < 3; k++) {
        const i = t + k, j = t + ((k + 1) % 3);
        longest = Math.max(longest, Math.hypot(p.getX(i) - p.getX(j), p.getY(i) - p.getY(j), p.getZ(i) - p.getZ(j)));
      }
    let levels = Math.max(0, Math.ceil(Math.log2(longest / target)));
    while (levels > 0 && (p.count / 3) * 4 ** levels > MAX_TRIS) levels--;
    const fine = levels ? subdivide(flat, levels) : flat;
    const welded = weld(fine.attributes.position.array);
    const shaped = welded.pts.slice();
    deformPoints(shaped, d);
    const uv = fine.attributes.uv as BufferAttribute | undefined;
    c = { base, key, welded, shaped, current: shaped.slice(), stamps: [], uv };
    if (fine !== flat) fine.dispose();
    if (flat !== base) flat.dispose();
    if (cacheId) cache.set(cacheId, c);
  }
  // Brush dabs: only the new ones when the list just grew.
  const grew = c.stamps.length <= d.stamps.length && c.stamps.every((s, i) => s === d.stamps[i]);
  if (!grew) {
    c.current = c.shaped.slice();
    c.stamps = [];
  }
  applyStamps(c.current, d.stamps.slice(c.stamps.length));
  c.stamps = d.stamps;

  const { of } = c.welded;
  const pos = new Float32Array(of.length * 3);
  for (let i = 0; i < of.length; i++) {
    pos[i * 3] = c.current[of[i] * 3];
    pos[i * 3 + 1] = c.current[of[i] * 3 + 1];
    pos[i * 3 + 2] = c.current[of[i] * 3 + 2];
  }
  const out = new BufferGeometry();
  out.setAttribute("position", new BufferAttribute(pos, 3));
  out.setAttribute("normal", new BufferAttribute(normals(pos, of, c.current.length / 3, d.smooth), 3));
  if (c.uv) out.setAttribute("uv", c.uv.clone());
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/** Forget an object's cached build (deleted object). */
export const dropDeformCache = (id: string) => cache.delete(id);
