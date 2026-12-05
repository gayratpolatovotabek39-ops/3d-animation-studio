import { Vector3 } from "three";
import {
  edgeKey,
  edgeRing,
  faceCenter,
  faceEdgeKeys,
  faceNormal,
  keyEdge,
  selFromEdges,
  selFromFaces,
  selFromVerts,
  topology,
  vcount,
  vget,
  type Edge,
  type MeshSelection,
} from "./editMesh";
import type { EditMesh } from "@/types/scene";

/**
 * Edit Mode operators (Blender's mesh tools, simplified). Each one is pure:
 * mesh + selection + numbers in → new mesh + what is selected afterwards.
 * Being pure, "Adjust Last Operation" just runs them again from the mesh as it
 * was before, with the new numbers.
 */

export interface OpResult {
  mesh: EditMesh;
  sel: MeshSelection;
}

const clone = (m: EditMesh): EditMesh => ({ ...m, v: [...m.v], f: m.f.map((f) => [...f]) });
const push = (m: EditMesh, p: Vector3) => (m.v.push(p.x, p.y, p.z), m.v.length / 3 - 1);
const setV = (m: EditMesh, i: number, p: Vector3) => {
  m.v[i * 3] = p.x;
  m.v[i * 3 + 1] = p.y;
  m.v[i * 3 + 2] = p.z;
};

/** Drop vertices no face uses (keeps the order), and faces with fewer than 3 corners. */
export function compact(m: EditMesh): { mesh: EditMesh; map: Int32Array } {
  const faces = m.f
    .map((f) => f.filter((x, i) => x !== f[(i + 1) % f.length]))
    .filter((f) => new Set(f).size >= 3);
  const used = new Uint8Array(vcount(m));
  for (const f of faces) for (const i of f) used[i] = 1;
  const map = new Int32Array(vcount(m)).fill(-1);
  const v: number[] = [];
  for (let i = 0; i < used.length; i++)
    if (used[i]) {
      map[i] = v.length / 3;
      v.push(m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]);
    }
  return { mesh: { ...m, v, f: faces.map((f) => f.map((i) => map[i])) }, map };
}

/** Faces split into groups that touch each other by an edge. */
function regions(m: EditMesh, faces: number[]): number[][] {
  const topo = topology(m);
  const inSel = new Set(faces);
  const seen = new Set<number>();
  const out: number[][] = [];
  for (const start of faces) {
    if (seen.has(start)) continue;
    const group: number[] = [];
    const stack = [start];
    seen.add(start);
    while (stack.length) {
      const fi = stack.pop()!;
      group.push(fi);
      for (const k of faceEdgeKeys(m.f[fi]))
        for (const o of topo.edgeFaces.get(k) ?? [])
          if (inSel.has(o) && !seen.has(o)) {
            seen.add(o);
            stack.push(o);
          }
    }
    out.push(group);
  }
  return out;
}

// ---------- E: extrude ----------

/**
 * Extrude faces (E): the faces are lifted along their normal by `distance`
 * and side walls join them to where they were. `individual` (Alt+E) moves
 * every face on its own normal; otherwise each connected group moves together
 * along its average normal (Blender: Extrude Region).
 */
export function extrudeFaces(src: EditMesh, faces: number[], distance: number, individual = false): OpResult {
  const m = clone(src);
  const groups = individual ? faces.map((f) => [f]) : regions(m, faces);
  const n = new Vector3(), t = new Vector3(), p = new Vector3();
  for (const group of groups) {
    n.set(0, 0, 0);
    for (const fi of group) n.add(faceNormal(m, m.f[fi], t));
    n.normalize().multiplyScalar(distance);
    // Edges on the group's border (used by one face of the group), in that face's direction.
    const count = new Map<string, number>();
    for (const fi of group) for (const k of faceEdgeKeys(m.f[fi])) count.set(k, (count.get(k) ?? 0) + 1);
    const border: Edge[] = [];
    for (const fi of group) {
      const f = m.f[fi];
      f.forEach((a, i) => {
        const b = f[(i + 1) % f.length];
        if (count.get(edgeKey(a, b)) === 1) border.push([a, b]);
      });
    }
    // Copy the group's corners; the copies are moved, the old ones stay for the walls.
    const copy = new Map<number, number>();
    for (const fi of group)
      for (const a of m.f[fi])
        if (!copy.has(a)) copy.set(a, push(m, vget(m, a, p).add(n)));
    for (const fi of group) m.f[fi] = m.f[fi].map((a) => copy.get(a)!);
    for (const [a, b] of border) m.f.push([a, b, copy.get(b)!, copy.get(a)!]);
  }
  // Corners inside a group were copied too: the old ones are no longer used.
  const { mesh } = compact(m);
  return { mesh, sel: selFromFaces(mesh, faces.filter((f) => f < mesh.f.length)) };
}

