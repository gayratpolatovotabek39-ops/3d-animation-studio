/**
 * Seam strength per vertex for the visualizer's "seams" mode. Pure (no three.js),
 * so it runs in the weight worker as well as on the main thread.
 */
import { INFLUENCES } from "./types";
import type { SkinData } from "./types";
import { unsignedMax } from "./numeric";
import type { Topology } from "./topology";
import { CHUNK, type Steps } from "./progress";

/**
 * Seam strength per vertex: the largest difference between its weight
 * distribution and a neighbour's (half the L1 distance of bone → weight maps,
 * 0 = same, 1 = no bone in common), over edge neighbours and seam twins —
 * not across disconnected parts. 0–255.
 */
export function* seamStrengthSteps(data: SkinData, topo: Topology): Steps<Uint8Array> {
  const n = data.weight.length / INFLUENCES;
  // Read in the same slices as the rest (decoding the whole mesh up front was one long pause on large meshes).
  // Same values as decodeSkin: q / max for normalized integers.
  const max = data.weightLayout.normalized ? unsignedMax(data.weightLayout.kind) : 0;
  const src = data.weight;
  // Each vertex as at most 4 (bone, weight) pairs with every bone once (duplicates merged); bone −1 = empty.
  const B = new Float64Array(n * INFLUENCES);
  const X = new Float64Array(n * INFLUENCES);
  for (let v = 0; v < n; v++) {
    if (v % CHUNK === 0) yield { phase: "seams: weights", done: v, total: n, frac: v / n / 2 };
    const o = v * INFLUENCES;
    B[o] = B[o + 1] = B[o + 2] = B[o + 3] = -1;
    let m = 0;
    for (let k = 0; k < INFLUENCES; k++) {
      const w = max > 0 ? src[o + k] / max : src[o + k];
      if (!(w > 0)) continue; // zero, negative, NaN: no influence
      const b = data.index[o + k];
      let j = 0;
      while (j < m && B[o + j] !== b) j++;
      if (j === m) {
        B[o + m] = b;
        X[o + m] = 0;
        m++;
      }
      X[o + j] += w;
    }
  }
  /** Half the L1 distance between two vertices' bone → weight maps: 0 same, 1 nothing in common. */
  const dist = (a: number, b: number) => {
    const oa = a * INFLUENCES, ob = b * INFLUENCES;
    let s = 0;
    for (let i = 0; i < INFLUENCES && B[oa + i] >= 0; i++) {
      let wb = 0;
      for (let j = 0; j < INFLUENCES && B[ob + j] >= 0; j++) if (B[ob + j] === B[oa + i]) wb = X[ob + j];
      s += Math.abs(X[oa + i] - wb);
    }
    for (let j = 0; j < INFLUENCES && B[ob + j] >= 0; j++) {
      let onA = false;
      for (let i = 0; i < INFLUENCES && B[oa + i] >= 0; i++) if (B[oa + i] === B[ob + j]) onA = true;
      if (!onA) s += X[ob + j];
    }
    return Number.isFinite(s) ? Math.min(1, s / 2) : 1;
  };
  // Each undirected pair once (edges and seam twins are symmetric lists), always as dist(low, high), so
  // both ends get the identical value: half the work of visiting every pair from both sides.
  const best = new Float64Array(n);
  const pair = (v: number, u: number) => {
    const d = dist(v, u);
    if (d > best[v]) best[v] = d;
    if (d > best[u]) best[u] = d;
  };
  for (let v = 0; v < n; v++) {
    if (v % (CHUNK / 2) === 0) yield { phase: "seams", done: v, total: n, frac: 0.5 + v / n / 2 };
    for (let e = topo.adjStart[v]; e < topo.adjStart[v + 1]; e++) if (topo.adj[e] > v) pair(v, topo.adj[e]);
    for (let e = topo.seamStart[v]; e < topo.seamStart[v + 1]; e++) if (topo.seam[e] > v) pair(v, topo.seam[e]);
  }
  const out = new Uint8Array(n);
  for (let v = 0; v < n; v++) out[v] = Math.round(best[v] * 255);
  return out;
}
