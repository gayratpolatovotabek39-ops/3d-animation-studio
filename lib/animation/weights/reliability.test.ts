/**
 * Stage 10 reliability: long random sequences, cancel at every point, worker
 * crashes and garbage, saving around jobs, missing / corrupt saved data,
 * switching models mid-job, the sliced history write, and the fast
 * whole-array helpers (Object.is semantics, alignment).
 */
import { describe, expect, it } from "vitest";
import { BufferAttribute, type Object3D, type SkinnedMesh } from "three";
import { DEFAULT_PARAMS, type RepairKind, WeightRepairSession } from "./session";
import { WeightJobRunner, inProcessWorker, runRepairJob, type WorkerLike } from "./runner";
import type { FromWorker, JobOp, ToWorker } from "./jobs";
import { UNREPAIRED_SENT } from "./jobs";
import { HistoryConflict, WeightHistory } from "./history";
import { collectSkinnedMeshes } from "./validate";
import { gridMesh, modelOf } from "./fixtures";
import { overrideRecipe } from "./override";
import { copyVertices, firstDifference, markDifferences, sameVertices } from "./numeric";
import { stressMesh } from "./stress/mesh";
import type { WeightOverrideRef } from "./types";

const OWN = overrideRecipe({ autoRigged: false });

function bytesOf(mesh: SkinnedMesh) {
  let h = 2166136261;
  for (const name of ["skinIndex", "skinWeight"]) {
    const a = mesh.geometry.getAttribute(name) as BufferAttribute;
    const arr = a.array as unknown as ArrayBufferView;
    const b = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
    for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 16777619);
  }
  return h >>> 0;
}

/** Grid centered on x = 0, bones Hips / arm.L / arm.R, with zero, NaN, unnormalized and duplicate-bone vertices. */
function messy(cols = 24, rows = 12, name = "Body") {
  const n = cols * rows;
  const w = new Float32Array(n * 4);
  const idx = new Uint16Array(n * 4);
  for (let v = 0; v < n; v++) {
    const c = v % cols;
    idx.set([c >= cols / 2 ? 1 : 2, 0, 0, 0], v * 4);
    w.set([0.7, 0.2, 0, 0], v * 4);
    if (v % 11 === 0) w.set([0, 0, 0, 0], v * 4);
    if (v % 13 === 0) w[v * 4] = NaN;
    if (v % 7 === 0) {
      idx.set([1, 2, 0, 0], v * 4);
      w.set([0.25, 0.25, 0.25, 0.25], v * 4);
    }
  }
  const mesh = gridMesh({ cols, rows, bones: 3, weights: w, index: idx, name });
  mesh.geometry.translate(-(cols - 1) / 2, 0, 0);
  mesh.skeleton.bones.forEach((b, i) => (b.name = ["Hips", "arm.L", "arm.R"][i]));
  return mesh;
}

const make = (root: Object3D, o: { weightOverride?: WeightOverrideRef; runner?: WeightJobRunner } = {}) =>
  WeightRepairSession.create(root, { recipe: OWN, weightOverride: o.weightOverride, runner: o.runner ?? new WeightJobRunner({ createWorker: inProcessWorker }) });

/** Deterministic random numbers. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/** A worker that passes messages through a real in-process worker, with hooks to break things. */
function wrappedWorker(h: { fromWorker?: (m: FromWorker, w: WorkerLike) => FromWorker | null; toWorker?: (m: ToWorker) => ToWorker | null } = {}) {
  const inner = inProcessWorker();
  const w: WorkerLike = {
    postMessage(m, t) {
      const x = h.toWorker ? h.toWorker(m as ToWorker) : (m as ToWorker);
      if (x) inner.postMessage(x, t);
    },
    onmessage: null,
    onerror: null,
    onmessageerror: null,
    terminate: () => inner.terminate(),
  };
  inner.onmessage = (e) => {
    const x = h.fromWorker ? h.fromWorker(e.data as FromWorker, w) : (e.data as FromWorker);
    if (x) w.onmessage?.({ data: x });
  };
  return w;
}

