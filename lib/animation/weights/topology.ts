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

function csr(count: number, pairs: number[]): { start: Int32Array; list: Int32Array } {
  const deg = new Int32Array(count + 1);
  for (let i = 0; i < pairs.length; i += 2) deg[pairs[i] + 1]++;
  for (let v = 0; v < count; v++) deg[v + 1] += deg[v];
  const list = new Int32Array(deg[count]);
  const fill = deg.slice(0, count);
  for (let i = 0; i < pairs.length; i += 2) list[fill[pairs[i]]++] = pairs[i + 1];
  // Sort and de-duplicate each row (deterministic order).
  const start = new Int32Array(count + 1);
  let w = 0;
  for (let v = 0; v < count; v++) {
    const row = Array.from(list.subarray(deg[v], deg[v + 1])).sort((a, b) => a - b);
    start[v] = w;
    for (let k = 0; k < row.length; k++) if (k === 0 || row[k] !== row[k - 1]) list[w++] = row[k];
  }
  start[count] = w;
  return { start, list: list.slice(0, w) };
}

/**
 * Build the neighbours of `geo`. `weldEps` (absolute, model units) decides
 * which vertices are twins; default: 1e-6 of the bounding box diagonal.
 */
export function buildTopology(geo: BufferGeometry, weldEps?: number): Topology {
  const pos = geo.getAttribute("position") as PosLike | undefined;
  if (!pos) throw new Error("buildTopology: no position attribute");
  const n = pos.count;

  // Edges from triangles (indexed, or every 3 vertices).
  const pairs: number[] = [];
  const idx = geo.getIndex();
  const tri = (a: number, b: number, c: number) => {
    if (a >= n || b >= n || c >= n || a < 0 || b < 0 || c < 0) return;
    if (a !== b) pairs.push(a, b, b, a);
    if (b !== c) pairs.push(b, c, c, b);
    if (c !== a) pairs.push(c, a, a, c);
  };
  if (idx) for (let i = 0; i + 2 < idx.count; i += 3) tri(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2));
  else for (let i = 0; i + 2 < n; i += 3) tri(i, i + 1, i + 2);
  const e = csr(n, pairs);

  // Twins: hash positions into cells of size eps, compare within the cell and its neighbours.
  let eps = weldEps;
  if (eps === undefined) {
    let lo = [Infinity, Infinity, Infinity];
    let hi = [-Infinity, -Infinity, -Infinity];
    for (let v = 0; v < n; v++) {
      const p = [pos.getX(v), pos.getY(v), pos.getZ(v)];
      lo = lo.map((x, k) => Math.min(x, p[k]));
      hi = hi.map((x, k) => Math.max(x, p[k]));
    }
    const diag = n ? Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) : 0;
    eps = Math.max(diag * 1e-6, 1e-12);
  }
  const cells = new Map<string, number[]>();
  const cellOf = (v: number) => [Math.floor(pos.getX(v) / eps!), Math.floor(pos.getY(v) / eps!), Math.floor(pos.getZ(v) / eps!)];
  for (let v = 0; v < n; v++) {
    if (!Number.isFinite(pos.getX(v) + pos.getY(v) + pos.getZ(v))) continue;
    const k = cellOf(v).join(",");
    const list = cells.get(k);
    if (list) list.push(v);
    else cells.set(k, [v]);
  }
  const tw: number[] = [];
  const eps2 = eps * eps;
  for (let v = 0; v < n; v++) {
    if (!Number.isFinite(pos.getX(v) + pos.getY(v) + pos.getZ(v))) continue;
    const [cx, cy, cz] = cellOf(v);
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++) {
          const list = cells.get(`${cx + dx},${cy + dy},${cz + dz}`);
          if (!list) continue;
          for (const u of list) {
            if (u === v) continue;
            const ddx = pos.getX(u) - pos.getX(v), ddy = pos.getY(u) - pos.getY(v), ddz = pos.getZ(u) - pos.getZ(v);
            if (ddx * ddx + ddy * ddy + ddz * ddz <= eps2) tw.push(v, u);
          }
        }
  }
  const t = csr(n, tw);

  // Seam twins: v and its twin u share an edge.
  const sm: number[] = [];
  const near = new Set<number>();
  for (let v = 0; v < n; v++)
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
  const sq = csr(n, sm);
  return { count: n, adjStart: e.start, adj: e.list, twinStart: t.start, twin: t.list, seamStart: sq.start, seam: sq.list };
}
