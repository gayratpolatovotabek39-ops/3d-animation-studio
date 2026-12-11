/**
 * Weight repairs: Remove Invalid, Normalize, Limit N and Zero-weight repair.
 *
 * Safety model (WEIGHTS.md):
 * 1. `extractSkin` copies a mesh's skinIndex / skinWeight (the backup). The
 *    original attributes are not touched.
 * 2. `repairSkin` works on Float64 copies. For every vertex it either produces
 *    a fully valid result, or leaves the vertex exactly as it was and reports
 *    why. A bone is only ever kept from the vertex itself or taken from its
 *    neighbours' valid weights; none is guessed.
 * 3. The result is written back into a copy in the attribute's own type
 *    (exact integer sums), then every changed vertex is checked again.
 * 4. `commitRepairs` writes all meshes at once into the original arrays (same
 *    array objects, type, normalized flag and itemSize), after checking that
 *    they still hold what was copied. If anything fails while writing, every
 *    mesh is put back from the backup.
 */
import type { SkinnedMesh } from "three";
import { DEFAULT_TOLERANCES, INFLUENCES } from "./types";
import type { MeshKey, SkinData, SkinLayout, Tolerances } from "./types";
import { type AnyTyped, copyVertices, firstDifference, indexLayoutProblem, normalize4, readWeightsAt, unsignedMax, weightLayoutProblem, writeWeights } from "./numeric";
import { type AttrLike, type View, viewOf } from "./validate";
import type { Topology } from "./topology";
import { CHUNK, type Steps, drain, tick } from "./progress";

export type RepairStep = "removeInvalid" | "normalize" | "limit" | "zeroFromNeighbours" | "smooth" | "mirror";

export interface RepairOptions {
  tolerances?: Partial<Tolerances>;
  /** Influences kept by "limit" (1–4). Default 4. */
  limit?: number;
  /** Zero-weight repair: how far to look and how much agreement is needed. */
  zero?: { maxRings?: number; minNeighbours?: number };
  /** Only these vertices are changed (neighbours outside it may still be used as evidence). */
  vertices?: ArrayLike<number> | null;
}

export interface Unrepaired {
  vertex: number;
  step: RepairStep;
  reason: string;
}

export interface RepairResult {
  key: MeshKey;
  /** The mesh's arrays as they were (the backup). */
  before: SkinData;
  /** The repaired copy (same types and layout). */
  after: SkinData;
  /** Vertices whose stored values differ between before and after. */
  changed: Uint32Array;
  /** Vertices a step could not repair: they are left exactly as they were. (From a worker: the first ones only, see unrepairedCount.) */
  unrepaired: Unrepaired[];
  /** How many vertices could not be repaired, when `unrepaired` holds only the first ones. */
  unrepairedCount?: number;
  /** The distinct reasons over all unrepaired vertices (capped), when `unrepaired` holds only the first ones. */
  unrepairedReasons?: string[];
  /** Vertices each step changed. */
  stepCounts: Partial<Record<RepairStep, number>>;
}

// ---------- copying in and out ----------

export interface SkinViews {
  index: View;
  weight: View;
  boneCount: number;
}

/** Views of a mesh's skin attributes, or why they can't be repaired. */
export function skinViews(mesh: SkinnedMesh): SkinViews | string {
  const geo = mesh.geometry;
  const pos = geo?.getAttribute("position");
  const si = geo?.getAttribute("skinIndex") as AttrLike | undefined;
  const sw = geo?.getAttribute("skinWeight") as AttrLike | undefined;
  if (!pos) return "no position attribute";
  if (!si || !sw) return "no skinIndex / skinWeight attribute";
  const iv = viewOf(si);
  const wv = viewOf(sw);
  if (typeof iv === "string") return `skinIndex: ${iv}`;
  if (typeof wv === "string") return `skinWeight: ${wv}`;
  const ip = indexLayoutProblem(iv.layout);
  const wp = weightLayoutProblem(wv.layout);
  if (ip) return `skinIndex: ${ip}`;
  if (wp) return `skinWeight: ${wp}`;
  if (iv.count !== pos.count || wv.count !== pos.count) return "attribute counts differ from the vertex count";
  const boneCount = mesh.skeleton?.bones?.length ?? 0;
  if (!boneCount || mesh.skeleton.bones.some((b) => !b)) return "no usable skeleton";
  return { index: iv, weight: wv, boneCount };
}

