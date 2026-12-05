import { BufferAttribute, BufferGeometry, ShapeUtils, Vector2, Vector3 } from "three";
import { mergeVertices, toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { createRampGeometry } from "./ramp";
import type { EditMesh, PrimitiveType } from "@/types/scene";

/**
 * ✏️ Edit Mode meshes (Blender's mesh data, simplified): vertices plus
 * polygon faces (quads where possible). The basic shapes are rebuilt here as
 * clean quad meshes with the same sizes as the viewport's shapes, so
 * extrude / inset / loop cut behave like in Blender.
 */

export type SelectMode = "vert" | "edge" | "face";

/** Shapes that can be edited vertex by vertex (environment assets keep their own build). */
export const EDITABLE_TYPES: PrimitiveType[] = ["box", "sphere", "cylinder", "cone", "torus", "plane", "ramp"];
export const isEditable = (t: PrimitiveType) => EDITABLE_TYPES.includes(t);

// ---------- vectors on the flat array ----------

export const vget = (m: EditMesh, i: number, out = new Vector3()) => out.set(m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]);
export const vcount = (m: EditMesh) => m.v.length / 3;

/** Face normal (Newell's method: works for any polygon, also non-flat ones). */
export function faceNormal(m: EditMesh, f: number[], out = new Vector3()): Vector3 {
  out.set(0, 0, 0);
  for (let i = 0; i < f.length; i++) {
    const a = f[i] * 3, b = f[(i + 1) % f.length] * 3;
    const [ax, ay, az, bx, by, bz] = [m.v[a], m.v[a + 1], m.v[a + 2], m.v[b], m.v[b + 1], m.v[b + 2]];
    out.x += (ay - by) * (az + bz);
    out.y += (az - bz) * (ax + bx);
    out.z += (ax - bx) * (ay + by);
  }
  return out.lengthSq() > 1e-20 ? out.normalize() : out.set(0, 1, 0);
}

export function faceCenter(m: EditMesh, f: number[], out = new Vector3()): Vector3 {
  out.set(0, 0, 0);
  const t = new Vector3();
  for (const i of f) out.add(vget(m, i, t));
  return out.divideScalar(Math.max(1, f.length));
}

// ---------- the basic shapes as quad meshes ----------

class Builder {
  v: number[] = [];
  f: number[][] = [];
  add(x: number, y: number, z: number) {
    this.v.push(x, y, z);
    return this.v.length / 3 - 1;
  }
  done(): EditMesh {
    return orientOutward({ v: this.v.map((n) => Math.round(n * 1e6) / 1e6), f: this.f });
  }
}

/** Ring of `n` points at height y, radius r (θ = 0 faces +Z, like three's shapes). */
function ring(b: Builder, n: number, r: number, y: number) {
  const ids: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    ids.push(b.add(r * Math.sin(t), y, r * Math.cos(t)));
  }
  return ids;
}

function box(): EditMesh {
  const b = new Builder();
  const h = 0.5;
  for (const [x, y, z] of [[-h, -h, -h], [h, -h, -h], [h, h, -h], [-h, h, -h], [-h, -h, h], [h, -h, h], [h, h, h], [-h, h, h]])
    b.add(x, y, z);
  b.f = [[4, 5, 6, 7], [1, 0, 3, 2], [5, 1, 2, 6], [0, 4, 7, 3], [7, 6, 2, 3], [0, 1, 5, 4]];
  return b.done();
}

function plane(): EditMesh {
  const b = new Builder();
  const h = 0.5;
  b.add(-h, -h, 0);
  b.add(h, -h, 0);
  b.add(h, h, 0);
  b.add(-h, h, 0);
  b.f = [[0, 1, 2, 3]];
  return { v: b.v, f: b.f };
}

function cylinder(n = 32): EditMesh {
  const b = new Builder();
  const bot = ring(b, n, 0.5, -0.5), top = ring(b, n, 0.5, 0.5);
  for (let i = 0; i < n; i++) b.f.push([bot[i], bot[(i + 1) % n], top[(i + 1) % n], top[i]]);
  b.f.push([...top], [...bot].reverse());
  return b.done();
}

function cone(n = 32): EditMesh {
  const b = new Builder();
  const bot = ring(b, n, 0.5, -0.5);
  const apex = b.add(0, 0.5, 0);
  for (let i = 0; i < n; i++) b.f.push([bot[i], bot[(i + 1) % n], apex]);
  b.f.push([...bot].reverse());
  return b.done();
}

