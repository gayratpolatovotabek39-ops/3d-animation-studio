/**
 * Vertex neighbours of a mesh, for repairs that borrow weights from nearby
 * vertices (zero-weight repair, smoothing).
 *
 * Two kinds of neighbour:
 * - edge neighbours: vertices that share a triangle edge;
 * - twins: vertices at the same position (UV / normal seams split one point
 *   of the surface into several vertices). A twin is the same point.
 * - seam twins: twins that also share an edge (a neighbour of one is, or is
 *   at the same place as, a neighbour of the other). A UV seam gives these;
 *   two separate parts that only touch at a point do not. Smoothing crosses
 *   seam twins only, so it never spreads across disconnected geometry.
 *
 * Read-only: it reads the position and index attributes.
 */
import type { BufferGeometry } from "three";
import { CHUNK, type Steps, drain, tick } from "./progress";

export interface Topology {
  count: number;
  /** Edge neighbours, CSR: neighbours of v are adj[adjStart[v] .. adjStart[v+1]), sorted. */
  adjStart: Int32Array;
  adj: Int32Array;
  /** Twins, CSR in the same form (sorted, v itself excluded). */
  twinStart: Int32Array;
  twin: Int32Array;
  /** Seam twins, CSR in the same form. */
  seamStart: Int32Array;
  seam: Int32Array;
}

interface PosLike {
  count: number;
  getX(i: number): number;
  getY(i: number): number;
  getZ(i: number): number;
}

/** Pairs (a, b) — the first `P` entries of `pairs` — → sorted, de-duplicated rows (CSR), in steps. */
function* csr(count: number, pairs: ArrayLike<number>, phase: string, index: number, of: number, P = pairs.length): Steps<{ start: Int32Array; list: Int32Array }> {
  const deg = new Int32Array(count + 1);
  for (let i = 0; i < P; i += 2) {
    if (i % (CHUNK * 8) === 0) yield tick(phase, index, of, i / 2, P);
    deg[pairs[i] + 1]++;
  }
  for (let v = 0; v < count; v++) deg[v + 1] += deg[v];
  const list = new Int32Array(deg[count]);
  const fill = deg.slice(0, count);
  for (let i = 0; i < P; i += 2) {
    if (i % (CHUNK * 8) === 0) yield tick(phase, index, of, P / 2 + i / 2, P);
    list[fill[pairs[i]]++] = pairs[i + 1];
  }
  // Sort (insertion: rows are short) and de-duplicate each row, in place: deterministic order.
  const start = new Int32Array(count + 1);
  let w = 0;
  for (let v = 0; v < count; v++) {
    if (v % CHUNK === 0) yield tick(phase, index, of, P, P);
    const a = deg[v], b = deg[v + 1];
    for (let i = a + 1; i < b; i++) {
      const x = list[i];
      let j = i - 1;
      while (j >= a && list[j] > x) {
        list[j + 1] = list[j];
        j--;
      }
      list[j + 1] = x;
    }
    start[v] = w;
    for (let k = a; k < b; k++) if (k === a || list[k] !== list[k - 1]) list[w++] = list[k];
  }
  start[count] = w;
  return { start, list: list.slice(0, w) };
}

/** Positions (n × 3, Float64) and triangle indices (or null) of a geometry, copied. */
export function geometryArrays(geo: BufferGeometry): { positions: Float64Array; index: Uint32Array | null } {
  const pos = geo.getAttribute("position") as (PosLike & { array?: ArrayLike<number>; itemSize?: number; normalized?: boolean; isInterleavedBufferAttribute?: boolean }) | undefined;
  if (!pos) throw new Error("buildTopology: no position attribute");
  let positions: Float64Array;
  if (!pos.isInterleavedBufferAttribute && !pos.normalized && pos.itemSize === 3 && pos.array && pos.array.length === pos.count * 3) positions = new Float64Array(pos.array as ArrayLike<number>); // native conversion (from() iterates: slow on large meshes)
  else {
    positions = new Float64Array(pos.count * 3);
    for (let v = 0; v < pos.count; v++) {
      positions[v * 3] = pos.getX(v);
      positions[v * 3 + 1] = pos.getY(v);
      positions[v * 3 + 2] = pos.getZ(v);
    }
  }
  const idx = geo.getIndex();
  return { positions, index: idx ? new Uint32Array(idx.array as ArrayLike<number>) : null };
}

/**
 * Build the neighbours of `geo`. `weldEps` (absolute, model units) decides
 * which vertices are twins; default: 1e-6 of the bounding box diagonal.
 */
export function buildTopology(geo: BufferGeometry, weldEps?: number): Topology {
  const { positions, index } = geometryArrays(geo);
  return drain(topologySteps(positions, index, weldEps));
}