/** A plain (not interleaved) view's values without copying — a subarray of the live buffer, read only. Null otherwise. */
export const compactArray = (v: View): AnyTyped | null =>
  v.stride === INFLUENCES && v.offset === 0 && v.array.length >= v.count * INFLUENCES ? v.array.subarray(0, v.count * INFLUENCES) : null;

export const compactCopy = (v: View) => {
  // Plain (not interleaved) attribute: one block copy.
  if (v.stride === INFLUENCES && v.offset === 0 && v.array.length >= v.count * INFLUENCES) return v.array.slice(0, v.count * INFLUENCES);
  const out = new (v.array.constructor as new (n: number) => typeof v.array)(v.count * INFLUENCES);
  for (let i = 0; i < v.count; i++) for (let k = 0; k < INFLUENCES; k++) out[i * INFLUENCES + k] = v.array[i * v.stride + v.offset + k];
  return out;
};

/** Copy a mesh's skin data (never its own buffers). Throws when it can't be repaired. */
export function extractSkin(mesh: SkinnedMesh, key: MeshKey): SkinData {
  const v = skinViews(mesh);
  if (typeof v === "string") throw new Error(`${key.path}: ${v}`);
  return {
    key,
    boneCount: v.boneCount,
    index: compactCopy(v.index) as SkinData["index"],
    weight: compactCopy(v.weight) as SkinData["weight"],
    indexLayout: { ...v.index.layout, itemSize: INFLUENCES },
    weightLayout: { ...v.weight.layout, itemSize: INFLUENCES },
  };
}

// ---------- vertex rules ----------

const validIndex = (b: number, boneCount: number) => Number.isInteger(b) && b >= 0 && b < boneCount;

/**
 * Fully valid vertex: all weights finite and >= 0, every index a bone of the
 * skeleton, no bone twice among weighted slots, sum within sumEps of 1.
 */
export function isValidVertex(I: Float64Array, W: Float64Array, o: number, boneCount: number, tol: Tolerances): boolean {
  let s = 0;
  for (let k = 0; k < INFLUENCES; k++) {
    const x = W[o + k];
    if (!Number.isFinite(x) || x < 0 || !validIndex(I[o + k], boneCount)) return false;
    s += x;
    if (x > tol.minInfluence) for (let j = 0; j < k; j++) if (W[o + j] > tol.minInfluence && I[o + j] === I[o + k]) return false;
  }
  return s > tol.zeroEps && Math.abs(s - 1) <= tol.sumEps;
}

/** All weights finite and >= 0 and every weighted index valid, no duplicates (the sum may be anything). */
function isStructurallyValid(I: Float64Array, W: Float64Array, o: number, boneCount: number, tol: Tolerances): boolean {
  for (let k = 0; k < INFLUENCES; k++) {
    const x = W[o + k];
    if (!Number.isFinite(x) || x < 0 || !validIndex(I[o + k], boneCount)) return false;
    if (x > tol.minInfluence) for (let j = 0; j < k; j++) if (W[o + j] > tol.minInfluence && I[o + j] === I[o + k]) return false;
  }
  return true;
}

/** A Float32 vertex whose sum is this close to 1 is left alone by Normalize (no needless rewrite). */
const FLOAT_NORMALIZED = 1e-6;

const sum4 = (W: Float64Array, o: number) => W[o] + W[o + 1] + W[o + 2] + W[o + 3];

/** Write bone → weight pairs into slots: strongest first (ties: lower bone), the rest empty on bone 0. */
export function setSlots(I: Float64Array, W: Float64Array, o: number, pairs: [number, number][]) {
  pairs.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  for (let k = 0; k < INFLUENCES; k++) {
    I[o + k] = k < pairs.length ? pairs[k][0] : 0;
    W[o + k] = k < pairs.length ? pairs[k][1] : 0;
  }
}

const scratch = new Float64Array(INFLUENCES);
/** Normalize slots o..o+3 in place (Float64). False when it can't. */
export function normalizeAt(W: Float64Array, o: number, zeroEps: number) {
  for (let k = 0; k < INFLUENCES; k++) scratch[k] = W[o + k];
  if (!normalize4(scratch, zeroEps)) return false;
  for (let k = 0; k < INFLUENCES; k++) W[o + k] = scratch[k];
  return true;
}

// ---------- the repair ----------

/**
 * Run `steps` (in order) on a copy of `data`. `topology` is needed for
 * "zeroFromNeighbours". Pure: `data` is not modified.
 */
export function repairSkin(data: SkinData, steps: RepairStep[], topology: Topology | null, options: RepairOptions = {}): RepairResult {
  return drain(repairSkinSteps(data, steps, topology, options));
}