function sphere(seg = 32, rings = 16): EditMesh {
  const b = new Builder();
  const top = b.add(0, 0.5, 0);
  const rs: number[][] = [];
  for (let j = 1; j < rings; j++) {
    const a = (j / rings) * Math.PI;
    rs.push(ring(b, seg, 0.5 * Math.sin(a), 0.5 * Math.cos(a)));
  }
  const bottom = b.add(0, -0.5, 0);
  for (let i = 0; i < seg; i++) b.f.push([rs[0][i], rs[0][(i + 1) % seg], top]);
  for (let j = 0; j < rs.length - 1; j++) {
    const up = rs[j], lo = rs[j + 1];
    for (let i = 0; i < seg; i++) b.f.push([lo[i], lo[(i + 1) % seg], up[(i + 1) % seg], up[i]]);
  }
  const last = rs[rs.length - 1];
  for (let i = 0; i < seg; i++) b.f.push([bottom, last[(i + 1) % seg], last[i]]);
  return b.done();
}

function torus(radial = 12, tubular = 48, R = 0.4, r = 0.15): EditMesh {
  const b = new Builder();
  const id = (i: number, j: number) => (i % tubular) * radial + (j % radial);
  for (let i = 0; i < tubular; i++) {
    const u = (i / tubular) * Math.PI * 2;
    for (let j = 0; j < radial; j++) {
      const w = (j / radial) * Math.PI * 2;
      b.add((R + r * Math.cos(w)) * Math.cos(u), (R + r * Math.cos(w)) * Math.sin(u), r * Math.sin(w));
    }
  }
  for (let i = 0; i < tubular; i++)
    for (let j = 0; j < radial; j++) b.f.push([id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)]);
  return b.done();
}

/** Any triangle mesh → polygon mesh: welded vertices, flat triangle pairs joined into quads. */
export function fromGeometry(src: BufferGeometry): EditMesh {
  const g = src.clone();
  for (const name of Object.keys(g.attributes)) if (name !== "position") g.deleteAttribute(name);
  const w = mergeVertices(g, 1e-4);
  g.dispose();
  const pos = w.attributes.position;
  const v: number[] = [];
  for (let i = 0; i < pos.count; i++) v.push(pos.getX(i), pos.getY(i), pos.getZ(i));
  const idx = w.index ? Array.from(w.index.array) : Array.from({ length: pos.count }, (_, i) => i);
  w.dispose();
  const tris: number[][] = [];
  for (let i = 0; i < idx.length; i += 3) if (new Set(idx.slice(i, i + 3)).size === 3) tris.push(idx.slice(i, i + 3));
  const mesh: EditMesh = { v, f: [] };
  const normals = tris.map((t) => faceNormal(mesh, t));
  const used = new Array(tris.length).fill(false);
  const byEdge = new Map<string, number>();
  tris.forEach((t, ti) => t.forEach((a, k) => byEdge.set(`${a}>${t[(k + 1) % 3]}`, ti)));
  tris.forEach((t, ti) => {
    if (used[ti]) return;
    for (let k = 0; k < 3; k++) {
      const q = t[(k + 1) % 3], r = t[(k + 2) % 3], p = t[k];
      const other = byEdge.get(`${r}>${q}`);
      if (other === undefined || other === ti || used[other] || normals[ti].dot(normals[other]) < 0.9999) continue;
      const s = tris[other].find((x) => x !== q && x !== r)!;
      mesh.f.push([p, q, s, r]);
      used[ti] = used[other] = true;
      return;
    }
    used[ti] = true;
    mesh.f.push([...t]);
  });
  return mesh;
}

/** A fresh Edit Mode mesh for a basic shape (same size as the plain shape). */
export function primitiveEditMesh(type: PrimitiveType): EditMesh | null {
  switch (type) {
    case "box":
      return box();
    case "plane":
      return plane();
    case "cylinder":
      return cylinder();
    case "cone":
      return cone();
    case "sphere":
      return sphere();
    case "torus":
      return torus();
    case "ramp": {
      const g = createRampGeometry();
      const m = orientOutward(fromGeometry(g));
      g.dispose();
      return m;
    }
    default:
      return null;
  }
}

/** Signed volume: negative = the faces point inwards. */
function volume(m: EditMesh) {
  let vol = 0;
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (const f of m.f)
    for (let i = 1; i + 1 < f.length; i++) vol += vget(m, f[0], a).dot(vget(m, f[i], b).cross(vget(m, f[i + 1], c)));
  return vol / 6;
}

/** Make the faces of a closed mesh point outwards (they all flip together). */
export function orientOutward(m: EditMesh): EditMesh {
  return volume(m) < -1e-9 ? { ...m, f: m.f.map((f) => [...f].reverse()) } : m;
}

// ---------- triangles for the viewport ----------