const KINDS: RepairKind[] = ["removeInvalid", "normalize", "limit", "zero", "smooth", "mirror"];

describe("repeated operations, undo and redo", () => {
  it("60 random runs / undos / redos / restores match a reference model exactly", { timeout: 120000 }, async () => {
    const mesh = messy();
    const s = await make(modelOf(mesh));
    const rand = rng(7);
    const base = bytesOf(mesh);
    const past = [base]; // bytes after each recorded step (top = now)
    const future: number[] = [];
    for (let i = 0; i < 60; i++) {
      const r = rand();
      if (r < 0.45) {
        const kind = KINDS[Math.floor(rand() * KINDS.length)];
        const steps = s.history.info().undo.length;
        await s.run(kind, { ...DEFAULT_PARAMS, limit: 1 + Math.floor(rand() * 4), smoothStrength: 0.2 + rand() * 0.8, smoothIterations: 1 + Math.floor(rand() * 3) });
        expect(s.state.error, kind).toBeNull();
        if (s.history.info().undo.length === steps + 1) {
          past.push(bytesOf(mesh));
          future.length = 0;
        } else expect(bytesOf(mesh)).toBe(past.at(-1));
      } else if (r < 0.7) {
        const could = s.state.canUndo;
        await s.undo();
        if (could) future.push(past.pop()!);
        expect(bytesOf(mesh)).toBe(past.at(-1));
      } else if (r < 0.92) {
        const could = s.state.canRedo;
        await s.redo();
        if (could) past.push(future.pop()!);
        expect(bytesOf(mesh)).toBe(past.at(-1));
      } else {
        const steps = s.history.info().undo.length;
        await s.restoreOriginal();
        expect(bytesOf(mesh)).toBe(base);
        if (s.history.info().undo.length === steps + 1) {
          past.push(base);
          future.length = 0;
        }
      }
      expect(s.state.error).toBeNull();
    }
    // The history still walks all the way back.
    while (s.state.canUndo) await s.undo();
    expect(bytesOf(mesh)).toBe(past[0]);
    s.dispose();
  });
});