/** {@link repairSkin} as steps: yields progress every CHUNK vertices (see progress.ts). */
export function* repairSkinSteps(data: SkinData, steps: RepairStep[], topology: Topology | null, options: RepairOptions = {}): Steps<RepairResult> {
  const tol: Tolerances = { ...DEFAULT_TOLERANCES, ...options.tolerances };
  const n = data.weight.length / INFLUENCES;
  const { boneCount } = data;
  const limit = Math.max(1, Math.min(INFLUENCES, Math.floor(options.limit ?? INFLUENCES)));
  const maxRings = Math.max(1, Math.floor(options.zero?.maxRings ?? 2));
  const minNeighbours = Math.max(1, Math.floor(options.zero?.minNeighbours ?? 2));

  const { I, W } = yield* decodeSkinSteps(data);
  const selected = selectionMask(n, options.vertices);

  const touched = new Uint8Array(n);
  const failed = new Map<number, Unrepaired>();
  const stepCounts: Partial<Record<RepairStep, number>> = {};
  const fail = (v: number, step: RepairStep, reason: string) => {
    if (!failed.has(v)) failed.set(v, { vertex: v, step, reason });
  };
  const count = (step: RepairStep) => (stepCounts[step] = (stepCounts[step] ?? 0) + 1);
  const intMax = data.weightLayout.normalized ? unsignedMax(data.weightLayout.kind) : 0;

  for (let si = 0; si < steps.length; si++) {
    const step = steps[si];
    if (step === "zeroFromNeighbours") {
      if (!topology || topology.count !== n) throw new Error("zeroFromNeighbours needs the mesh topology");
      yield* zeroPass(si);
      continue;
    }
    for (let v = 0; v < n; v++) {
      if (v % CHUNK === 0) yield tick(step, si, steps.length + 1, v, n);
      if (!selected[v] || failed.has(v)) continue;
      const o = v * INFLUENCES;

      if (step === "removeInvalid") {
        if (isStructurallyValid(I, W, o, boneCount, tol)) continue;
        // Keep only valid, weighted influences; merge a bone that appears twice.
        const byBone = new Map<number, number>();
        for (let k = 0; k < INFLUENCES; k++) {
          const x = W[o + k];
          const b = I[o + k];
          if (Number.isFinite(x) && x > tol.minInfluence && validIndex(b, boneCount)) byBone.set(b, (byBone.get(b) ?? 0) + x);
        }
        if (!byBone.size) {
          fail(v, step, "no valid influence is left: needs neighbour repair or painting");
          continue;
        }
        setSlots(I, W, o, [...byBone]);
        if (!normalizeAt(W, o, tol.zeroEps)) {
          fail(v, step, "remaining influences are too small to normalize");
          continue;
        }
        touched[v] = 1;
        count(step);
      } else if (step === "normalize") {
        const s = sum4(W, o);
        if (!isStructurallyValid(I, W, o, boneCount, tol)) {
          fail(v, step, "invalid values or bone indices: run Remove Invalid first");
          continue;
        }
        if (s <= tol.zeroEps) {
          fail(v, step, "zero weights: nothing to normalize (needs neighbour repair)");
          continue;
        }
        // Already exact in its own type? Then leave it (integers: exact sum; floats: within 1e-6).
        if (!touched[v] && (intMax ? storedIntSum(data, v) === intMax : Math.abs(s - 1) <= FLOAT_NORMALIZED)) continue;
        normalizeAt(W, o, tol.zeroEps);
        touched[v] = 1;
        count(step);
      } else if (step === "limit") {
        if (!isStructurallyValid(I, W, o, boneCount, tol)) {
          fail(v, step, "invalid values or bone indices: run Remove Invalid first");
          continue;
        }
        const pairs: [number, number][] = [];
        for (let k = 0; k < INFLUENCES; k++) if (W[o + k] > tol.minInfluence) pairs.push([I[o + k], W[o + k]]);
        if (pairs.length <= limit) continue;
        pairs.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
        setSlots(I, W, o, pairs.slice(0, limit));
        if (!normalizeAt(W, o, tol.zeroEps)) {
          fail(v, step, "kept influences are too small to normalize");
          continue;
        }
        touched[v] = 1;
        count(step);
      }
    }
  }

  function* zeroPass(si: number): Steps<void> {
    const topo = topology!;
    // Evidence comes from the state before this pass, from vertices that are fully valid.
    // (Copied and checked in slices: done in one go it was a long pause on large meshes.)
    const EI = new Float64Array(I.length);
    const EW = new Float64Array(W.length);
    for (let e = 0; e < I.length; e += CHUNK * 32) {
      yield tick("zeroFromNeighbours", si, steps.length + 1, 0, n);
      EI.set(I.subarray(e, e + CHUNK * 32), e);
      EW.set(W.subarray(e, e + CHUNK * 32), e);
    }
    const ok = new Uint8Array(n);
    for (let v = 0; v < n; v++) {
      if (v % (CHUNK * 4) === 0) yield tick("zeroFromNeighbours", si, steps.length + 1, 0, n);
      ok[v] = !failed.has(v) && isValidVertex(EI, EW, v * INFLUENCES, boneCount, tol) ? 1 : 0;
    }

    for (let v = 0; v < n; v++) {
      if (v % CHUNK === 0) yield tick("zeroFromNeighbours", si, steps.length + 1, v, n);
      if (!selected[v]) continue;
      const o = v * INFLUENCES;
      // Only vertices with no usable weight at all: all finite, >= 0, summing to ~0,
      // or ones an earlier step left with no valid influence.
      const prior = failed.get(v);
      const allFinite = [0, 1, 2, 3].every((k) => Number.isFinite(W[o + k]) && W[o + k] >= 0);
      const zero = allFinite && sum4(W, o) <= tol.zeroEps;
      if (!zero && !(prior && prior.step === "removeInvalid")) continue;

      const acc = new Map<number, number>();
      let sources = 0;
      const addEvidence = (u: number, wgt: number) => {
        const p = u * INFLUENCES;
        for (let k = 0; k < INFLUENCES; k++) if (EW[p + k] > tol.minInfluence) acc.set(EI[p + k], (acc.get(EI[p + k]) ?? 0) + wgt * EW[p + k]);
        sources++;
      };
      // 1. A twin (same point of the surface) with valid weights is the same point: use it.
      for (let t = topo.twinStart[v]; t < topo.twinStart[v + 1]; t++) if (ok[topo.twin[t]]) addEvidence(topo.twin[t], 1);
      let reliable = sources > 0;
      // 2. Otherwise valid vertices within maxRings edges (and their twins), closer ones count more.
      if (!reliable) {
        const seen = new Set<number>([v]);
        let ring = [v];
        for (let r = 1; r <= maxRings && sources < minNeighbours; r++) {
          const next: number[] = [];
          for (const a of ring)
            for (let e = topo.adjStart[a]; e < topo.adjStart[a + 1]; e++) {
              const b = topo.adj[e];
              const group = [b];
              for (let t = topo.twinStart[b]; t < topo.twinStart[b + 1]; t++) group.push(topo.twin[t]);
              for (const u of group) {
                if (seen.has(u)) continue;
                seen.add(u);
                next.push(u);
                if (ok[u]) addEvidence(u, 1 / r);
              }
            }
          next.sort((a, b) => a - b);
          ring = next;
        }
        reliable = sources >= minNeighbours;
      }
      if (!reliable || !acc.size) {
        failed.delete(v); // replace an earlier step's reason with the final one
        fail(v, "zeroFromNeighbours", `not enough reliable neighbours (found ${sources}, need ${minNeighbours} within ${maxRings} rings, or a valid twin)`);
        continue;
      }
      const pairs = [...acc].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, INFLUENCES);
      setSlots(I, W, o, pairs);
      if (!normalizeAt(W, o, tol.zeroEps)) {
        failed.delete(v);
        fail(v, "zeroFromNeighbours", "neighbour weights too small to normalize");
        continue;
      }
      failed.delete(v);
      touched[v] = 1;
      count("zeroFromNeighbours");
    }
  }

  return yield* finishRepairSteps(data, I, W, touched, failed, stepCounts, tol, steps.length, steps.length + 1);
}

