/**
 * Weight jobs: the computation side of a background repair.
 *
 * Runs inside a Web Worker (weights.worker.ts) or, when workers are not
 * available, on the main thread behind a MessageChannel (runner.ts) — the
 * same code and the same messages either way.
 *
 * It only computes: it receives copies of the skin arrays (transferred, so
 * never the attributes' own buffers), runs the operation in slices, and sends
 * back the before / after arrays (transferred again). Writing to the meshes and
 * the history step happen on the main thread.
 */
import type { MeshKey, SkinData } from "./types";
import { type RepairOptions, type RepairResult, type RepairStep, type Unrepaired, repairSkinSteps } from "./repair";
import { type SmoothOptions, smoothSkinSteps } from "./smooth";
import { type BoneMap, type MirrorOptions, mirrorSkinSteps } from "./mirror";
import { type Topology, topologySteps } from "./topology";
import { Cancelled, type Steps, type Tick, drive } from "./progress";
import { seamStrengthSteps } from "./seams";

export type JobOp =
  | { kind: "repair"; steps: RepairStep[]; options?: Omit<RepairOptions, "vertices"> }
  | { kind: "smooth"; options?: Omit<SmoothOptions, "vertices"> }
  | { kind: "mirror"; options?: Omit<MirrorOptions, "vertices"> };

export interface JobMesh {
  skin: SkinData;
  /** Rest positions (n × 3), when the operation needs them (topology, mirror). */
  positions: Float64Array | null;
  /** Triangle indices, when the operation needs topology (null = non-indexed). */
  index: Uint32Array | null;
  boneNames: string[];
  /** Vertices that may change; null = all. */
  vertices: Uint32Array | null;
}

export interface JobProgress {
  jobId: number;
  /** The operation's label, e.g. "Smooth". */
  operation: string;
  /** What runs now, e.g. "topology: edges", "smooth 2/3", "normalize". */
  phase: string;
  /** Path of the mesh being processed. */
  mesh: string;
  meshIndex: number;
  meshCount: number;
  /** Vertices of the current phase of the current mesh. */
  verticesDone: number;
  verticesTotal: number;
  /** 0–100 over the whole job (meshes weighted by vertex count). */
  percent: number;
}

export interface JobMeshResult {
  key: MeshKey;
  before: SkinData;
  after: SkinData;
  changed: Uint32Array;
  /** The first UNREPAIRED_SENT unrepaired vertices (one object each is costly to send and read back on large meshes). */
  unrepaired: Unrepaired[];
  /** All unrepaired vertices. */
  unrepairedCount: number;
  /** Distinct reasons over all of them (at most UNREPAIRED_REASONS). */
  unrepairedReasons: string[];
  stepCounts: RepairResult["stepCounts"];
  boneMap?: BoneMap;
}

export const UNREPAIRED_SENT = 1000;
export const UNREPAIRED_REASONS = 50;

/** What the worker sends about unrepaired vertices: the first ones, the count and the distinct reasons. */
export function unrepairedSummary(list: Unrepaired[]) {
  const reasons = new Set<string>();
  for (const u of list) {
    if (reasons.size >= UNREPAIRED_REASONS) break;
    reasons.add(u.reason);
  }
  return { unrepaired: list.slice(0, UNREPAIRED_SENT), unrepairedCount: list.length, unrepairedReasons: [...reasons] };
}

/** A read-only analysis job: seam strength per vertex (the visualizer's "seams" mode). */
export interface SeamJobMesh {
  skin: SkinData;
  positions: Float64Array;
  index: Uint32Array | null;
}

export type ToWorker =
  | { type: "run"; jobId: number; label: string; op: JobOp; meshes: JobMesh[] }
  | { type: "seams"; jobId: number; meshes: SeamJobMesh[] }
  | { type: "cancel"; jobId: number };

export type FromWorker =
  | ({ type: "progress" } & JobProgress)
  | { type: "done"; jobId: number; results: JobMeshResult[] }
  | { type: "seamsDone"; jobId: number; seams: Uint8Array[] }
  | { type: "cancelled"; jobId: number }
  | { type: "error"; jobId: number; message: string };

/** The part of a Worker's global scope / a MessagePort that the job side uses. */
export interface PortLike {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  onmessage: ((e: { data: unknown }) => void) | null;
}

/** Does this op need the mesh topology / positions? */
export const needsTopology = (op: JobOp) => op.kind === "smooth" || (op.kind === "repair" && op.steps.includes("zeroFromNeighbours"));
export const needsPositions = (op: JobOp) => needsTopology(op) || op.kind === "mirror";

/** Every distinct ArrayBuffer of a result, for the transfer list. */
export function buffersOf(results: JobMeshResult[]): ArrayBuffer[] {
  const set = new Set<ArrayBuffer>();
  for (const r of results)
    for (const a of [r.before.index, r.before.weight, r.after.index, r.after.weight, r.changed]) set.add(a.buffer as ArrayBuffer);
  return [...set];
}