describe("cancel at every point of every operation", () => {
  const OPS: [RepairKind, JobOp][] = [
    ["removeInvalid", { kind: "repair", steps: ["removeInvalid"] }],
    ["normalize", { kind: "repair", steps: ["normalize"] }],
    ["limit", { kind: "repair", steps: ["limit"], options: { limit: 2 } }],
    ["zero", { kind: "repair", steps: ["zeroFromNeighbours"] }],
    ["smooth", { kind: "smooth", options: { strength: 0.5, iterations: 2 } }],
    ["mirror", { kind: "mirror" }],
  ];
  for (const [kind, op] of OPS)
    it(`${kind}: cancelled at 1, 25, 50, 75 and 99 % → cancelled every time, no write, no step`, { timeout: 120000 }, async () => {
      const { root, mesh } = stressMesh({ vertices: 40000 });
      const items = collectSkinnedMeshes(root);
      const h = new WeightHistory();
      const runner = new WeightJobRunner({ createWorker: () => inProcessWorker({ progressMs: 0 }) });
      await runRepairJob(h, runner, "Normalize", items, { kind: "repair", steps: ["removeInvalid", "normalize"] }); // a step to protect
      for (const at of [1, 25, 50, 75, 99]) {
        const before = bytesOf(mesh);
        const ac = new AbortController();
        let reached = -1;
        const res = await runRepairJob(h, runner, kind, items, op, {
          signal: ac.signal,
          onProgress: (p) => {
            if (!ac.signal.aborted && p.percent >= at) {
              reached = p.percent;
              ac.abort();
            }
          },
        });
        expect(reached, `${kind} at ${at}%`).toBeGreaterThanOrEqual(at);
        expect(res.status, `${kind} at ${at}%`).toBe("cancelled");
        expect(bytesOf(mesh)).toBe(before);
        expect(h.info().undo.map((x) => x.label)).toEqual(["Normalize"]);
      }
      // Still usable: undo the protected step, then a full run works.
      h.undo();
      expect((await runRepairJob(h, runner, kind, items, op)).status).toBe("done");
      runner.dispose();
    });

  it("through the session: cancel right after starting each operation → no write, no step", { timeout: 60000 }, async () => {
    const { root, mesh } = stressMesh({ vertices: 40000 });
    const s = await make(root);
    for (const kind of KINDS) {
      const before = bytesOf(mesh);
      const p = s.run(kind, { ...DEFAULT_PARAMS, limit: 2 });
      s.cancel();
      await p;
      expect(s.state.last?.label, kind).toMatch(/cancelled$/);
      expect(bytesOf(mesh)).toBe(before);
      expect(s.state.canUndo).toBe(false);
    }
    s.dispose();
  });

  it("a cancel while the result is being recorded (after the worker answered) writes nothing", { timeout: 60000 }, async () => {
    const { root, mesh } = stressMesh({ vertices: 150000 }); // several record slices
    const items = collectSkinnedMeshes(root);
    const h = new WeightHistory();
    const runner = new WeightJobRunner({ createWorker: inProcessWorker });
    const ac = new AbortController();
    const orig = h.applySteps.bind(h);
    let slices = 0;
    h.applySteps = function* (...args: Parameters<typeof orig>) {
      const g = orig(...args);
      for (let r = g.next(); ; r = g.next()) {
        if (r.done) return r.value;
        if (++slices === 2) ac.abort();
        yield r.value;
      }
    };
    const before = bytesOf(mesh);
    const res = await runRepairJob(h, runner, "Limit 1", items, { kind: "repair", steps: ["limit"], options: { limit: 1 } }, { signal: ac.signal });
    expect(slices).toBeGreaterThanOrEqual(2);
    expect(res.status).toBe("cancelled");
    expect(bytesOf(mesh)).toBe(before);
    expect(h.canUndo()).toBe(false);
    runner.dispose();
  });
});

describe("changes while a result is recorded in slices", () => {
  async function during(change: (mesh: SkinnedMesh, h: WeightHistory) => void) {
    const { root, mesh } = stressMesh({ vertices: 150000 });
    const items = collectSkinnedMeshes(root);
    const h = new WeightHistory();
    const runner = new WeightJobRunner({ createWorker: inProcessWorker });
    await runRepairJob(h, runner, "Normalize", items, { kind: "repair", steps: ["removeInvalid", "normalize"] });
    const orig = h.applySteps.bind(h);
    let done = false;
    h.applySteps = function* (...args: Parameters<typeof orig>) {
      const g = orig(...args);
      for (let r = g.next(); ; r = g.next()) {
        if (r.done) return r.value;
        if (!done) {
          done = true;
          h.applySteps = orig;
          change(mesh, h);
        }
        yield r.value;
      }
    };
    const res = await runRepairJob(h, runner, "Limit 1", items, { kind: "repair", steps: ["limit"], options: { limit: 1 } });
    runner.dispose();
    return { res, mesh, h };
  }

  it("a change made outside the history meanwhile → refused as a conflict, nothing written, no step", { timeout: 60000 }, async () => {
    let after = 0;
    const { res, mesh, h } = await during((m) => {
      const w = m.geometry.getAttribute("skinWeight") as BufferAttribute;
      (w.array as Float32Array)[0] = 0.123; // "painted" outside
      after = bytesOf(m);
    });
    expect(res.status).toBe("error");
    expect(res.status === "error" && res.message).toMatch(/changed outside the weight history/);
    expect(bytesOf(mesh)).toBe(after);
    expect(h.info().undo.map((s) => s.label)).toEqual(["Normalize"]);
    expect(() => h.undo()).toThrow(HistoryConflict); // the outside change is still noticed
  });

  it("an undo meanwhile → the result is stale: refused, nothing written, history consistent", { timeout: 60000 }, async () => {
    let after = 0;
    const { res, mesh, h } = await during((m, hist) => {
      hist.undo();
      after = bytesOf(m);
    });
    expect(res.status).toBe("error");
    expect(res.status === "error" && res.message).toMatch(/since the repair was prepared/);
    expect(bytesOf(mesh)).toBe(after);
    expect(h.info().undo).toEqual([]);
    expect(h.info().redo.map((s) => s.label)).toEqual(["Normalize"]);
    h.redo(); // still works
  });
});