/**
 * Extrude edges (E with edges, no faces): each border edge grows a new face,
 * pushed along the normal of the face it belongs to (or up for a flat strip).
 */
export function extrudeEdges(src: EditMesh, edges: Edge[], distance: number): OpResult {
  const m = clone(src);
  const topo = topology(src);
  const n = new Vector3(), p = new Vector3();
  const copy = new Map<number, number>();
  const dirOf = new Map<number, Vector3>();
  const newEdges: Edge[] = [];
  const work: { a: number; b: number }[] = [];
  for (const [x, y] of edges) {
    const faces = topo.edgeFaces.get(edgeKey(x, y)) ?? [];
    if (faces.length !== 1) continue; // only border edges can grow a face
    const f = src.f[faces[0]];
    const i = f.findIndex((v, k) => edgeKey(v, f[(k + 1) % f.length]) === edgeKey(x, y));
    const a = f[i], b = f[(i + 1) % f.length];
    faceNormal(src, f, n);
    for (const v of [a, b]) dirOf.set(v, (dirOf.get(v) ?? new Vector3()).add(n));
    work.push({ a, b });
  }
  for (const [v, d] of dirOf) copy.set(v, push(m, vget(m, v, p).add(d.normalize().multiplyScalar(distance))));
  for (const { a, b } of work) {
    m.f.push([b, a, copy.get(a)!, copy.get(b)!]);
    newEdges.push([copy.get(a)!, copy.get(b)!]);
  }
  return { mesh: m, sel: selFromEdges(m, newEdges) };
}

// ---------- I: inset ----------

/** Inset faces (I, each face on its own): a smaller copy inside each face plus a rim. */
export function insetFaces(src: EditMesh, faces: number[], thickness: number, depth = 0): OpResult {
  const m = clone(src);
  const c = new Vector3(), n = new Vector3(), p = new Vector3();
  const t = Math.min(0.99, Math.max(0.01, thickness));
  for (const fi of faces) {
    const f = m.f[fi];
    faceCenter(m, f, c);
    faceNormal(m, f, n);
    const inner = f.map((a) => push(m, vget(m, a, p).lerp(c, t).addScaledVector(n, depth)));
    f.forEach((a, i) => {
      const j = (i + 1) % f.length;
      m.f.push([a, f[j], inner[j], inner[i]]);
    });
    m.f[fi] = inner;
  }
  return { mesh: m, sel: selFromFaces(m, faces) };
}

// ---------- Ctrl+R: loop cut ----------

/** Where a loop cut would go (for the yellow preview): pairs of points, shape space. */
export function loopCutPreview(m: EditMesh, edge: Edge, cuts: number, factor = 0.5): Vector3[][] {
  const { steps } = edgeRing(m, edge);
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), d = new Vector3();
  const out: Vector3[][] = [];
  for (const s of steps) {
    vget(m, s.a[0], a);
    vget(m, s.a[1], b);
    vget(m, s.b[0], c);
    vget(m, s.b[1], d);
    for (let k = 1; k <= cuts; k++) {
      const t = cuts === 1 ? factor : k / (cuts + 1);
      out.push([a.clone().lerp(b, t), c.clone().lerp(d, t)]);
    }
  }
  return out;
}

/**
 * Loop cut (Ctrl+R): every edge of the ring is split `cuts` times and the new
 * points are joined across each quad, making new edge loops. With one cut
 * `factor` slides it along the ring (0.5 = middle). Faces at the ends of the
 * ring (triangles, n-gons) get the new points in their outline.
 */