/** The whole computation for one mesh: topology first when needed, then the operation. */
function* meshSteps(m: JobMesh, op: JobOp): Steps<RepairResult & { boneMap?: BoneMap }> {
  const parts = needsTopology(op) ? 2 : 1;
  const scaled = function* <T>(g: Steps<T>, part: number): Steps<T> {
    let r = g.next();
    while (!r.done) {
      const t: Tick = r.value;
      yield { ...t, frac: (part + t.frac) / parts };
      r = g.next();
    }
    return r.value;
  };
  let topo: Topology | null = null;
  if (parts === 2) topo = yield* scaled(topologySteps(m.positions!, m.index), 0);
  const last = parts - 1;
  if (op.kind === "repair") return yield* scaled(repairSkinSteps(m.skin, op.steps, topo, { ...op.options, vertices: m.vertices }), last);
  if (op.kind === "smooth") return yield* scaled(smoothSkinSteps(m.skin, topo!, { ...op.options, vertices: m.vertices }), last);
  return yield* scaled(mirrorSkinSteps(m.skin, m.positions!, m.boneNames, { ...op.options, vertices: m.vertices }), last);
}

/**
 * Serve weight jobs on `port` (a Worker's `self`, or a MessagePort).
 * Returns a dispose function that cancels every running job.
 */
export function attachWeightWorker(port: PortLike, options: { progressMs?: number; sliceMs?: number } = {}): () => void {
  const progressMs = options.progressMs ?? 50;
  const cancelled = new Set<number>();
  const running = new Set<number>();
  let disposed = false;

  const post = (m: FromWorker, transfer?: Transferable[]) => {
    if (!disposed) port.postMessage(m, transfer);
  };

  async function run(msg: Extract<ToWorker, { type: "run" }>) {
    const { jobId, label, op, meshes } = msg;
    running.add(jobId);
    const weights = meshes.map((m) => m.skin.weight.length / 4);
    const total = weights.reduce((a, b) => a + b, 0) || 1;
    let before = 0;
    let lastPost = 0;
    const results: JobMeshResult[] = [];
    try {
      for (let i = 0; i < meshes.length; i++) {
        const m = meshes[i];
        const report = (t: Tick, force = false) => {
          const now = performance.now();
          if (!force && now - lastPost < progressMs) return;
          lastPost = now;
          post({
            type: "progress",
            jobId,
            operation: label,
            phase: t.phase,
            mesh: m.skin.key.path,
            meshIndex: i,
            meshCount: meshes.length,
            verticesDone: t.done,
            verticesTotal: t.total,
            percent: Math.min(100, (100 * (before + t.frac * weights[i])) / total),
          });
        };
        const r = await drive(meshSteps(m, op), {
          onTick: (t) => report(t),
          isCancelled: () => disposed || cancelled.has(jobId),
          sliceMs: options.sliceMs,
        });
        report({ phase: "done", done: weights[i], total: weights[i], frac: 1 }, true);
        before += weights[i];
        results.push({ key: r.key, before: r.before, after: r.after, changed: r.changed, ...unrepairedSummary(r.unrepaired), stepCounts: r.stepCounts, boneMap: r.boneMap });
      }
      post({ type: "done", jobId, results }, buffersOf(results));
    } catch (e) {
      if (e instanceof Cancelled) post({ type: "cancelled", jobId });
      else post({ type: "error", jobId, message: e instanceof Error ? e.message : String(e) });
    } finally {
      running.delete(jobId);
      cancelled.delete(jobId);
    }
  }

  async function seams(msg: Extract<ToWorker, { type: "seams" }>) {
    const { jobId, meshes } = msg;
    running.add(jobId);
    const weights = meshes.map((m) => m.skin.weight.length / 4);
    const total = weights.reduce((a, b) => a + b, 0) || 1;
    let before = 0;
    let lastPost = 0;
    const out: Uint8Array[] = [];
    try {
      for (let i = 0; i < meshes.length; i++) {
        const m = meshes[i];
        const steps = function* (): Steps<Uint8Array> {
          return yield* seamStrengthSteps(m.skin, yield* topologySteps(m.positions, m.index));
        };
        out.push(
          await drive(steps(), {
            onTick: (t) => {
              const now = performance.now();
              if (now - lastPost < progressMs) return;
              lastPost = now;
              post({ type: "progress", jobId, operation: "seams", phase: t.phase, mesh: m.skin.key.path, meshIndex: i, meshCount: meshes.length, verticesDone: t.done, verticesTotal: t.total, percent: Math.min(100, (100 * (before + t.frac * weights[i])) / total) });
            },
            isCancelled: () => disposed || cancelled.has(jobId),
            sliceMs: options.sliceMs,
          }),
        );
        before += weights[i];
      }
      post({ type: "seamsDone", jobId, seams: out }, out.map((a) => a.buffer as ArrayBuffer));
    } catch (e) {
      if (e instanceof Cancelled) post({ type: "cancelled", jobId });
      else post({ type: "error", jobId, message: e instanceof Error ? e.message : String(e) });
    } finally {
      running.delete(jobId);
      cancelled.delete(jobId);
    }
  }

  port.onmessage = (e) => {
    const msg = e.data as ToWorker;
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "cancel") {
      if (running.has(msg.jobId)) cancelled.add(msg.jobId);
      else post({ type: "cancelled", jobId: msg.jobId });
    } else if (msg.type === "run") void run(msg);
    else if (msg.type === "seams") void seams(msg);
  };

  return () => {
    disposed = true;
    port.onmessage = null;
  };
}
