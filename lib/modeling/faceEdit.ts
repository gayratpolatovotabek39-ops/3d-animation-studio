import { BufferAttribute, BufferGeometry, Vector3 } from "three";
import type { Vec3 } from "@/types/scene";

/**
 * Face editing (like Blender's E / I on a face): push a flat face of a shape
 * out or in. The face is found by its plane (a normal and a point on it, in
 * the shape's own space), so the step still finds it after earlier steps.
 *
 * - distance > 0 pulls the face out (new side walls connect it to the shape),
 *   distance < 0 pushes it in (a pocket).
 * - inset shrinks the moved face toward its centre first (0–0.95), so only the
 *   middle comes out / goes in and a rim stays: a boss or a recess.
 */
export interface FaceEditParams {
  normal: Vec3;
  point: Vec3;
  distance: number;
  inset: number;
}

const ANGLE = Math.cos((8 * Math.PI) / 180);

/** Key for welding positions (box faces have their own copies of each corner). */
const key = (v: Vector3) => `${Math.round(v.x * 1e4)},${Math.round(v.y * 1e4)},${Math.round(v.z * 1e4)}`;

export function extrudeFace(source: BufferGeometry, p: FaceEditParams): BufferGeometry | null {
  const geo = source.index ? source.toNonIndexed() : source.clone();
  const pos = geo.getAttribute("position");
  const nor = geo.getAttribute("normal");
  const uvA = geo.getAttribute("uv");
  if (!pos) return null;
  const n = new Vector3(...p.normal).normalize();
  const plane = new Vector3(...p.point);
  const size = (() => {
    geo.computeBoundingBox();
    return geo.boundingBox!.getSize(new Vector3()).length() || 1;
  })();
  const eps = size * 0.002;

  const a = new Vector3(), b = new Vector3(), c = new Vector3(), fn = new Vector3();
  const tri = pos.count / 3;
  const inFace: boolean[] = [];
  for (let t = 0; t < tri; t++) {
    a.fromBufferAttribute(pos, t * 3);
    b.fromBufferAttribute(pos, t * 3 + 1);
    c.fromBufferAttribute(pos, t * 3 + 2);
    fn.subVectors(c, b).cross(new Vector3().subVectors(a, b)).normalize();
    const flat = fn.dot(n) > ANGLE;
    const onPlane = [a, b, c].every((v) => Math.abs(new Vector3().subVectors(v, plane).dot(n)) < eps);
    inFace.push(flat && onPlane);
  }
  if (!inFace.some(Boolean)) return null;

  // Centre of the face and its boundary (edges used by only one face triangle).
  const centre = new Vector3();
  let count = 0;
  const edges = new Map<string, { a: Vector3; b: Vector3; uses: number }>();
  for (let t = 0; t < tri; t++) {
    if (!inFace[t]) continue;
    const vs = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(pos, t * 3 + k));
    for (const v of vs) {
      centre.add(v);
      count++;
    }
    for (let k = 0; k < 3; k++) {
      const u = vs[k], w = vs[(k + 1) % 3];
      const fwd = `${key(u)}|${key(w)}`, back = `${key(w)}|${key(u)}`;
      const e = edges.get(back);
      if (e) e.uses++;
      else edges.set(fwd, { a: u, b: w, uses: 1 });
    }
  }
  centre.divideScalar(count);
  const inset = Math.min(0.95, Math.max(0, p.inset));
  const moved = (v: Vector3) => v.clone().sub(centre).multiplyScalar(1 - inset).add(centre).addScaledVector(n, p.distance);

  const P: number[] = [], N: number[] = [], U: number[] = [];
  const push = (v: Vector3, nv: Vector3, u: number, w: number) => {
    P.push(v.x, v.y, v.z);
    N.push(nv.x, nv.y, nv.z);
    U.push(u, w);
  };
  const nv = new Vector3();
  for (let t = 0; t < tri; t++) {
    for (let k = 0; k < 3; k++) {
      const i = t * 3 + k;
      const v = new Vector3().fromBufferAttribute(pos, i);
      if (nor) nv.fromBufferAttribute(nor, i);
      // The face itself moves; everything else stays.
      push(inFace[t] ? moved(v) : v, inFace[t] ? n : nv, uvA ? uvA.getX(i) : 0, uvA ? uvA.getY(i) : 0);
    }
  }
  // Side walls (or the flat rim of an inset) along the face's outline.
  const wallN = new Vector3();
  for (const e of edges.values()) {
    if (e.uses !== 1) continue;
    const a2 = moved(e.a), b2 = moved(e.b);
    wallN.subVectors(e.b, e.a).cross(new Vector3().subVectors(b2, e.a)).normalize();
    if (!Number.isFinite(wallN.x) || wallN.lengthSq() < 0.5) continue; // nothing moved
    push(e.a, wallN, 0, 0);
    push(e.b, wallN, 1, 0);
    push(b2, wallN, 1, 1);
    push(e.a, wallN, 0, 0);
    push(b2, wallN, 1, 1);
    push(a2, wallN, 0, 1);
  }

  const out = new BufferGeometry();
  out.setAttribute("position", new BufferAttribute(new Float32Array(P), 3));
  out.setAttribute("normal", new BufferAttribute(new Float32Array(N), 3));
  out.setAttribute("uv", new BufferAttribute(new Float32Array(U), 2));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  geo.dispose();
  return out;
}

/**
 * Plane of the flat side of a shape that faces a direction (+X, −Y…): its
 * outermost vertices along that axis. For the quick face buttons.
 */
export function sidePlane(geo: BufferGeometry, dir: Vec3): { normal: Vec3; point: Vec3 } {
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const point: Vec3 = [
    dir[0] > 0 ? bb.max.x : dir[0] < 0 ? bb.min.x : (bb.min.x + bb.max.x) / 2,
    dir[1] > 0 ? bb.max.y : dir[1] < 0 ? bb.min.y : (bb.min.y + bb.max.y) / 2,
    dir[2] > 0 ? bb.max.z : dir[2] < 0 ? bb.min.z : (bb.min.z + bb.max.z) / 2,
  ];
  return { normal: dir, point };
}
