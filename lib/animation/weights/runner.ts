/**
 * Background weight repairs: the main-thread side.
 *
 * 1. `WeightJobRunner.run` locks the meshes' geometries (one job per geometry
 *    at a time), copies their skins (the copies are transferred to the worker;
 *    the attributes' own buffers never leave the main thread), and posts the job.
 * 2. Progress messages are passed on. `signal.abort()` sends "cancel": the
 *    worker stops at its next slice and answers "cancelled"; if it doesn't
 *    within `cancelTimeoutMs`, it is terminated (a new one is made next time).
 * 3. The results are checked completely (shapes, types, ranges, every changed
 *    vertex valid, every unchanged vertex identical) before anyone may use them.
 * 4. `runRepairJob` hands a checked result to WeightHistory.apply: one job →
 *    one history step, applied atomically. Cancelled, failed or refused jobs
 *    write nothing and add no step.
 *
 * Errors of every kind (worker crash, failed post, malformed answer, timeout)
 * end as `{ status: "error" }` — never a partial write.
 */
import type { BufferGeometry, SkinnedMesh } from "three";
import { DEFAULT_TOLERANCES, INFLUENCES } from "./types";
import type { MeshKey, SkinData, SkinLayout, Tolerances } from "./types";
import { type RepairResult, extractSkin, isValidVertex } from "./repair";
import { type AnyTyped, markDifferences, readWeightsAt } from "./numeric";
import { geometryArrays } from "./topology";
import { CHUNK, Cancelled, type Steps, drain, drive, tick } from "./progress";
import { type FromWorker, type JobMesh, type JobMeshResult, type JobOp, type JobProgress, type PortLike, type SeamJobMesh, type ToWorker, attachWeightWorker, needsPositions } from "./jobs";
import type { HistoryStep, WeightHistory } from "./history";

/** What the runner needs of a Worker. */
export interface WorkerLike {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  onmessage: ((e: { data: unknown }) => void) | null;
  onerror?: ((e: unknown) => void) | null;
  onmessageerror?: ((e: unknown) => void) | null;
  terminate(): void;
}

export type JobOutcome =
  | { status: "done"; results: { mesh: SkinnedMesh; result: RepairResult & { boneMap?: JobMeshResult["boneMap"] } }[] }
  | { status: "cancelled" }
  | { status: "error"; message: string };

export interface RunOptions {
  onProgress?: (p: JobProgress) => void;
  signal?: AbortSignal;
  /** Vertices that may change, per mesh path. */
  vertices?: Record<string, ArrayLike<number>>;
}

/** The same job code on this thread, behind a MessageChannel (when Web Workers are unavailable). */
export function inProcessWorker(options: { progressMs?: number; sliceMs?: number } = {}): WorkerLike {
  const ch = new MessageChannel();
  const dispose = attachWeightWorker(ch.port2 as unknown as PortLike, options);
  const w: WorkerLike = {
    postMessage: (m, t) => ch.port1.postMessage(m, t ?? []),
    onmessage: null,
    onerror: null,
    onmessageerror: null,
    terminate: () => {
      dispose();
      ch.port1.close();
      ch.port2.close();
    },
  };
  ch.port1.onmessage = (e) => w.onmessage?.(e);
  return w;
}

/** A real Web Worker where possible, else the in-thread fallback. */
export function defaultWorkerFactory(): WorkerLike {
  if (typeof Worker !== "undefined") {
    try {
      return new Worker(new URL("./weights.worker.ts", import.meta.url), { type: "module" }) as unknown as WorkerLike;
    } catch {
      /* fall through */
    }
  }
  return inProcessWorker();
}

// ---------- result checks ----------

const sameType = (a: unknown, b: unknown) => !!a && !!b && Object.getPrototypeOf(a) === Object.getPrototypeOf(b);
const layoutEq = (a: SkinLayout, b: SkinLayout) => a.kind === b.kind && a.normalized === b.normalized && a.itemSize === b.itemSize;

/**
 * Check a result from the worker against what was sent. Returns a reason, or
 * null when it is safe to commit.
 */
export function checkJobResult(sent: SentMesh, r: JobMeshResult, tolerances: Partial<Tolerances> = {}): string | null {
  return drain(checkJobResultSteps(sent, r, tolerances));
}

type SentMesh = { key: MeshKey; boneCount: number; indexLayout: SkinLayout; weightLayout: SkinLayout; length: number; indexCtor: unknown; weightCtor: unknown };