/** {@link buildTopology} from plain arrays, as steps (for the worker). */
export function* topologySteps(P: ArrayLike<number>, index: ArrayLike<number> | null, weldEps?: number): Steps<Topology> {
  const n = P.length / 3;
  const X = (v: number) => P[v * 3];
  const Y = (v: number) => P[v * 3 + 1];
  const Z = (v: number) => P[v * 3 + 2];

  // Edges from triangles (indexed, or every 3 vertices), into a preallocated array (12 entries per triangle at most).
  const triCount = Math.floor((index ? index.length : n) / 3);
  const pairs = new Int32Array(triCount * 12);
  let pc = 0;
  const edge = (a: number, b: number) => {
    pairs[pc++] = a;
    pairs[pc++] = b;
    pairs[pc++] = b;
    pairs[pc++] = a;
  };
  const tri = (a: number, b: number, c: number) => {
    if (a >= n || b >= n || c >= n || a < 0 || b < 0 || c < 0) return;
    if (a !== b) edge(a, b);
    if (b !== c) edge(b, c);
    if (c !== a) edge(c, a);
  };
  for (let t = 0; t < triCount; t++) {
    if (t % CHUNK === 0) yield tick("topology: triangles", 0, 7, t, triCount);
    if (index) tri(index[t * 3], index[t * 3 + 1], index[t * 3 + 2]);
    else tri(t * 3, t * 3 + 1, t * 3 + 2);
  }
  const e = yield* csr(n, pairs, "topology: edges", 1, 7, pc);

  // Twins: hash positions into cells of size eps, compare within the cell and its neighbours.
  let eps = weldEps;
  if (eps === undefined) {
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (let v = 0; v < n; v++) {
      const p = [X(v), Y(v), Z(v)];
      for (let k = 0; k < 3; k++) {
        if (p[k] < lo[k]) lo[k] = p[k];
        if (p[k] > hi[k]) hi[k] = p[k];
      }
    }
    const diag = n ? Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) : 0;
    eps = Math.max(Number.isFinite(diag) ? diag * 1e-6 : 0, 1e-12);
  }
  // Cells of size 4·eps keyed by a numeric hash (a collision only adds distance checks). A point
  // within eps of v is in v's cell or in the neighbour cell on a side v is within eps of — so only
  // those cells are searched (about 3.4 on average instead of 27).
  const size = 4 * eps;
  // Cells live in an open hash of typed arrays (bucket heads + a next-vertex chain): no per-vertex
  // allocation. A bucket may hold other cells' vertices too (a collision only adds distance checks).
  const cellKey = (cx: number, cy: number, cz: number) => Math.imul(cx | 0, 73856093) ^ Math.imul(cy | 0, 19349663) ^ Math.imul(cz | 0, 83492791);
  let buckets = 16;
  while (buckets < n * 2) buckets *= 2;
  const mask = buckets - 1;
  const head = new Int32Array(buckets).fill(-1);
  const next = new Int32Array(Math.max(n, 1)).fill(-1);
  const FINE = CHUNK / 4;
  for (let v = n - 1; v >= 0; v--) {
    if (v % FINE === 0) yield tick("topology: grid", 2, 7, n - v, n);
    if (!Number.isFinite(X(v) + Y(v) + Z(v))) continue;
    const b = cellKey(Math.floor(X(v) / size), Math.floor(Y(v) / size), Math.floor(Z(v) / size)) & mask;
    next[v] = head[b];
    head[b] = v;
  }
  const tw: number[] = [];
  const eps2 = eps * eps;
  const seen = new Int32Array(8);
  const nearSide = (p: number) => {
    const c = Math.floor(p / size);
    const f = p - c * size;
    return f < eps ? -1 : f > size - eps ? 1 : 0;
  };
  for (let v = 0; v < n; v++) {
    if (v % FINE === 0) yield tick("topology: twins", 3, 7, v, n);
    const x = X(v), y = Y(v), z = Z(v);
    if (!Number.isFinite(x + y + z)) continue;
    const cx = Math.floor(x / size), cy = Math.floor(y / size), cz = Math.floor(z / size);
    const nx = nearSide(x), ny = nearSide(y), nz = nearSide(z);
    let ns = 0;
    for (let ix = 0; ix < (nx ? 2 : 1); ix++)
      for (let iy = 0; iy < (ny ? 2 : 1); iy++)
        for (let iz = 0; iz < (nz ? 2 : 1); iz++) {
          const b = cellKey(cx + ix * nx, cy + iy * ny, cz + iz * nz) & mask;
          let dup = false;
          for (let k = 0; k < ns; k++) if (seen[k] === b) dup = true;
          if (dup) continue; // two cells in one bucket: visit once
          seen[ns++] = b;
          for (let u = head[b]; u >= 0; u = next[u]) {
            if (u === v) continue;
            const ddx = X(u) - x, ddy = Y(u) - y, ddz = Z(u) - z;
            if (ddx * ddx + ddy * ddy + ddz * ddz <= eps2) tw.push(v, u);
          }
        }
  }
  const t = yield* csr(n, tw, "topology: twin lists", 4, 7);

  // Seam twins: v and its twin u share an edge.
  const sm: number[] = [];
  const near = new Set<number>();
  for (let v = 0; v < n; v++) {
    if (v % CHUNK === 0) yield tick("topology: seams", 5, 7, v, n);
    for (let i = t.start[v]; i < t.start[v + 1]; i++) {
      const u = t.list[i];
      near.clear();
      for (let j = e.start[u]; j < e.start[u + 1]; j++) {
        const b = e.list[j];
        near.add(b);
        for (let k = t.start[b]; k < t.start[b + 1]; k++) near.add(t.list[k]);
      }
      for (let j = e.start[v]; j < e.start[v + 1]; j++)
        if (near.has(e.list[j])) {
          sm.push(v, u);
          break;
        }
    }
  }
  const sq = yield* csr(n, sm, "topology: seam lists", 6, 7);
  return { count: n, adjStart: e.start, adj: e.list, twinStart: t.start, twin: t.list, seamStart: sq.start, seam: sq.list };
}