/** Split a face into triangles (fan for convex quads, ear clipping for the rest). */
export function triangulateFace(m: EditMesh, f: number[]): number[][] {
  if (f.length === 3) return [f];
  const n = faceNormal(m, f);
  // Drop the face's main axis and work in 2D.
  const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
  const [u, w] = ax >= ay && ax >= az ? [1, 2] : ay >= az ? [2, 0] : [0, 1];
  const pts = f.map((i) => new Vector2(m.v[i * 3 + u], m.v[i * 3 + w]));
  let tris: number[][];
  try {
    tris = ShapeUtils.triangulateShape(pts, []).map((t) => t.map((k) => f[k]));
  } catch {
    tris = [];
  }
  if (tris.length !== f.length - 2) tris = f.slice(1, -1).map((_, k) => [f[0], f[k + 1], f[k + 2]]);
  const t = new Vector3();
  // Keep each triangle facing the same way as its face.
  return tris.map((tri) => (faceNormal(m, tri, t).dot(n) < 0 ? [tri[0], tri[2], tri[1]] : tri));
}

const CREASE: Record<NonNullable<EditMesh["shade"]>, number> = { auto: (30 * Math.PI) / 180, flat: 0, smooth: Math.PI };

/**
 * The mesh as a viewport geometry: triangles, box-projected UVs (so textures
 * work) and normals smoothed below the crease angle. `userData.triFace` maps
 * each triangle back to its face (for picking faces).
 */
export function buildEditGeometry(m: EditMesh): BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const triFace: number[] = [];
  const n = new Vector3();
  m.f.forEach((f, fi) => {
    faceNormal(m, f, n);
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    const [u, w] = ax >= ay && ax >= az ? [2, 1] : ay >= az ? [0, 2] : [0, 1];
    for (const tri of triangulateFace(m, f)) {
      triFace.push(fi);
      for (const i of tri) {
        pos.push(m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]);
        uv.push(m.v[i * 3 + u] + 0.5, m.v[i * 3 + w] + 0.5);
      }
    }
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
  const out = toCreasedNormals(g, CREASE[m.shade ?? "auto"]);
  if (out !== g) g.dispose();
  out.userData.triFace = triFace;
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

// ---------- topology ----------

export type Edge = [number, number];
export const edgeKey = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);
export const keyEdge = (k: string): Edge => k.split("_").map(Number) as Edge;

export interface Topology {
  /** Unique edges (a < b). */
  edges: Edge[];
  /** Edge key → faces that use it. */
  edgeFaces: Map<string, number[]>;
  /** Vertex → edges keys at it. */
  vertEdges: string[][];
  /** Vertex → faces using it. */
  vertFaces: number[][];
}

const topoCache = new WeakMap<number[][], Topology>();

export function topology(m: EditMesh): Topology {
  const hit = topoCache.get(m.f);
  if (hit && hit.vertEdges.length === vcount(m)) return hit;
  const edgeFaces = new Map<string, number[]>();
  const n = vcount(m);
  const vertEdges: string[][] = Array.from({ length: n }, () => []);
  const vertFaces: number[][] = Array.from({ length: n }, () => []);
  const edges: Edge[] = [];
  m.f.forEach((f, fi) => {
    f.forEach((a, i) => {
      vertFaces[a]?.push(fi);
      const b = f[(i + 1) % f.length];
      const k = edgeKey(a, b);
      let list = edgeFaces.get(k);
      if (!list) {
        edgeFaces.set(k, (list = []));
        edges.push(a < b ? [a, b] : [b, a]);
        vertEdges[a]?.push(k);
        vertEdges[b]?.push(k);
      }
      list.push(fi);
    });
  });
  const t = { edges, edgeFaces, vertEdges, vertFaces };
  topoCache.set(m.f, t);
  return t;
}

/** Edges of a face, as keys. */
export const faceEdgeKeys = (f: number[]) => f.map((a, i) => edgeKey(a, f[(i + 1) % f.length]));

/**
 * Edge ring (Blender: what Ctrl+R cuts across): from an edge, step through
 * quads to their opposite edge, both ways, until a non-quad, the border or the
 * start again. Each ring edge is given a direction so cuts line up: `from`
 * is the side the cut factor is measured from.
 */
export interface RingStep {
  face: number;
  /** The quad's two ring edges, as [from, to] vertex pairs pointing the same way. */
  a: Edge;
  b: Edge;
}
export function edgeRing(m: EditMesh, start: Edge): { steps: RingStep[]; edges: Map<string, Edge> } {
  const topo = topology(m);
  const steps: RingStep[] = [];
  const edges = new Map<string, Edge>([[edgeKey(...start), start]]);
  const seen = new Set<number>();
  const walk = (edge: Edge) => {
    let cur = edge;
    for (;;) {
      const faces = (topo.edgeFaces.get(edgeKey(...cur)) ?? []).filter((fi) => !seen.has(fi) && m.f[fi].length === 4);
      const fi = faces[0];
      if (fi === undefined) return;
      seen.add(fi);
      const f = m.f[fi];
      const i = f.findIndex((x, k) => edgeKey(x, f[(k + 1) % 4]) === edgeKey(...cur));
      // Opposite edge, running the same way as `cur`.
      const p = f[i], q = f[(i + 1) % 4], r = f[(i + 2) % 4], s = f[(i + 3) % 4];
      const opp: Edge = cur[0] === p ? [s, r] : [r, s];
      void q;
      steps.push({ face: fi, a: cur, b: opp });
      const k = edgeKey(...opp);
      if (edges.has(k)) return; // closed ring
      edges.set(k, opp);
      cur = opp;
    }
  };
  walk(start);
  walk(start);
  return { steps, edges };
}