/** checkJobResult in slices (the main thread stays responsive on large meshes). */
export function* checkJobResultSteps(sent: SentMesh, r: JobMeshResult, tolerances: Partial<Tolerances> = {}): Steps<string | null> {
  const tol: Tolerances = { ...DEFAULT_TOLERANCES, ...tolerances };
  if (!r || typeof r !== "object") return "no result";
  if (!r.key || r.key.path !== sent.key.path || r.key.order !== sent.key.order) return "result for another mesh";
  for (const s of [r.before, r.after]) {
    if (!s || !ArrayBuffer.isView(s.index) || !ArrayBuffer.isView(s.weight)) return "missing arrays";
    if (!sameType(s.index, sent.indexCtor) || !sameType(s.weight, sent.weightCtor)) return "array types changed";
    if (s.index.length !== sent.length || s.weight.length !== sent.length) return "array lengths changed";
    if (!layoutEq(s.indexLayout, sent.indexLayout) || !layoutEq(s.weightLayout, sent.weightLayout)) return "layout changed";
    if (s.boneCount !== sent.boneCount) return "bone count changed";
  }
  if (!(r.changed instanceof Uint32Array)) return "missing changed-vertex list";
  const n = sent.length / INFLUENCES;
  const isChanged = new Uint8Array(n);
  for (let i = 0; i < r.changed.length; i++) {
    if (i % (CHUNK * 8) === 0) yield tick("check", 0, 1, i, r.changed.length);
    const v = r.changed[i];
    if (v >= n || (i && v <= r.changed[i - 1])) return "changed-vertex list out of range or out of order";
    isChanged[v] = 1;
  }
  // Every vertex that differs must be listed (word comparison first; Object.is semantics), in slices.
  const differs = new Uint8Array(n);
  const slice = CHUNK * 8 * INFLUENCES;
  for (const [a, b] of [[r.after.index, r.before.index], [r.after.weight, r.before.weight]] as [AnyTyped, AnyTyped][])
    for (let e = 0; e < a.length; e += slice) {
      yield tick("check", 0, 1, e, a.length);
      markDifferences(a.subarray(e, e + slice), b.subarray(e, e + slice), INFLUENCES, differs.subarray(e / INFLUENCES));
    }
  for (let v = 0; v < n; v++) if (differs[v] && !isChanged[v]) return `vertex ${v} changed but is not listed`;
  const w = new Float64Array(INFLUENCES);
  const ix = new Float64Array(INFLUENCES);
  for (let c = 0; c < r.changed.length; c++) {
    if (c % CHUNK === 0) yield tick("check", 0, 1, c, r.changed.length);
    const v = r.changed[c];
    const o = v * INFLUENCES;
    readWeightsAt(r.after.weight, r.after.weightLayout, o, w);
    for (let k = 0; k < INFLUENCES; k++) ix[k] = r.after.index[o + k];
    if (!isValidVertex(ix, w, 0, sent.boneCount, tol)) return `vertex ${v} is not valid after the repair`;
  }
  return null;
}

// ---------- the runner ----------

interface Pending {
  resolve: (o: JobOutcome) => void;
  /** Seam jobs: the answer (checked here: one array of the right length per mesh). */
  seams?: (s: Uint8Array[]) => void;
  onProgress?: (p: JobProgress) => void;
  cancelTimer?: ReturnType<typeof setTimeout>;
  jobTimer?: ReturnType<typeof setTimeout>;
  cancelling: boolean;
}

export class WeightJobRunner {
  private worker: WorkerLike | null = null;
  private pending = new Map<number, Pending>();
  private locked = new Set<BufferGeometry>();
  private nextJob = 1;
  private createWorker: () => WorkerLike;
  readonly cancelTimeoutMs: number;
  readonly jobTimeoutMs: number;
  /** How many workers were started (a crashed or terminated one is replaced). */
  workersStarted = 0;

  constructor(o: { createWorker?: () => WorkerLike; cancelTimeoutMs?: number; jobTimeoutMs?: number } = {}) {
    this.createWorker = o.createWorker ?? defaultWorkerFactory;
    this.cancelTimeoutMs = o.cancelTimeoutMs ?? 500;
    this.jobTimeoutMs = o.jobTimeoutMs ?? 0;
  }