export function loopCut(src: EditMesh, edge: Edge, cuts: number, factor = 0.5): OpResult {
  const m = clone(src);
  const { steps, edges } = edgeRing(src, edge);
  if (!steps.length) return { mesh: src, sel: selFromEdges(src, []) };
  cuts = Math.max(1, Math.min(32, Math.round(cuts)));
  const pa = new Vector3(), pb = new Vector3();
  // New points of each ring edge, ordered from its `from` vertex.
  const along = new Map<string, { from: number; ids: number[] }>();
  for (const [k, [from, to]] of edges) {
    vget(m, from, pa);
    vget(m, to, pb);
    const ids: number[] = [];
    for (let i = 1; i <= cuts; i++) ids.push(push(m, pa.clone().lerp(pb, cuts === 1 ? factor : i / (cuts + 1))));
    along.set(k, { from, ids });
  }
  /** New points between x and y, in the order x → y. */
  const between = (x: number, y: number) => {
    const e = along.get(edgeKey(x, y));
    if (!e) return [];
    return e.from === x ? e.ids : [...e.ids].reverse();
  };
  const ringFaces = new Set(steps.map((s) => s.face));
  const out: number[][] = [];
  m.f.forEach((f, fi) => {
    if (ringFaces.has(fi)) {
      // Quad [A, B, C, D] with ring edges A–B and C–D: strips from A–B to D–C.
      const i = f.findIndex((x, k) => along.has(edgeKey(x, f[(k + 1) % 4])) && along.has(edgeKey(f[(k + 2) % 4], f[(k + 3) % 4])));
      const [A, B, C, D] = [f[i], f[(i + 1) % 4], f[(i + 2) % 4], f[(i + 3) % 4]];
      const L = [A, ...between(A, B), B];
      const R = [D, ...between(D, C), C];
      for (let k = 0; k + 1 < L.length; k++) out.push([L[k], L[k + 1], R[k + 1], R[k]]);
      return;
    }
    // Other faces only get the new points on their ring edges.
    const g: number[] = [];
    f.forEach((x, k) => {
      g.push(x);
      g.push(...between(x, f[(k + 1) % f.length]));
    });
    out.push(g);
  });
  m.f = out;
  const newEdges: Edge[] = [];
  for (const s of steps) {
    const L = between(s.a[0], s.a[1]), R = between(s.b[0], s.b[1]);
    L.forEach((x, k) => newEdges.push([x, R[k]]));
  }
  return { mesh: m, sel: selFromEdges(m, newEdges) };
}

// ---------- subdivide ----------

/** Subdivide: each picked face is split into quads around its centre (edges halved). */
export function subdivide(src: EditMesh, faces: number[], smooth = 0): OpResult {
  const m = clone(src);
  const pick = new Set(faces);
  const mid = new Map<string, number>();
  const pa = new Vector3(), pb = new Vector3(), c = new Vector3(), n = new Vector3();
  for (const fi of faces) {
    const f = m.f[fi];
    f.forEach((a, i) => {
      const b = f[(i + 1) % f.length];
      const k = edgeKey(a, b);
      if (!mid.has(k)) mid.set(k, push(m, vget(m, a, pa).add(vget(m, b, pb)).multiplyScalar(0.5)));
    });
  }
  const created: number[] = [];
  const out: number[][] = [];
  src.f.forEach((f, fi) => {
    if (!pick.has(fi)) {
      const g: number[] = [];
      f.forEach((a, i) => {
        g.push(a);
        const k = mid.get(edgeKey(a, f[(i + 1) % f.length]));
        if (k !== undefined) g.push(k);
      });
      out.push(g);
      return;
    }
    faceCenter(m, f, c);
    // "Smoothness": push the centre out along the normal a bit, rounding the surface.
    if (smooth) {
      faceNormal(m, f, n);
      let r = 0;
      for (const a of f) r += vget(m, a, pa).distanceTo(c);
      c.addScaledVector(n, (smooth * r) / f.length / 4);
    }
    const ci = push(m, c);
    f.forEach((a, i) => {
      const prev = mid.get(edgeKey(f[(i + f.length - 1) % f.length], a))!;
      const next = mid.get(edgeKey(a, f[(i + 1) % f.length]))!;
      created.push(out.length);
      out.push([a, next, ci, prev]);
    });
  });
  m.f = out;
  return { mesh: m, sel: selFromFaces(m, created) };
}