describe("worker crashes, garbage and timeouts in the middle of a job", () => {
  it("a crash after some progress: error, no write, no step; the next job gets a new worker", { timeout: 60000 }, async () => {
    const { root, mesh } = stressMesh({ vertices: 40000 });
    let made = 0;
    const runner = new WeightJobRunner({
      createWorker: () => {
        made++;
        if (made > 1) return inProcessWorker();
        let n = 0;
        return wrappedWorker({
          fromWorker: (m, w) => {
            if (m.type === "progress" && ++n === 2) {
              queueMicrotask(() => w.onerror?.({ message: "worker crashed" }));
              return null;
            }
            return m;
          },
        });
      },
    });
    const s = await make(root, { runner });
    const before = bytesOf(mesh);
    await s.run("smooth");
    expect(s.state.error).toMatch(/worker crashed/);
    expect(bytesOf(mesh)).toBe(before);
    expect(s.state.canUndo).toBe(false);
    await s.run("normalize");
    expect(s.state.error).toBeNull();
    expect(s.state.canUndo).toBe(true);
    expect(made).toBe(2);
    s.dispose();
  });

  it("garbage messages are ignored; a worker that then goes silent times out", async () => {
    const mesh = messy();
    let made = 0;
    const runner = new WeightJobRunner({
      jobTimeoutMs: 200,
      createWorker: () => {
        made++;
        if (made > 1) return inProcessWorker();
        const w = wrappedWorker({ toWorker: () => null });
        setTimeout(() => {
          for (const junk of [null, 42, "x", { jobId: "1" }, { type: "done", jobId: 999, results: [] }]) w.onmessage?.({ data: junk });
        }, 10);
        return w;
      },
    });
    const s = await make(modelOf(mesh), { runner });
    const before = bytesOf(mesh);
    await s.run("normalize");
    expect(s.state.error).toMatch(/no answer/);
    expect(bytesOf(mesh)).toBe(before);
    await s.run("normalize");
    expect(s.state.error).toBeNull();
    s.dispose();
  });

  it("a result with every vertex unrepaired sends a summary, not one object per vertex", { timeout: 60000 }, async () => {
    // All sums 0.9: every vertex invalid, so smooth repairs none of them.
    const cols = 100, rows = 50, n = cols * rows;
    const w = new Float32Array(n * 4);
    for (let v = 0; v < n; v++) w.set([0.6, 0.3, 0, 0], v * 4);
    const mesh = gridMesh({ cols, rows, bones: 3, weights: w });
    let sent = -1;
    const runner = new WeightJobRunner({ createWorker: () => wrappedWorker({ fromWorker: (m) => (m.type === "done" && (sent = m.results[0].unrepaired.length), m) }) });
    const s = await make(modelOf(mesh), { runner });
    await s.run("smooth");
    expect(sent).toBe(UNREPAIRED_SENT);
    expect(s.state.last).toMatchObject({ changed: 0, unrepaired: n });
    expect(s.state.last!.reasons.length).toBeGreaterThan(0);
    s.dispose();
  });
});