  /** Is a job running on this mesh's geometry? */
  isBusy(mesh: SkinnedMesh) {
    return this.locked.has(mesh.geometry);
  }

  private ensureWorker(): WorkerLike {
    if (this.worker) return this.worker;
    let w: WorkerLike;
    try {
      w = this.createWorker();
    } catch {
      w = inProcessWorker();
    }
    this.workersStarted++;
    w.onmessage = (e) => this.onMessage(e.data as FromWorker);
    w.onerror = (e) => this.failAll(`worker error: ${e instanceof Error ? e.message : ((e as { message?: string })?.message ?? "unknown")}`);
    w.onmessageerror = () => this.failAll("worker message could not be read");
    this.worker = w;
    return w;
  }

  private kill() {
    const w = this.worker;
    this.worker = null;
    if (w) {
      w.onmessage = null;
      w.onerror = null;
      w.onmessageerror = null;
      try {
        w.terminate();
      } catch {
        /* already gone */
      }
    }
  }

  private finish(jobId: number, o: JobOutcome) {
    const p = this.pending.get(jobId);
    if (!p) return;
    clearTimeout(p.cancelTimer);
    clearTimeout(p.jobTimer);
    this.pending.delete(jobId);
    p.resolve(o);
  }

  /** The worker is unusable: every job fails, the worker is replaced next time. */
  private failAll(message: string) {
    this.kill();
    for (const id of [...this.pending.keys()]) this.finish(id, { status: "error", message });
  }

  private onMessage(m: FromWorker) {
    if (!m || typeof m !== "object" || typeof (m as { jobId?: unknown }).jobId !== "number") return;
    const p = this.pending.get(m.jobId);
    if (!p) return; // a late answer for a finished / cancelled job
    if (m.type === "progress") {
      if (!p.cancelling) p.onProgress?.(m);
    } else if (m.type === "cancelled") this.finish(m.jobId, { status: "cancelled" });
    else if (m.type === "error") this.finish(m.jobId, { status: "error", message: String(m.message) });
    else if (m.type === "seamsDone") {
      if (p.cancelling) this.finish(m.jobId, { status: "cancelled" });
      else if (p.seams) p.seams(m.seams);
      else this.finish(m.jobId, { status: "error", message: "unexpected seam answer" });
    } else if (m.type === "done") {
      if (p.cancelling) this.finish(m.jobId, { status: "cancelled" }); // finished as the cancel arrived: still cancelled
      else (p as Pending & { done?: (r: JobMeshResult[]) => void }).done?.(m.results);
    }
  }

  dispose() {
    this.failAll("runner disposed");
  }

  /** Seam strength per vertex of each mesh, computed in the worker (read-only, not locked). */
  runSeams(items: { mesh: SkinnedMesh; key: MeshKey }[], o: { signal?: AbortSignal; onProgress?: (p: JobProgress) => void } = {}): Promise<SeamOutcome> {
    if (o.signal?.aborted) return Promise.resolve({ status: "cancelled" });
    let meshes: SeamJobMesh[];
    try {
      meshes = items.map(({ mesh, key }) => {
        const { positions, index } = geometryArrays(mesh.geometry);
        return { skin: extractSkin(mesh, key), positions, index };
      });
    } catch (e) {
      return Promise.resolve({ status: "error", message: e instanceof Error ? e.message : String(e) });
    }
    const lengths = meshes.map((m) => m.skin.weight.length / INFLUENCES);
    const transfer = new Set<ArrayBuffer>();
    for (const m of meshes) for (const a of [m.skin.index, m.skin.weight, m.positions, m.index]) if (a) transfer.add(a.buffer as ArrayBuffer);
    for (const { mesh } of items)
      for (const name of ["skinIndex", "skinWeight", "position"]) {
        const at = mesh.geometry.getAttribute(name) as { array?: ArrayBufferView; data?: { array: ArrayBufferView } } | undefined;
        const live = at?.data?.array ?? at?.array;
        if (live && transfer.has(live.buffer as ArrayBuffer)) return Promise.resolve({ status: "error", message: "internal: tried to transfer a live attribute buffer" });
      }
    const jobId = this.nextJob++;
    return new Promise<SeamOutcome>((resolve) => {
      const p: Pending = {
        resolve: (out) => {
          o.signal?.removeEventListener("abort", onAbort);
          resolve(out.status === "done" ? { status: "error", message: "unexpected repair answer" } : out);
        },
        onProgress: o.onProgress,
        cancelling: false,
      };
      p.seams = (seams) => {
        if (!Array.isArray(seams) || seams.length !== items.length || seams.some((a, i) => !(a instanceof Uint8Array) || a.length !== lengths[i]))
          return this.finish(jobId, { status: "error", message: "worker answered with malformed seam data" });
        this.pending.delete(jobId);
        clearTimeout(p.cancelTimer);
        clearTimeout(p.jobTimer);
        o.signal?.removeEventListener("abort", onAbort);
        resolve({ status: "done", seams });
      };
      const onAbort = () => {
        if (!this.pending.has(jobId) || p.cancelling) return;
        p.cancelling = true;
        try {
          this.worker?.postMessage({ type: "cancel", jobId } satisfies ToWorker);
        } catch {
          /* the timeout below handles it */
        }
        p.cancelTimer = setTimeout(() => {
          this.finish(jobId, { status: "cancelled" });
          this.failAll("worker terminated after a cancel timeout");
        }, this.cancelTimeoutMs);
      };
      this.pending.set(jobId, p);
      o.signal?.addEventListener("abort", onAbort);
      try {
        this.ensureWorker().postMessage({ type: "seams", jobId, meshes } satisfies ToWorker, [...transfer]);
      } catch (e) {
        this.finish(jobId, { status: "error", message: `could not send the job: ${e instanceof Error ? e.message : String(e)}` });
      }
    });
  }