// ---------- X: delete ----------

export type DeleteKind = "verts" | "edges" | "faces";

/** Delete (X): vertices take their faces along; edges the faces on them; faces only themselves. */
export function deleteElements(src: EditMesh, sel: MeshSelection, kind: DeleteKind): OpResult {
  let drop: Set<number>;
  if (kind === "faces") drop = new Set(sel.faces);
  else if (kind === "edges") {
    const keys = new Set(sel.edges.map((e) => edgeKey(...e)));
    drop = new Set(src.f.map((f, i) => (faceEdgeKeys(f).some((k) => keys.has(k)) ? i : -1)).filter((i) => i >= 0));
  } else {
    const vs = new Set(sel.verts);
    drop = new Set(src.f.map((f, i) => (f.some((x) => vs.has(x)) ? i : -1)).filter((i) => i >= 0));
  }
  const { mesh } = compact({ ...src, f: src.f.filter((_, i) => !drop.has(i)) });
  return { mesh, sel: { verts: [], edges: [], faces: [] } };
}

// ---------- M: merge ----------

function weld(src: EditMesh, target: Map<number, number>): EditMesh {
  const f = src.f.map((face) => face.map((x) => target.get(x) ?? x));
  return compact({ ...src, f }).mesh;
}

/** Merge at centre (M): the selected vertices become one point in their middle. */
export function mergeAtCenter(src: EditMesh, verts: number[]): OpResult {
  if (verts.length < 2) return { mesh: src, sel: selFromVerts(src, verts) };
  const m = clone(src);
  const c = new Vector3(), t = new Vector3();
  for (const i of verts) c.add(vget(m, i, t));
  c.divideScalar(verts.length);
  const keep = verts[0];
  setV(m, keep, c);
  const target = new Map(verts.map((i) => [i, keep] as const));
  const before = vcount(m);
  const merged = weld(m, target);
  // Where did the kept vertex end up? Count the unused ones before it.
  const used = new Uint8Array(before);
  for (const f of m.f) for (const i of f) used[target.get(i) ?? i] = 1;
  let idx = 0;
  for (let i = 0; i < keep; i++) idx += used[i];
  return { mesh: merged, sel: selFromVerts(merged, idx < vcount(merged) ? [idx] : []) };
}

/** Merge by distance: selected vertices closer than `dist` are welded (Blender: Remove Doubles). */
export function mergeByDistance(src: EditMesh, verts: number[], dist: number): OpResult & { removed: number } {
  const list = verts.length ? verts : Array.from({ length: vcount(src) }, (_, i) => i);
  const target = new Map<number, number>();
  const a = new Vector3(), b = new Vector3();
  for (let i = 0; i < list.length; i++) {
    if (target.has(list[i])) continue;
    vget(src, list[i], a);
    for (let j = i + 1; j < list.length; j++)
      if (!target.has(list[j]) && vget(src, list[j], b).distanceTo(a) <= dist) target.set(list[j], list[i]);
  }
  const mesh = weld(src, target);
  return { mesh, sel: { verts: [], edges: [], faces: [] }, removed: vcount(src) - vcount(mesh) };
}

// ---------- F: fill ----------

/**
 * Fill (F): a new face through the selected vertices. A hole's border is
 * followed in order (and faced the right way); other picks are ordered around
 * their centre.
 */