describe("saving around jobs, reopening, missing and corrupt saved data", () => {
  const blobs = new Map<string, ArrayBuffer>();

  it("save is refused while a repair runs; right after it, the saved repair reopens to the same bytes", { timeout: 60000 }, async () => {
    const { root, mesh } = stressMesh({ vertices: 30000 });
    const s = await make(root);
    const job = s.run("smooth");
    await expect(s.buildSave()).rejects.toThrow(/running/);
    await job;
    const ref = (await s.buildSave())!;
    s.markSaved(ref);
    expect(s.state.persistence).toBe("saved");
    const repaired = bytesOf(mesh);
    blobs.set("ok", await (await fetch(ref.src)).arrayBuffer());

    // Close and reopen (a fresh copy of the model, as after loading the project).
    s.dispose();
    const again = stressMesh({ vertices: 30000 });
    const s2 = await make(again.root, { weightOverride: ref });
    expect(s2.state.persistence).toBe("saved");
    expect(bytesOf(again.mesh)).toBe(repaired);
    // Restore Original still goes to the base skin.
    await s2.restoreOriginal();
    expect(bytesOf(again.mesh)).toBe(bytesOf(stressMesh({ vertices: 30000 }).mesh));
    s2.dispose();
  });

  it("missing saved data (unreadable src) → reported, not applied; the session still works", async () => {
    const { root, mesh } = stressMesh({ vertices: 5000 });
    const base = bytesOf(mesh);
    const s0 = await make(root);
    await s0.run("limit", { ...DEFAULT_PARAMS, limit: 1 });
    const ref = (await s0.buildSave())!;
    s0.dispose();
    const fresh = stressMesh({ vertices: 5000 });
    const s = await make(fresh.root, { weightOverride: { ...ref, src: "blob:nodedata:missing" } });
    expect(s.state.persistence).toBe("invalid");
    expect(s.state.persistenceReason).toMatch(/could not be read/);
    expect(bytesOf(fresh.mesh)).toBe(base);
    await s.run("normalize");
    expect(s.state.error).toBeNull();
    s.dispose();
  });

  it("corrupt saved data (truncated / garbage bytes) → reported, nothing partly written", async () => {
    const { root } = stressMesh({ vertices: 5000 });
    const s0 = await make(root);
    await s0.run("smooth");
    const ref = (await s0.buildSave())!;
    const good = await (await fetch(ref.src)).arrayBuffer();
    s0.dispose();
    for (const bad of [good.slice(0, good.byteLength >> 1), new Uint8Array(good.byteLength).fill(7).buffer]) {
      const fresh = stressMesh({ vertices: 5000 });
      const base = bytesOf(fresh.mesh);
      const src = URL.createObjectURL(new Blob([bad]));
      const s = await make(fresh.root, { weightOverride: { ...ref, src } });
      expect(s.state.persistence).toBe("invalid");
      expect(bytesOf(fresh.mesh)).toBe(base);
      s.dispose();
      URL.revokeObjectURL(src);
    }
  });

  it("stale saved data (recipe changed) → reported as stale, not applied", async () => {
    const { root } = stressMesh({ vertices: 5000 });
    const s0 = await make(root);
    await s0.run("smooth");
    const ref = (await s0.buildSave())!;
    s0.dispose();
    const fresh = stressMesh({ vertices: 5000 });
    const base = bytesOf(fresh.mesh);
    const s = await WeightRepairSession.create(fresh.root, { recipe: overrideRecipe({ autoRigged: false, boneMoves: { Spine: [0, 0.1, 0] } }), weightOverride: ref, runner: new WeightJobRunner({ createWorker: inProcessWorker }) });
    expect(s.state.persistence).toBe("stale-recipe");
    expect(bytesOf(fresh.mesh)).toBe(base);
    s.dispose();
  });
});