  /**
   * Compute an operation on `items` in the background. Resolves with the
   * checked results (nothing is written), "cancelled" or "error".
   */
  run(label: string, items: { mesh: SkinnedMesh; key: MeshKey }[], op: JobOp, o: RunOptions = {}): Promise<JobOutcome> {
    if (o.signal?.aborted) return Promise.resolve({ status: "cancelled" });
    const geos = items.map((x) => x.mesh.geometry);
    if (new Set(geos).size !== geos.length) return Promise.resolve({ status: "error", message: "a geometry appears twice in one job" });
    const busy = items.find((x) => this.locked.has(x.mesh.geometry));
    if (busy) return Promise.resolve({ status: "error", message: `busy: ${busy.key.path} is already being repaired` });

    // Copies to send (transferred: the attributes' buffers stay here).
    let meshes: JobMesh[];
    try {
      meshes = items.map(({ mesh, key }) => {
        const skin = extractSkin(mesh, key);
        const arrays = needsPositions(op) ? geometryArrays(mesh.geometry) : null;
        const sel = o.vertices?.[key.path];
        return {
          skin,
          positions: arrays?.positions ?? null,
          index: arrays?.index ?? null,
          boneNames: mesh.skeleton.bones.map((b) => b.name),
          vertices: sel ? Uint32Array.from(sel) : null,
        };
      });
    } catch (e) {
      return Promise.resolve({ status: "error", message: e instanceof Error ? e.message : String(e) });
    }
    const sent = meshes.map((m) => ({
      key: m.skin.key,
      boneCount: m.skin.boneCount,
      indexLayout: m.skin.indexLayout,
      weightLayout: m.skin.weightLayout,
      length: m.skin.weight.length,
      indexCtor: m.skin.index,
      weightCtor: m.skin.weight,
    }));
    const transfer = new Set<ArrayBuffer>();
    for (const m of meshes) for (const a of [m.skin.index, m.skin.weight, m.positions, m.index, m.vertices]) if (a) transfer.add(a.buffer as ArrayBuffer);
    // Never transfer a live attribute buffer (it would detach the mesh's data).
    for (const { mesh } of items)
      for (const name of ["skinIndex", "skinWeight", "position"]) {
        const at = mesh.geometry.getAttribute(name) as { array?: ArrayBufferView; data?: { array: ArrayBufferView } } | undefined;
        const live = at?.data?.array ?? at?.array;
        if (live && transfer.has(live.buffer as ArrayBuffer)) return Promise.resolve({ status: "error", message: "internal: tried to transfer a live attribute buffer" });
      }

    const jobId = this.nextJob++;
    geos.forEach((g) => this.locked.add(g));
    const unlock = () => geos.forEach((g) => this.locked.delete(g));

    return new Promise<JobOutcome>((resolve) => {
      const p: Pending & { done?: (r: JobMeshResult[]) => void } = {
        resolve: (out) => {
          unlock();
          o.signal?.removeEventListener("abort", onAbort);
          resolve(out);
        },
        onProgress: o.onProgress,
        cancelling: false,
      };
      p.done = (results) => {
        if (!Array.isArray(results) || results.length !== items.length) return this.finish(jobId, { status: "error", message: "worker answered with the wrong number of results" });
        // Checked in slices; a cancel meanwhile still wins (nothing has been written yet).
        void (async () => {
          const out: Extract<JobOutcome, { status: "done" }>["results"] = [];
          for (let i = 0; i < items.length; i++) {
            let why: string | null;
            try {
              why = await drive(checkJobResultSteps(sent[i], results[i], op.options?.tolerances), { isCancelled: () => !this.pending.has(jobId) || p.cancelling });
            } catch (e) {
              if (e instanceof Cancelled) return this.finish(jobId, { status: "cancelled" });
              why = e instanceof Error ? e.message : String(e);
            }
            if (why) return this.finish(jobId, { status: "error", message: `${sent[i].key.path}: invalid result from worker (${why})` });
            const r = results[i];
            out.push({ mesh: items[i].mesh, result: { key: r.key, before: r.before as SkinData, after: r.after as SkinData, changed: r.changed, unrepaired: r.unrepaired ?? [], unrepairedCount: r.unrepairedCount, unrepairedReasons: r.unrepairedReasons, stepCounts: r.stepCounts ?? {}, boneMap: r.boneMap } });
          }
          if (p.cancelling) return this.finish(jobId, { status: "cancelled" });
          this.finish(jobId, { status: "done", results: out });
        })();
      };
      const onAbort = () => {
        if (!this.pending.has(jobId) || p.cancelling) return;
        p.cancelling = true;
        try {
          this.worker?.postMessage({ type: "cancel", jobId } satisfies ToWorker);
        } catch {
          /* the timeout below handles it */
        }
        p.cancelTimer = setTimeout(() => {
          // The worker did not stop in time: terminate it (other jobs on it fail).
          this.finish(jobId, { status: "cancelled" });
          this.failAll("worker terminated after a cancel timeout");
        }, this.cancelTimeoutMs);
      };
      this.pending.set(jobId, p);
      o.signal?.addEventListener("abort", onAbort);
      if (this.jobTimeoutMs > 0)
        p.jobTimer = setTimeout(() => {
          this.finish(jobId, { status: "error", message: `no answer from the worker within ${this.jobTimeoutMs} ms` });
          this.failAll("worker timed out");
        }, this.jobTimeoutMs);
      try {
        this.ensureWorker().postMessage({ type: "run", jobId, label, op, meshes } satisfies ToWorker, [...transfer]);
      } catch (e) {
        this.finish(jobId, { status: "error", message: `could not send the job: ${e instanceof Error ? e.message : String(e)}` });
      }
    });
  }
}