/** Float64 working copies of a skin: indices and weights (as three.js reads them). */
/** decodeSkin in slices (the first slice of a job on a large mesh was this whole pass). Same values. */
export function* decodeSkinSteps(data: SkinData, phase = "read"): Steps<{ I: Float64Array; W: Float64Array }> {
  const n = data.weight.length / INFLUENCES;
  const I = new Float64Array(n * INFLUENCES);
  const W = new Float64Array(n * INFLUENCES);
  const max = data.weightLayout.normalized ? unsignedMax(data.weightLayout.kind) : 0;
  const src = data.weight;
  const step = CHUNK * 8 * INFLUENCES;
  for (let e0 = 0; e0 < I.length; e0 += step) {
    yield tick(phase, 0, 1, e0, I.length);
    const e1 = Math.min(I.length, e0 + step);
    for (let i = e0; i < e1; i++) I[i] = data.index[i];
    if (max > 0) for (let i = e0; i < e1; i++) W[i] = src[i] / max;
    else for (let i = e0; i < e1; i++) W[i] = src[i];
  }
  return { I, W };
}

export function decodeSkin(data: SkinData) {
  const n = data.weight.length / INFLUENCES;
  const I = new Float64Array(n * INFLUENCES);
  const W = new Float64Array(n * INFLUENCES);
  for (let i = 0; i < I.length; i++) I[i] = data.index[i];
  // Same values as readWeights (q / max for normalized integers), without a per-vertex view.
  const max = data.weightLayout.normalized ? unsignedMax(data.weightLayout.kind) : 0;
  const src = data.weight;
  if (max > 0) for (let i = 0; i < W.length; i++) W[i] = src[i] / max;
  else for (let i = 0; i < W.length; i++) W[i] = src[i];
  return { I, W };
}