describe("save and the visualizer around undo / redo (Stage 10 regressions)", () => {
  it("save right after an undo works while the refresh after it is still running", { timeout: 60000 }, async () => {
    const { root } = stressMesh({ vertices: 60000 });
    const s = await make(root);
    await s.showViz(true);
    await s.setViz({ mode: "seams" }); // the refresh recomputes seams: it takes a while
    await s.run("limit", { ...DEFAULT_PARAMS, limit: 2 });
    await s.run("smooth");
    const undo = s.undo();
    await new Promise((r) => setTimeout(r, 0)); // the undo is written; its refresh is running
    expect(s.state.canRedo).toBe(true);
    const ref = await s.buildSave();
    expect(ref?.ops).toEqual(["Limit influences (2)"]);
    await undo;
    expect(s.state.error).toBeNull();
    s.dispose();
  });

  it("while the saved repairs are built, repairs / undo / redo wait: what is marked saved is what was saved", { timeout: 60000 }, async () => {
    const { root } = stressMesh({ vertices: 60000 });
    const s = await make(root);
    await s.run("limit", { ...DEFAULT_PARAMS, limit: 2 });
    const building = s.buildSave();
    expect(s.state.saving).toBe(true);
    await s.run("smooth"); // refused while saving
    await s.undo(); // refused too
    expect(s.history.info().undo.map((x) => x.label)).toEqual(["Limit influences (2)"]);
    await expect(s.buildSave()).rejects.toThrow(/already saving/);
    const ref = (await building)!;
    expect(s.state.saving).toBe(false);
    s.markSaved(ref);
    expect(s.state.persistence).toBe("saved");
    expect(ref.ops).toEqual(["Limit influences (2)"]);
    await s.run("smooth"); // allowed again
    expect(s.state.persistence).toBe("unsaved");
    s.dispose();
  });

  it("the visualizer reports 'preparing' while it computes, and not after", { timeout: 60000 }, async () => {
    const { root } = stressMesh({ vertices: 60000 });
    const s = await make(root);
    const seen: boolean[] = [];
    const unsub = s.subscribe(() => seen.push(s.state.viz.preparing));
    await s.showViz(true);
    await s.setViz({ mode: "seams" });
    unsub();
    expect(seen).toContain(true);
    expect(s.state.viz.preparing).toBe(false);
    expect(s.state.viz.shown).toBe(true);
    s.dispose();
  });

  it("a hidden visualizer does not recompute after a repair; showing it computes what the mode needs", { timeout: 60000 }, async () => {
    const { root } = stressMesh({ vertices: 20000 });
    const s = await make(root);
    await s.setViz({ mode: "seams" }); // computed now (mode chosen)
    const entry = () => (s as unknown as { visualizer: { entries: { seamsReady: boolean }[] } }).visualizer.entries[0];
    expect(entry().seamsReady).toBe(true);
    await s.run("smooth");
    expect(entry().seamsReady).toBe(false); // hidden: not recomputed
    await s.showViz(true);
    expect(entry().seamsReady).toBe(true);
    await s.run("normalize");
    expect(entry().seamsReady).toBe(true); // shown: recomputed after the repair
    s.dispose();
  });
});

describe("zero weight repair from the panel", () => {
  it("also repairs vertices left with no valid influence (NaN / bad index) from their neighbours, in one step", async () => {
    const cols = 12, rows = 6, n = cols * rows;
    const w = new Float32Array(n * 4);
    const idx = new Uint16Array(n * 4);
    for (let v = 0; v < n; v++) {
      idx.set([1, 2, 0, 0], v * 4);
      w.set([0.6, 0.4, 0, 0], v * 4);
    }
    const nanV = 2 * cols + 5, zeroV = 3 * cols + 7, badV = 4 * cols + 3;
    w.set([NaN, NaN, 0, 0], nanV * 4);
    w.set([0, 0, 0, 0], zeroV * 4);
    idx.set([9, 9, 0, 0], badV * 4); // both weighted bones out of range
    const mesh = gridMesh({ cols, rows, bones: 3, weights: w, index: idx });
    const s = await make(modelOf(mesh));
    expect(s.state.report!.errorCount).toBeGreaterThan(0);
    await s.run("zero");
    expect(s.state.error).toBeNull();
    expect(s.history.info().undo.length).toBe(1);
    expect(s.state.last).toMatchObject({ changed: 3, unrepaired: 0 });
    expect(s.state.report!.errorCount).toBe(0);
    const W = mesh.geometry.getAttribute("skinWeight").array as Float32Array;
    for (const v of [nanV, zeroV, badV]) expect(W[v * 4] + W[v * 4 + 1] + W[v * 4 + 2] + W[v * 4 + 3]).toBeCloseTo(1, 6);
    s.dispose();
  });
});