/**
 * Edge loop (Blender: Alt+click): from an edge, at each end with four edges
 * go on to the edge that shares no face with the current one.
 */
export function edgeLoop(m: EditMesh, start: Edge): Edge[] {
  const topo = topology(m);
  const out = new Map<string, Edge>([[edgeKey(...start), start]]);
  const step = (from: number, at: number) => {
    let a = from, b = at;
    for (let guard = 0; guard < 10000; guard++) {
      const here = topo.vertEdges[b];
      if (!here || here.length !== 4) return;
      const curFaces = new Set(topo.edgeFaces.get(edgeKey(a, b)) ?? []);
      const next = here.find((k) => k !== edgeKey(a, b) && !(topo.edgeFaces.get(k) ?? []).some((fi) => curFaces.has(fi)));
      if (!next || out.has(next)) return;
      const e = keyEdge(next);
      out.set(next, e);
      const c = e[0] === b ? e[1] : e[0];
      a = b;
      b = c;
    }
  };
  step(start[0], start[1]);
  step(start[1], start[0]);
  return [...out.values()];
}

// ---------- selection helpers ----------

export interface MeshSelection {
  verts: number[];
  edges: Edge[];
  faces: number[];
}
export const EMPTY_SELECTION: MeshSelection = { verts: [], edges: [], faces: [] };

/** Select vertices; the edges and faces whose corners are all selected come along. */
export function selFromVerts(m: EditMesh, verts: Iterable<number>): MeshSelection {
  const set = new Set([...verts].filter((i) => i >= 0 && i < vcount(m)));
  const topo = topology(m);
  return {
    verts: [...set],
    edges: topo.edges.filter(([a, b]) => set.has(a) && set.has(b)),
    faces: m.f.map((_, i) => i).filter((i) => m.f[i].every((x) => set.has(x))),
  };
}

export function selFromEdges(m: EditMesh, edges: Edge[]): MeshSelection {
  const keys = new Set(edges.map((e) => edgeKey(...e)));
  const verts = new Set(edges.flat());
  return {
    verts: [...verts],
    edges: [...keys].map(keyEdge),
    faces: m.f.map((_, i) => i).filter((i) => faceEdgeKeys(m.f[i]).every((k) => keys.has(k))),
  };
}

export function selFromFaces(m: EditMesh, faces: Iterable<number>): MeshSelection {
  const list = [...new Set(faces)].filter((i) => i >= 0 && i < m.f.length);
  const keys = new Set(list.flatMap((i) => faceEdgeKeys(m.f[i])));
  return { verts: [...new Set(list.flatMap((i) => m.f[i]))], edges: [...keys].map(keyEdge), faces: list };
}

/** The selection made consistent for the select mode (after a mesh change). */
export function normalizeSelection(m: EditMesh, mode: SelectMode, s: MeshSelection): MeshSelection {
  const nv = vcount(m);
  if (mode === "face") return selFromFaces(m, s.faces.filter((i) => i < m.f.length));
  if (mode === "edge") {
    const topo = topology(m);
    return selFromEdges(m, s.edges.filter(([a, b]) => a < nv && b < nv && topo.edgeFaces.has(edgeKey(a, b))));
  }
  return selFromVerts(m, s.verts);
}

/** Every vertex linked to the selection by edges (Blender: Ctrl+L). */
export function linkedVerts(m: EditMesh, seeds: number[]): number[] {
  const topo = topology(m);
  const seen = new Set(seeds);
  const stack = [...seeds];
  while (stack.length) {
    const a = stack.pop()!;
    for (const k of topo.vertEdges[a] ?? []) {
      const [x, y] = keyEdge(k);
      const b = x === a ? y : x;
      if (!seen.has(b)) {
        seen.add(b);
        stack.push(b);
      }
    }
  }
  return [...seen];
}

/** Median point of some vertices. */
export function median(m: EditMesh, verts: number[], out = new Vector3()): Vector3 {
  out.set(0, 0, 0);
  const t = new Vector3();
  for (const i of verts) out.add(vget(m, i, t));
  return verts.length ? out.divideScalar(verts.length) : out;
}