/** 1 for each vertex a repair may change (all when `vertices` is null). */
export function selectionMask(n: number, vertices?: ArrayLike<number> | null) {
  const selected = new Uint8Array(n);
  if (!vertices) selected.fill(1);
  else
    for (let i = 0; i < vertices.length; i++) {
      const v = vertices[i];
      if (Number.isInteger(v) && v >= 0 && v < n) selected[v] = 1;
    }
  return selected;
}

/**
 * Turn Float64 working state into a RepairResult: vertices in `failed` are left
 * exactly as they were in `data`, touched ones are encoded in the attribute's
 * own type and checked again (an invalid one throws: nothing is applied).
 */
export function finishRepair(
  data: SkinData,
  I: Float64Array,
  W: Float64Array,
  touched: Uint8Array,
  failed: Map<number, Unrepaired>,
  stepCounts: Partial<Record<RepairStep, number>>,
  tol: Tolerances,
): RepairResult {
  return drain(finishRepairSteps(data, I, W, touched, failed, stepCounts, tol, 0, 1));
}

/** {@link finishRepair} as steps. */
export function* finishRepairSteps(
  data: SkinData,
  I: Float64Array,
  W: Float64Array,
  touched: Uint8Array,
  failed: Map<number, Unrepaired>,
  stepCounts: Partial<Record<RepairStep, number>>,
  tol: Tolerances,
  /** Its place among the caller's phases (for progress). */
  phase: number,
  phases: number,
): Steps<RepairResult> {
  const n = data.weight.length / INFLUENCES;
  for (const v of failed.keys()) touched[v] = 0;
  const after: SkinData = { ...data, index: data.index.slice() as SkinData["index"], weight: data.weight.slice() as SkinData["weight"] };
  const changed: number[] = [];
  const check = new Float64Array(INFLUENCES);
  const ci = new Float64Array(INFLUENCES);
  for (let v = 0; v < n; v++) {
    if (v % CHUNK === 0) yield tick("finish", phase, phases, v, n);
    if (!touched[v]) continue;
    const o = v * INFLUENCES;
    writeWeights(after.weight, after.weightLayout, v, W.subarray(o, o + INFLUENCES));
    for (let k = 0; k < INFLUENCES; k++) after.index[o + k] = I[o + k];
    // Re-check what is actually stored.
    readWeightsAt(after.weight, after.weightLayout, o, check);
    for (let k = 0; k < INFLUENCES; k++) ci[k] = after.index[o + k];
    if (!isValidVertex(ci, check, 0, data.boneCount, tol)) throw new Error(`${data.key.path}: repair produced an invalid vertex ${v} (bug) — nothing was applied`);
    let same = true;
    for (let k = 0; k < INFLUENCES; k++) if (after.weight[o + k] !== data.weight[o + k] || after.index[o + k] !== data.index[o + k]) same = false;
    if (!same) changed.push(v);
  }
  return {
    key: data.key,
    before: data,
    after,
    changed: new Uint32Array(changed),
    unrepaired: [...failed.values()].sort((a, b) => a.vertex - b.vertex),
    stepCounts,
  };
}

function storedIntSum(data: SkinData, v: number) {
  const o = v * INFLUENCES;
  return data.weight[o] + data.weight[o + 1] + data.weight[o + 2] + data.weight[o + 3];
}