export type SeamOutcome = { status: "done"; seams: Uint8Array[] } | { status: "cancelled" } | { status: "error"; message: string };

export interface SeamRunner {
  runSeams(items: { mesh: SkinnedMesh; key: MeshKey }[], o?: { signal?: AbortSignal; onProgress?: (p: JobProgress) => void }): Promise<SeamOutcome>;
}

/**
 * Compute in the background, then apply through the history as one step.
 * Cancelled / failed / refused (e.g. the mesh changed meanwhile) → no write, no step.
 */
export async function runRepairJob(
  history: WeightHistory,
  runner: WeightJobRunner,
  label: string,
  items: { mesh: SkinnedMesh; key: MeshKey }[],
  op: JobOp,
  o: RunOptions = {},
): Promise<{ status: "done"; step: HistoryStep | null; results: Extract<JobOutcome, { status: "done" }>["results"] } | { status: "cancelled" } | { status: "error"; message: string }> {
  const out = await runner.run(label, items, op, o);
  if (out.status !== "done") return out;
  if (o.signal?.aborted) return { status: "cancelled" }; // cancelled after the answer arrived, before applying
  try {
    // Recorded in slices, written at once at the end; a cancel before that still wins (nothing written).
    const step = await drive(history.applySteps(label, out.results), { isCancelled: () => !!o.signal?.aborted });
    return { status: "done", step, results: out.results };
  } catch (e) {
    if (e instanceof Cancelled) return { status: "cancelled" };
    return { status: "error", message: e instanceof Error ? e.message : String(e) };
  }
}