export function fillFace(src: EditMesh, verts: number[]): OpResult {
  if (verts.length < 3) return { mesh: src, sel: selFromVerts(src, verts) };
  const m = clone(src);
  const vs = new Set(verts);
  // Border edges among the picks, in the direction their face uses them.
  const topo = topology(src);
  const next = new Map<number, number>();
  for (const f of src.f)
    f.forEach((a, i) => {
      const b = f[(i + 1) % f.length];
      if (vs.has(a) && vs.has(b) && (topo.edgeFaces.get(edgeKey(a, b)) ?? []).length === 1) next.set(b, a); // reversed: the new face runs the other way
    });
  let order: number[] | null = null;
  if (next.size === verts.length) {
    const loop = [verts[0]];
    for (let x = next.get(verts[0]); x !== undefined && x !== verts[0] && loop.length <= verts.length; x = next.get(x)) loop.push(x);
    if (loop.length === verts.length) order = loop;
  }
  if (!order) {
    const c = new Vector3(), t = new Vector3();
    for (const i of verts) c.add(vget(m, i, t));
    c.divideScalar(verts.length);
    // Plane of the picks: normal from the two most spread directions.
    const p0 = vget(m, verts[0], new Vector3()).sub(c);
    let best = new Vector3();
    for (const i of verts) {
      const q = vget(m, i, new Vector3()).sub(c).cross(p0);
      if (q.lengthSq() > best.lengthSq()) best = q;
    }
    const n = best.normalize();
    // Face away from the mesh's middle.
    const mid = new Vector3();
    for (let i = 0; i < vcount(m); i++) mid.add(vget(m, i, t));
    mid.divideScalar(Math.max(1, vcount(m)));
    if (n.dot(c.clone().sub(mid)) < 0) n.negate();
    const u = p0.clone().normalize(), w = n.clone().cross(u);
    order = [...verts].sort((x, y) => {
      const a = vget(m, x, new Vector3()).sub(c), b = vget(m, y, new Vector3()).sub(c);
      return Math.atan2(a.dot(w), a.dot(u)) - Math.atan2(b.dot(w), b.dot(u));
    });
  }
  m.f.push(order);
  return { mesh: m, sel: selFromFaces(m, [m.f.length - 1]) };
}

// ---------- others ----------

/** Shift+D: copy the selected faces (as a separate piece, selected for moving). */
export function duplicateFaces(src: EditMesh, faces: number[]): OpResult {
  const m = clone(src);
  const copy = new Map<number, number>();
  const p = new Vector3();
  const created: number[] = [];
  for (const fi of faces) {
    const f = src.f[fi].map((a) => {
      if (!copy.has(a)) copy.set(a, push(m, vget(src, a, p)));
      return copy.get(a)!;
    });
    created.push(m.f.length);
    m.f.push(f);
  }
  return { mesh: m, sel: selFromFaces(m, created) };
}

/** Smooth vertices: each moves towards the middle of its neighbours. */
export function smoothVerts(src: EditMesh, verts: number[], factor = 0.5, repeat = 1): OpResult {
  let m = clone(src);
  const topo = topology(src);
  const t = new Vector3(), avg = new Vector3(), p = new Vector3();
  for (let r = 0; r < repeat; r++) {
    const next = clone(m);
    for (const i of verts) {
      const ks = topo.vertEdges[i] ?? [];
      if (!ks.length) continue;
      avg.set(0, 0, 0);
      for (const k of ks) {
        const [a, b] = keyEdge(k);
        avg.add(vget(m, a === i ? b : a, t));
      }
      avg.divideScalar(ks.length);
      setV(next, i, vget(m, i, p).lerp(avg, factor));
    }
    m = next;
  }
  return { mesh: m, sel: selFromVerts(m, verts) };
}

/** Flip the selected faces (Alt+N → Flip). */
export function flipFaces(src: EditMesh, faces: number[]): OpResult {
  const m = clone(src);
  for (const fi of faces) m.f[fi] = [...m.f[fi]].reverse();
  return { mesh: m, sel: selFromFaces(m, faces) };
}

/** Mirror the selection across the shape's own axis (through its centre). */
export function mirrorVerts(src: EditMesh, verts: number[], axis: 0 | 1 | 2, faces: number[]): OpResult {
  const m = clone(src);
  for (const i of verts) m.v[i * 3 + axis] = -m.v[i * 3 + axis];
  // Mirrored faces would point inwards: turn them back.
  for (const fi of faces) m.f[fi] = [...m.f[fi]].reverse();
  return { mesh: m, sel: selFromVerts(m, verts) };
}