// ---------- writing back ----------

export const sameLayout = (a: SkinLayout, b: SkinLayout) => a.kind === b.kind && a.normalized === b.normalized;

function writeVertices(view: View, src: AnyTyped, verts: ArrayLike<number>) {
  const live = compactArray(view);
  if (live) return copyVertices(live, verts, src, verts, verts.length);
  for (let i = 0; i < verts.length; i++) {
    const v = verts[i];
    for (let k = 0; k < INFLUENCES; k++) view.array[v * view.stride + view.offset + k] = src[v * INFLUENCES + k];
  }
}

export function markUpdated(mesh: SkinnedMesh) {
  const g = mesh.geometry;
  for (const name of ["skinIndex", "skinWeight"]) {
    const a = g.getAttribute(name) as AttrLike & { needsUpdate: boolean; data?: { needsUpdate: boolean } };
    if (a.isInterleavedBufferAttribute) a.data!.needsUpdate = true;
    else a.needsUpdate = true;
  }
}

/** The first vertex whose values in `view` differ (by Object.is) from `ref`, or Infinity. Fast for plain attributes. */
export function firstDifferentVertex(view: View, ref: AnyTyped): number {
  const live = compactArray(view);
  if (live && live.constructor === ref.constructor && live.length === ref.length) {
    const e = firstDifference(live, ref);
    return e < 0 ? Infinity : Math.floor(e / INFLUENCES);
  }
  for (let i = 0; i < view.count; i++)
    for (let k = 0; k < INFLUENCES; k++) if (!Object.is(view.array[i * view.stride + view.offset + k], ref[i * INFLUENCES + k])) return i;
  return Infinity;
}

/**
 * Write repair results into their meshes, all or nothing.
 * Checks first that every mesh still has the same layout and still holds the
 * values in `before` (nothing changed it since). Throws without writing if not.
 * If writing fails part way, every mesh is put back from `before`.
 */
export function commitRepairs(items: { mesh: SkinnedMesh; result: RepairResult }[], o: { valuesChecked?: boolean } = {}): void {
  const plans = items.map(({ mesh, result }) => {
    const v = skinViews(mesh);
    if (typeof v === "string") throw new Error(`${result.key.path}: ${v}`);
    const { before, after } = result;
    if (!sameLayout(v.index.layout, before.indexLayout) || !sameLayout(v.weight.layout, before.weightLayout))
      throw new Error(`${result.key.path}: attribute layout changed since the repair was prepared`);
    if (v.weight.count * INFLUENCES !== before.weight.length || after.weight.length !== before.weight.length)
      throw new Error(`${result.key.path}: vertex count changed since the repair was prepared`);
    // (valuesChecked: the caller compared the mesh with `before` just now, in the same synchronous call.)
    const differs = o.valuesChecked ? Infinity : Math.min(firstDifferentVertex(v.weight, before.weight), firstDifferentVertex(v.index, before.index));
    if (differs < Infinity) throw new Error(`${result.key.path}: weights changed since the repair was prepared (vertex ${differs})`);
    return { mesh, views: v, result };
  });

  const done: typeof plans = [];
  try {
    for (const p of plans) {
      done.push(p);
      writeVertices(p.views.index, p.result.after.index, p.result.changed);
      writeVertices(p.views.weight, p.result.after.weight, p.result.changed);
      markUpdated(p.mesh);
    }
  } catch (e) {
    for (const p of done) {
      writeVertices(p.views.index, p.result.before.index, p.result.changed);
      writeVertices(p.views.weight, p.result.before.weight, p.result.changed);
      try {
        markUpdated(p.mesh);
      } catch {
        /* values are back; the GPU copy refreshes on the next successful update */
      }
    }
    throw e;
  }
}

/** Put a mesh's skin data back to `backup` (all vertices). Same checks as a commit. */
export function restoreSkin(mesh: SkinnedMesh, backup: SkinData): void {
  const v = skinViews(mesh);
  if (typeof v === "string") throw new Error(`${backup.key.path}: ${v}`);
  if (!sameLayout(v.index.layout, backup.indexLayout) || !sameLayout(v.weight.layout, backup.weightLayout) || v.weight.count * INFLUENCES !== backup.weight.length)
    throw new Error(`${backup.key.path}: the mesh no longer matches the backup`);
  const all = Uint32Array.from({ length: v.weight.count }, (_, i) => i);
  writeVertices(v.index, backup.index, all);
  writeVertices(v.weight, backup.weight, all);
  markUpdated(mesh);
}