describe("switching models during a job", () => {
  it("disposing the session mid-job (another model opened) writes nothing to the old model; the new one works", { timeout: 60000 }, async () => {
    const a = stressMesh({ vertices: 60000, name: "A" });
    const sa = await make(a.root);
    const before = bytesOf(a.mesh);
    const job = sa.run("smooth");
    await new Promise((r) => setTimeout(r, 30));
    sa.dispose(); // the studio does this when the user picks another model
    await job;
    await new Promise((r) => setTimeout(r, 100)); // nothing arrives late
    expect(bytesOf(a.mesh)).toBe(before);
    expect(sa.history.canUndo()).toBe(false);

    const b = stressMesh({ vertices: 20000, name: "B" });
    const sb = await make(b.root);
    await sb.run("limit", { ...DEFAULT_PARAMS, limit: 2 });
    expect(sb.state.error).toBeNull();
    expect(sb.state.canUndo).toBe(true);
    sb.dispose();
  });
});

describe("several meshes and shared geometry, with repeats and a cancel", () => {
  it("each op is one step over all selected meshes; the shared geometry is written once; cancel touches none", { timeout: 60000 }, async () => {
    const m1 = messy(24, 12, "Body");
    const m2 = messy(20, 10, "Shirt");
    const twin = messy(24, 12, "BodyTwin");
    twin.geometry.dispose();
    twin.geometry = m1.geometry; // shares m1's geometry
    const s = await make(modelOf(m1, m2, twin));
    expect(s.state.meshes.find((x) => x.name === "BodyTwin")!.sharedWith).toBeTruthy();
    for (const kind of [...KINDS, ...KINDS]) {
      const steps = s.history.info().undo.length;
      await s.run(kind, { ...DEFAULT_PARAMS, limit: 2 });
      expect(s.state.error, kind).toBeNull();
      expect(s.history.info().undo.length - steps).toBeLessThanOrEqual(1);
      const last = (s.history as unknown as { past: { meshes: { key: { name: string } }[] }[] }).past.at(-1);
      if (last && s.history.info().undo.length > steps) expect(last.meshes.map((d) => d.key.name)).not.toContain("BodyTwin"); // Body + Shirt, never the twin
    }
    const before = [bytesOf(m1), bytesOf(m2)];
    const p = s.run("smooth");
    s.cancel();
    await p;
    expect([bytesOf(m1), bytesOf(m2)]).toEqual(before);
    while (s.state.canUndo) await s.undo();
    s.dispose();
  });
});

