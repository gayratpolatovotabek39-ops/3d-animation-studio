/**
 * Smooth Weights: blend each vertex's weights with its neighbours' (Laplacian
 * smoothing), to soften sharp jumps between bones.
 *
 * - Neighbours come from topology.ts: edge neighbours, plus the edge
 *   neighbours of the vertex's seam twins (so both sides of a UV seam see the
 *   same surface and get the same result). Plain twins (separate parts that
 *   only touch) are not crossed, so nothing smooths across disconnected
 *   geometry.
 * - Every iteration reads the previous iteration's values (Jacobi), in vertex
 *   order: the result does not depend on processing order.
 * - The vertex's own strongest bone is always kept among its 4 influences
 *   ("important influences are preserved"); the result is normalized to 1.
 * - Only fully valid vertices take part, as smoothed vertices or as
 *   neighbours. An invalid selected vertex is left unchanged and reported.
 * - Pure: returns a RepairResult for commitRepairs (backup / rollback there).
 */
import { DEFAULT_TOLERANCES, INFLUENCES } from "./types";
import type { SkinData, Tolerances } from "./types";
import type { Topology } from "./topology";
import { CHUNK, type Steps, drain, tick } from "./progress";
import { type RepairResult, type Unrepaired, decodeSkinSteps, finishRepairSteps, isValidVertex, normalizeAt, selectionMask, setSlots } from "./repair";

export interface SmoothOptions {
  /** 0–1: how far each iteration moves a vertex toward its neighbours' average. Default 0.5. */
  strength?: number;
  /** 1–100. Default 3. */
  iterations?: number;
  tolerances?: Partial<Tolerances>;
  vertices?: ArrayLike<number> | null;
}

/** Sorted neighbours of v for smoothing (edges of v and of its seam twins, with their seam twins), excluding v's own group. */
function smoothNeighbours(t: Topology, v: number): number[] {
  const group = [v];
  for (let i = t.seamStart[v]; i < t.seamStart[v + 1]; i++) group.push(t.seam[i]);
  const own = new Set(group);
  const out = new Set<number>();
  for (const g of group)
    for (let i = t.adjStart[g]; i < t.adjStart[g + 1]; i++) {
      const a = t.adj[i];
      if (!own.has(a)) out.add(a);
      for (let k = t.seamStart[a]; k < t.seamStart[a + 1]; k++) if (!own.has(t.seam[k])) out.add(t.seam[k]);
    }
  return [...out].sort((a, b) => a - b);
}

export function smoothSkin(data: SkinData, topology: Topology, options: SmoothOptions = {}): RepairResult {
  return drain(smoothSkinSteps(data, topology, options));
}

/** {@link smoothSkin} as steps: yields progress every CHUNK vertices (see progress.ts). */
export function* smoothSkinSteps(data: SkinData, topology: Topology, options: SmoothOptions = {}): Steps<RepairResult> {
  const tol: Tolerances = { ...DEFAULT_TOLERANCES, ...options.tolerances };
  const n = data.weight.length / INFLUENCES;
  if (topology.count !== n) throw new Error(`${data.key.path}: topology has ${topology.count} vertices, skin has ${n}`);
  const strength = Math.min(1, Math.max(0, options.strength ?? 0.5));
  const iterations = Math.min(100, Math.max(1, Math.floor(options.iterations ?? 3)));
  const { I, W } = yield* decodeSkinSteps(data, "smooth: read");
  const selected = selectionMask(n, options.vertices);
  const touched = new Uint8Array(n);
  const failed = new Map<number, Unrepaired>();

  const valid = new Uint8Array(n);
  for (let v = 0; v < n; v++) {
    if (v % (CHUNK * 4) === 0) yield tick("smooth: neighbours", 0, iterations + 2, v, n);
    valid[v] = isValidVertex(I, W, v * INFLUENCES, data.boneCount, tol) ? 1 : 0;
  }

  // The vertices that move, their neighbours, and their own strongest bone (kept).
  const movers: { v: number; nb: number[]; keep: number }[] = [];
  for (let v = 0; v < n; v++) {
    if (v % (CHUNK / 4) === 0) yield tick("smooth: neighbours", 0, iterations + 2, v, n);
    if (!selected[v]) continue;
    if (!valid[v]) {
      failed.set(v, { vertex: v, step: "smooth", reason: "invalid weights or bone indices: run Remove Invalid / Normalize first" });
      continue;
    }
    const nb = smoothNeighbours(topology, v).filter((u) => valid[u]);
    if (!nb.length || strength === 0) continue;
    const o = v * INFLUENCES;
    let k0 = 0;
    for (let k = 1; k < INFLUENCES; k++) if (W[o + k] > W[o + k0] || (W[o + k] === W[o + k0] && I[o + k] < I[o + k0])) k0 = k;
    movers.push({ v, nb, keep: I[o + k0] });
  }

  const acc = new Map<number, number>();
  // The previous iteration's values (allocated once: a fresh copy per iteration was a long pause on large meshes).
  const pI = new Float64Array(I.length);
  const pW = new Float64Array(W.length);
  for (let it = 0; it < iterations; it++) {
    for (let e = 0; e < I.length; e += CHUNK * 32) {
      yield tick(`smooth ${it + 1}/${iterations}`, it + 1, iterations + 2, 0, movers.length);
      pI.set(I.subarray(e, e + CHUNK * 32), e);
      pW.set(W.subarray(e, e + CHUNK * 32), e);
    }
    for (let mi = 0; mi < movers.length; mi++) {
      if (mi % (CHUNK / 8) === 0) yield tick(`smooth ${it + 1}/${iterations}`, it + 1, iterations + 2, mi, movers.length);
      const { v, nb, keep } = movers[mi];
      acc.clear();
      const add = (u: number, f: number) => {
        const p = u * INFLUENCES;
        for (let k = 0; k < INFLUENCES; k++) if (pW[p + k] > 0) acc.set(pI[p + k], (acc.get(pI[p + k]) ?? 0) + f * pW[p + k]);
      };
      add(v, 1 - strength);
      for (const u of nb) add(u, strength / nb.length);
      let pairs = [...acc].filter(([, x]) => x > tol.minInfluence).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
      if (pairs.length > INFLUENCES) {
        const top = pairs.slice(0, INFLUENCES);
        const kept = pairs.find(([b]) => b === keep);
        // (At strength 1 the own bone may be gone from the blend: then there is nothing to keep.)
        if (kept && !top.includes(kept)) top[INFLUENCES - 1] = kept;
        pairs = top;
      }
      const o = v * INFLUENCES;
      setSlots(I, W, o, pairs);
      normalizeAt(W, o, 0); // pairs hold the own bone's weight: sum > 0
      touched[v] = 1;
    }
  }

  const result = yield* finishRepairSteps(data, I, W, touched, failed, {}, tol, iterations + 1, iterations + 2);
  result.stepCounts.smooth = result.changed.length;
  return result;
}