describe("fast whole-array helpers keep Object.is semantics", () => {
  const nanA = new Float32Array(new Uint32Array([0x7fc00000]).buffer)[0];
  const nanB = new Float32Array(new Uint32Array([0x7fc00001]).buffer)[0]; // another NaN payload
  it("NaN payloads are equal, +0 and −0 differ, unaligned and Float64 arrays work", () => {
    const a = new Float32Array([1, nanA, 0, 3, 4, 5, 6, 7]);
    const b = new Float32Array([1, nanB, -0, 3, 4, 5, 6, 8]);
    const mark = new Uint8Array(2);
    expect(markDifferences(a, b, 4, mark)).toBe(2);
    expect(Array.from(mark)).toEqual([1, 1]); // vertex 0 (−0), vertex 1 (8)
    expect(firstDifference(a, b)).toBe(2);
    expect(firstDifference(new Float32Array([nanA]), new Float32Array([nanB]))).toBe(-1);
    // Unaligned Uint8 (byteOffset 1) and Float64 take the element path / half words.
    const buf = new Uint8Array(17);
    const u = new Uint8Array(buf.buffer, 1, 16);
    u.set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
    const v = u.slice();
    v[13] = 0;
    expect(firstDifference(u, v)).toBe(13);
    const d1 = new Float64Array([1, 2, 3, 4, 5, 6, 7, 8]);
    const d2 = d1.slice();
    d2[6] = -0.5;
    expect(firstDifference(d1, d2)).toBe(6);
    const m2 = new Uint8Array(2);
    expect(markDifferences(d1, d2, 4, m2)).toBe(1);
    expect(Array.from(m2)).toEqual([0, 1]);
  });

  it("copyVertices / sameVertices: every array type, aligned or not, with index lists", () => {
    for (const T of [Uint8Array, Uint16Array, Uint32Array, Float32Array] as const) {
      const src = new T(16).map((_, i) => i + 1);
      const dst = new T(16);
      copyVertices(dst, [3, 0], src, [1, 2], 2);
      expect(Array.from(dst.subarray(12, 16))).toEqual([5, 6, 7, 8]);
      expect(Array.from(dst.subarray(0, 4))).toEqual([9, 10, 11, 12]);
      expect(sameVertices(dst, [3, 0], src, [1, 2], 2)).toBe(true);
      dst[0] = 0;
      expect(sameVertices(dst, [3, 0], src, [1, 2], 2)).toBe(false);
    }
    const raw = new Uint8Array(17);
    const odd = new Uint8Array(raw.buffer, 1, 16);
    copyVertices(odd, null, new Uint8Array(16).fill(9), null, 4);
    expect(Array.from(odd)).toEqual(new Array(16).fill(9));
    expect(sameVertices(new Float32Array([nanA, 0, 0, 0]), null, new Float32Array([nanB, 0, 0, 0]), null, 1)).toBe(true);
    expect(sameVertices(new Float32Array([0, 0, 0, 0]), null, new Float32Array([-0, 0, 0, 0]), null, 1)).toBe(false);
  });

  it("history on unaligned skin arrays (Uint8 at an odd offset): apply / undo / redo / restore are exact", () => {
    const mesh = messy(10, 6);
    const n = 60;
    const raw = new Uint8Array(n * 4 + 1);
    const idx = new Uint8Array(raw.buffer, 1, n * 4); // not on a 4-byte boundary
    idx.set(mesh.geometry.getAttribute("skinIndex").array as ArrayLike<number>);
    mesh.geometry.setAttribute("skinIndex", new BufferAttribute(idx, 4));
    const [item] = collectSkinnedMeshes(modelOf(mesh));
    const h = new WeightHistory();
    const base = bytesOf(mesh);
    const ops: JobOp[] = [{ kind: "repair", steps: ["removeInvalid", "normalize"] }, { kind: "repair", steps: ["limit"], options: { limit: 1 } }];
    return (async () => {
      const runner = new WeightJobRunner({ createWorker: inProcessWorker });
      const after: number[] = [];
      for (const op of ops) {
        const r = await runRepairJob(h, runner, "op", [item], op);
        expect(r.status).toBe("done");
        after.push(bytesOf(mesh));
      }
      h.undo();
      expect(bytesOf(mesh)).toBe(after[0]);
      h.redo();
      expect(bytesOf(mesh)).toBe(after[1]);
      h.restoreOriginal();
      expect(bytesOf(mesh)).toBe(base);
      runner.dispose();
    })();
  });
});
