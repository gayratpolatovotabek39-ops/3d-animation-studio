import { describe, expect, it } from "vitest";
import { BufferAttribute, InterleavedBuffer, InterleavedBufferAttribute, type SkinnedMesh } from "three";
import { WeightJobRunner, inProcessWorker, runRepairJob, type WorkerLike } from "./runner";
import type { FromWorker, JobOp, JobProgress, ToWorker } from "./jobs";
import { WeightHistory } from "./history";
import { commitRepairs, extractSkin, repairSkin } from "./repair";
import { smoothSkin } from "./smooth";
import { mirrorSkin, restPositions } from "./mirror";
import { buildTopology } from "./topology";
import { collectSkinnedMeshes } from "./validate";
import { gridMesh, modelOf } from "./fixtures";

// ---------- helpers ----------

function bytesOf(mesh: SkinnedMesh) {
  const out: number[][] = [];
  for (const name of ["skinIndex", "skinWeight"]) {
    const a = mesh.geometry.getAttribute(name) as BufferAttribute & { isInterleavedBufferAttribute?: boolean; data?: { array: ArrayBufferView } };
    const arr = (a.isInterleavedBufferAttribute ? a.data!.array : a.array) as ArrayBufferView;
    out.push(Array.from(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength)));
  }
  return JSON.stringify(out);
}

/** cols × rows grid centered on x = 0, bones Hips / arm.L / arm.R, with every kind of problem. */
function messy(cols = 12, rows = 6, name = "Body") {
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

/** A big clean-ish mesh (lots of work, all valid) for timing and cancel tests. */
function big(cols: number, rows: number) {
  const n = cols * rows;
  const w = new Float32Array(n * 4);
  const idx = new Uint16Array(n * 4);
  for (let v = 0; v < n; v++) {
    idx.set([v % cols < cols / 2 ? 1 : 2, 0, 0, 0], v * 4);
    w.set([0.6, 0.3, 0, 0], v * 4);
  }
  const mesh = gridMesh({ cols, rows, bones: 3, weights: w, index: idx });
  mesh.geometry.translate(-(cols - 1) / 2, 0, 0);
  mesh.skeleton.bones.forEach((b, i) => (b.name = ["Hips", "arm.L", "arm.R"][i]));
  return mesh;
}

const itemsOf = (...meshes: SkinnedMesh[]) => collectSkinnedMeshes(modelOf(...meshes));

const OPS: [string, JobOp][] = [
  ["Remove invalid", { kind: "repair", steps: ["removeInvalid"] }],
  ["Normalize", { kind: "repair", steps: ["normalize"] }],
  ["Limit 2", { kind: "repair", steps: ["limit"], options: { limit: 2 } }],
  ["Zero weights", { kind: "repair", steps: ["zeroFromNeighbours"] }],
  ["Smooth", { kind: "smooth", options: { strength: 0.4, iterations: 2 } }],
  ["Mirror", { kind: "mirror" }],
];

/** The same op run synchronously on the main thread (reference result). */
function direct(mesh: SkinnedMesh, op: JobOp) {
  const [{ key }] = collectSkinnedMeshes(mesh.parent!.parent!);
  const d = extractSkin(mesh, key);
  if (op.kind === "repair") return repairSkin(d, op.steps, op.steps.includes("zeroFromNeighbours") ? buildTopology(mesh.geometry) : null, op.options);
  if (op.kind === "smooth") return smoothSkin(d, buildTopology(mesh.geometry), op.options);
  return mirrorSkin(d, restPositions(mesh.geometry), mesh.skeleton.bones.map((b) => b.name), op.options);
}

/** A worker that passes messages through a real in-process worker, with hooks to break things. */
function wrappedWorker(h: { toWorker?: (m: ToWorker) => ToWorker | null; fromWorker?: (m: FromWorker) => FromWorker | null; failPost?: boolean } = {}) {
  const inner = inProcessWorker();
  let terminated = false;
  const w: WorkerLike & { terminated: () => boolean } = {
    postMessage(m, t) {
      if (h.failPost) throw new Error("DataCloneError");
      const x = h.toWorker ? h.toWorker(m as ToWorker) : (m as ToWorker);
      if (x) inner.postMessage(x, t);
    },
    onmessage: null,
    onerror: null,
    onmessageerror: null,
    terminate() {
      terminated = true;
      inner.terminate();
    },
    terminated: () => terminated,
  };
  inner.onmessage = (e) => {
    const x = h.fromWorker ? h.fromWorker(e.data as FromWorker) : (e.data as FromWorker);
    if (x) w.onmessage?.({ data: x });
  };
  return w;
}

// ---------- tests ----------

describe("all six operations through the worker protocol", () => {
  for (const [label, op] of OPS)
    it(`${label}: same bytes as the direct computation, nothing written by run()`, async () => {
      const mesh = messy();
      const items = itemsOf(mesh);
      // After the first two, run on a cleaned mesh (only zero vertices left), so every op has work to do.
      if (label !== "Remove invalid" && label !== "Normalize")
        commitRepairs([{ mesh, result: repairSkin(extractSkin(mesh, items[0].key), ["removeInvalid", "normalize"], null) }]);
      const before = bytesOf(mesh);
      const ref = direct(mesh, op);
      const runner = new WeightJobRunner({ createWorker: inProcessWorker });
      const out = await runner.run(label, items, op);
      expect(out.status).toBe("done");
      if (out.status !== "done") return;
      const r = out.results[0].result;
      expect(Array.from(r.after.weight)).toEqual(Array.from(ref.after.weight));
      expect(Array.from(r.after.index)).toEqual(Array.from(ref.after.index));
      expect(Array.from(r.changed)).toEqual(Array.from(ref.changed));
      expect(r.unrepaired).toEqual(ref.unrepaired);
      expect(r.changed.length).toBeGreaterThan(0);
      expect(bytesOf(mesh)).toBe(before); // run() only computes
      runner.dispose();
    });

  it("selected vertices only", async () => {
    const mesh = messy();
    const items = itemsOf(mesh);
    const runner = new WeightJobRunner({ createWorker: inProcessWorker });
    const out = await runner.run("Normalize", items, { kind: "repair", steps: ["normalize"] }, { vertices: { [items[0].key.path]: [1, 2, 3] } });
    expect(out.status === "done" && Array.from(out.results[0].result.changed)).toEqual([1, 2, 3]);
  });
});

describe("progress", () => {
  it("reports operation, phase, mesh, vertices and a rising percentage ending at 100", async () => {
    const a = big(120, 120);
    const b = big(60, 60);
    b.name = "Arm";
    const items = itemsOf(a, b);
    const seen: JobProgress[] = [];
    const runner = new WeightJobRunner({ createWorker: () => inProcessWorker({ progressMs: 0 }) });
    const out = await runner.run("Smooth", items, { kind: "smooth", options: { strength: 0.5, iterations: 3 } }, { onProgress: (p) => seen.push(p) });
    expect(out.status).toBe("done");
    expect(seen.length).toBeGreaterThan(2);
    for (let i = 1; i < seen.length; i++) expect(seen[i].percent).toBeGreaterThanOrEqual(seen[i - 1].percent);
    expect(seen.at(-1)!.percent).toBeCloseTo(100, 6);
    expect(seen.every((p) => p.operation === "Smooth" && p.meshCount === 2)).toBe(true);
    expect(new Set(seen.map((p) => p.mesh))).toEqual(new Set(items.map((x) => x.key.path)));
    const phases = new Set(seen.map((p) => p.phase));
    expect([...phases].some((ph) => ph.startsWith("topology"))).toBe(true);
    expect([...phases].some((ph) => ph.startsWith("smooth"))).toBe(true);
    const mid = seen.find((p) => p.verticesDone > 0 && p.verticesDone < p.verticesTotal);
    expect(mid).toBeDefined();
  });
});

describe("progress never goes backwards", () => {
  for (const [label, op] of OPS)
    it(`${label}`, async () => {
      const mesh = big(90, 90);
      const w = mesh.geometry.attributes.skinWeight.array as Float32Array;
      for (let v = 0; v < 8100; v += 37) w.set([0, 0, 0, 0], v * 4); // work for zero repair
      const seen: number[] = [];
      const runner = new WeightJobRunner({ createWorker: () => inProcessWorker({ progressMs: 0 }) });
      const out = await runner.run(label, itemsOf(mesh), op, { onProgress: (p) => seen.push(p.percent) });
      expect(out.status).toBe("done");
      expect(seen.length).toBeGreaterThan(2);
      for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]);
      expect(seen.at(-1)).toBeCloseTo(100, 6);
    });
});

describe("responsiveness", () => {
  it("the thread stays responsive during a large in-thread job (no gap over 100 ms)", { timeout: 60000 }, async () => {
    const mesh = big(400, 400); // 160,000 vertices
    const items = itemsOf(mesh);
    const runner = new WeightJobRunner({ createWorker: inProcessWorker });
    let last = performance.now();
    let worst = 0;
    const timer = setInterval(() => {
      const now = performance.now();
      worst = Math.max(worst, now - last);
      last = now;
    }, 5);
    const t0 = performance.now();
    const out = await runner.run("Smooth", items, { kind: "smooth", options: { strength: 0.5, iterations: 2 } });
    const ms = performance.now() - t0;
    clearInterval(timer);
    expect(out.status).toBe("done");
    console.info(`[perf] smooth 160k vertices, 2 iterations, in-thread: ${ms.toFixed(0)} ms, longest event-loop gap ${worst.toFixed(1)} ms`);
    expect(worst).toBeLessThan(100);
  });
});

describe("cancellation", () => {
  it("cancel mid-mesh stops early: no write, no history step, history still works", { timeout: 60000 }, async () => {
    const mesh = big(400, 400);
    const items = itemsOf(mesh);
    const h = new WeightHistory();
    const runner = new WeightJobRunner({ createWorker: inProcessWorker });
    // One real step first, so there is history to protect.
    await runRepairJob(h, runner, "Limit 1", items, { kind: "repair", steps: ["limit"], options: { limit: 1 } });
    const info = h.info();
    const before = bytesOf(mesh);
    const ac = new AbortController();
    let progressAtCancel = -1;
    const t0 = performance.now();
    const res = await runRepairJob(h, runner, "Smooth", items, { kind: "smooth", options: { iterations: 20 } }, {
      signal: ac.signal,
      onProgress: (p) => {
        if (p.percent > 5 && progressAtCancel < 0) {
          progressAtCancel = p.percent;
          ac.abort();
        }
      },
    });
    const ms = performance.now() - t0;
    expect(res.status).toBe("cancelled");
    expect(progressAtCancel).toBeLessThan(50);
    expect(bytesOf(mesh)).toBe(before);
    expect(h.info()).toEqual(info);
    expect(runner.isBusy(mesh)).toBe(false);
    console.info(`[perf] cancel acknowledged ${ms.toFixed(0)} ms after start (at ${progressAtCancel.toFixed(1)} %)`);
    // The history and the runner still work.
    h.undo();
    expect(h.canUndo()).toBe(false);
    const again = await runRepairJob(h, runner, "Normalize", items, { kind: "repair", steps: ["normalize"] });
    expect(again.status).toBe("done");
    expect(runner.workersStarted).toBe(1); // cancelled cooperatively: same worker
  });

  it("cancel before start: nothing is sent", async () => {
    const mesh = messy();
    let created = 0;
    const runner = new WeightJobRunner({ createWorker: () => (created++, inProcessWorker()) });
    const ac = new AbortController();
    ac.abort();
    expect(await runner.run("Normalize", itemsOf(mesh), { kind: "repair", steps: ["normalize"] }, { signal: ac.signal })).toEqual({ status: "cancelled" });
    expect(created).toBe(0);
  });

  it("a worker that ignores cancel is terminated after the timeout and replaced next time", { timeout: 60000 }, async () => {
    const mesh = big(400, 400);
    let made: ReturnType<typeof wrappedWorker>[] = [];
    const runner = new WeightJobRunner({
      cancelTimeoutMs: 30,
      createWorker: () => {
        const w = wrappedWorker({ toWorker: (m) => (m.type === "cancel" ? null : m) });
        made.push(w);
        return w;
      },
    });
    const ac = new AbortController();
    const before = bytesOf(mesh);
    const p = runner.run("Smooth", itemsOf(mesh), { kind: "smooth", options: { iterations: 30 } }, { signal: ac.signal, onProgress: () => ac.abort() });
    expect(await p).toEqual({ status: "cancelled" });
    expect(made[0].terminated()).toBe(true);
    expect(bytesOf(mesh)).toBe(before);
    expect(runner.isBusy(mesh)).toBe(false);
    const again = await runner.run("Normalize", itemsOf(mesh), { kind: "repair", steps: ["normalize"] });
    expect(again.status).toBe("done");
    expect(made.length).toBe(2);
    made = [];
  });

  it("an answer that arrives with the cancel still counts as cancelled (no step)", async () => {
    const mesh = messy();
    const h = new WeightHistory();
    const ac = new AbortController();
    const runner = new WeightJobRunner({
      createWorker: () =>
        wrappedWorker({
          fromWorker: (m) => {
            if (m.type === "done") ac.abort(); // cancel lands exactly as the result arrives
            return m;
          },
        }),
    });
    const res = await runRepairJob(h, runner, "Normalize", itemsOf(mesh), { kind: "repair", steps: ["normalize"] }, { signal: ac.signal });
    expect(res.status).toBe("cancelled");
    expect(h.canUndo()).toBe(false);
  });
});

describe("each late-cancel guard on its own", () => {
  it("runner: a result that arrives while cancelling resolves as cancelled", async () => {
    const mesh = messy();
    const ac = new AbortController();
    const runner = new WeightJobRunner({
      createWorker: () =>
        wrappedWorker({
          fromWorker: (m) => {
            if (m.type === "done") ac.abort();
            return m;
          },
        }),
    });
    expect(await runner.run("Normalize", itemsOf(mesh), { kind: "repair", steps: ["normalize"] }, { signal: ac.signal })).toEqual({ status: "cancelled" });
  });

  it("runRepairJob: a cancel after the result but before applying adds no step", async () => {
    const mesh = messy();
    const items = itemsOf(mesh);
    const ac = new AbortController();
    const real = new WeightJobRunner({ createWorker: inProcessWorker });
    const runner = {
      run: async (...a: Parameters<WeightJobRunner["run"]>) => {
        const out = await real.run(a[0], a[1], a[2]);
        ac.abort(); // the user cancels just as the answer comes in
        return out;
      },
    } as unknown as WeightJobRunner;
    const h = new WeightHistory();
    const before = bytesOf(mesh);
    expect((await runRepairJob(h, runner, "Normalize", items, { kind: "repair", steps: ["normalize"] }, { signal: ac.signal })).status).toBe("cancelled");
    expect(h.canUndo()).toBe(false);
    expect(bytesOf(mesh)).toBe(before);
  });
});

describe("worker failures", () => {
  const failing: [string, Parameters<typeof wrappedWorker>[0], RegExp][] = [
    ["worker error event", { fromWorker: () => null }, /worker error/],
    ["post fails (DataCloneError)", { failPost: true }, /could not send the job/],
    ["error message from the job", { toWorker: (m) => (m.type === "run" ? { ...m, op: { kind: "smooth" } as JobOp, meshes: m.meshes.map((x) => ({ ...x, positions: null })) } : m) }, /./],
    [
      "NaN in a changed vertex",
      { fromWorker: (m) => (m.type === "done" ? ((m.results[0].after.weight as Float32Array)[m.results[0].changed[0] * 4] = NaN, m) : m) },
      /not valid after the repair/,
    ],
    ["unlisted change", { fromWorker: (m) => (m.type === "done" ? ((m.results[0].after.weight as Float32Array)[0] = 0.5, (m.results[0].changed = m.results[0].changed.filter((v) => v !== 0)), m) : m) }, /changed but is not listed|not valid/],
    ["wrong array type", { fromWorker: (m) => (m.type === "done" ? ((m.results[0].after.weight = new Float64Array(m.results[0].after.weight) as unknown as Float32Array), m) : m) }, /array types changed/],
    ["wrong length", { fromWorker: (m) => (m.type === "done" ? ((m.results[0].after.index = m.results[0].after.index.slice(4)), m) : m) }, /array lengths changed/],
    ["changed list out of range", { fromWorker: (m) => (m.type === "done" ? ((m.results[0].changed = Uint32Array.from([...m.results[0].changed, 10 ** 6])), m) : m) }, /out of range/],
    ["result for another mesh", { fromWorker: (m) => (m.type === "done" ? ((m.results[0].key = { ...m.results[0].key, path: "Other" }), m) : m) }, /another mesh/],
    ["missing results", { fromWorker: (m) => (m.type === "done" ? { ...m, results: [] } : m) }, /wrong number of results/],
  ];

  for (const [label, hooks, msg] of failing)
    it(`${label}: error, no write, no step, lock released`, async () => {
      const mesh = messy();
      const items = itemsOf(mesh);
      const h = new WeightHistory();
      let w: ReturnType<typeof wrappedWorker> | null = null;
      const runner = new WeightJobRunner({ createWorker: () => (w = wrappedWorker(hooks)) });
      const before = bytesOf(mesh);
      if (label === "worker error event") queueMicrotask(() => w!.onerror?.({ message: "boom" }));
      const res = await runRepairJob(h, runner, "Normalize", items, { kind: "repair", steps: ["removeInvalid", "normalize"] });
      expect(res.status).toBe("error");
      expect(res.status === "error" && res.message).toMatch(msg);
      expect(bytesOf(mesh)).toBe(before);
      expect(h.canUndo()).toBe(false);
      expect(runner.isBusy(mesh)).toBe(false);
    });

  it("a worker that never answers fails after jobTimeoutMs and is replaced", async () => {
    const mesh = messy();
    let made = 0;
    const runner = new WeightJobRunner({ jobTimeoutMs: 40, createWorker: () => (made++, made === 1 ? wrappedWorker({ toWorker: () => null }) : inProcessWorker()) });
    const res = await runner.run("Normalize", itemsOf(mesh), { kind: "repair", steps: ["normalize"] });
    expect(res).toMatchObject({ status: "error", message: expect.stringMatching(/no answer/) });
    expect((await runner.run("Normalize", itemsOf(mesh), { kind: "repair", steps: ["normalize"] })).status).toBe("done");
    expect(made).toBe(2);
  });

  it("a worker that cannot be created falls back to the in-thread runner", async () => {
    const runner = new WeightJobRunner({
      createWorker: () => {
        throw new Error("Workers blocked");
      },
    });
    expect((await runner.run("Normalize", itemsOf(messy()), { kind: "repair", steps: ["normalize"] })).status).toBe("done");
  });

  it("a mesh that can't be read is an error before anything is sent", async () => {
    const mesh = messy();
    mesh.geometry.deleteAttribute("skinWeight");
    const runner = new WeightJobRunner({ createWorker: inProcessWorker });
    const res = await runner.run("Normalize", itemsOf(mesh), { kind: "repair", steps: ["normalize"] });
    expect(res).toMatchObject({ status: "error" });
    expect(runner.isBusy(mesh)).toBe(false);
  });
});

describe("cancel really stops the computation mid-mesh", () => {
  it("after the cancel reaches the worker it sends little more progress and no result", { timeout: 60000 }, async () => {
    const mesh = big(400, 400);
    let cancelSentAt = -1;
    let maxAfter = 0;
    let doneSent = false;
    let last = 0;
    const runner = new WeightJobRunner({
      createWorker: () =>
        wrappedWorker({
          toWorker: (m) => {
            if (m.type === "cancel") cancelSentAt = last;
            return m;
          },
          fromWorker: (m) => {
            if (m.type === "progress") {
              last = m.percent;
              if (cancelSentAt >= 0) maxAfter = Math.max(maxAfter, m.percent);
            }
            if (m.type === "done") doneSent = true;
            return m;
          },
        }),
    });
    const ac = new AbortController();
    const out = await runner.run("Smooth", itemsOf(mesh), { kind: "smooth", options: { iterations: 10 } }, {
      signal: ac.signal,
      onProgress: (p) => p.percent > 3 && ac.abort(),
    });
    expect(out.status).toBe("cancelled");
    expect(doneSent).toBe(false); // stopped before finishing
    expect(maxAfter - cancelSentAt).toBeLessThan(5); // within a slice or two
  });
});

describe("concurrency", () => {
  it("a second job on the same geometry is refused while the first runs; other meshes may run", { timeout: 60000 }, async () => {
    const a = big(200, 200);
    const b = messy(8, 4, "Other");
    modelOf(a);
    modelOf(b);
    const ia = collectSkinnedMeshes(a.parent!.parent!);
    const ib = collectSkinnedMeshes(b.parent!.parent!);
    const runner = new WeightJobRunner({ createWorker: inProcessWorker });
    const first = runner.run("Smooth", ia, { kind: "smooth", options: { iterations: 3 } });
    expect(runner.isBusy(a)).toBe(true);
    const second = await runner.run("Normalize", ia, { kind: "repair", steps: ["normalize"] });
    expect(second).toMatchObject({ status: "error", message: expect.stringMatching(/busy/) });
    const other = await runner.run("Normalize", ib, { kind: "repair", steps: ["removeInvalid", "normalize"] });
    expect(other.status).toBe("done");
    expect((await first).status).toBe("done");
    expect(runner.isBusy(a)).toBe(false);
  });

  it("the same geometry twice in one job is refused", async () => {
    const mesh = messy();
    const items = itemsOf(mesh);
    const runner = new WeightJobRunner({ createWorker: inProcessWorker });
    expect(await runner.run("x", [items[0], items[0]], { kind: "repair", steps: ["normalize"] })).toMatchObject({ status: "error" });
  });

  it("an undo while a job runs makes its result stale: refused, no step, history consistent", { timeout: 60000 }, async () => {
    const mesh = big(200, 200);
    const items = itemsOf(mesh);
    const h = new WeightHistory();
    const runner = new WeightJobRunner({ createWorker: inProcessWorker });
    await runRepairJob(h, runner, "Limit 1", items, { kind: "repair", steps: ["limit"], options: { limit: 1 } });
    const job = runRepairJob(h, runner, "Smooth", items, { kind: "smooth", options: { iterations: 2 } });
    h.undo(); // the mesh changes under the running job
    const undone = bytesOf(mesh);
    const res = await job;
    expect(res.status).toBe("error");
    expect(bytesOf(mesh)).toBe(undone);
    expect(h.info().undo).toEqual([]);
    expect(h.info().redo.map((s) => s.label)).toEqual(["Limit 1"]);
  });
});

describe("history integration", () => {
  it("each completed job is exactly one undoable step; six ops back to the original", async () => {
    const mesh = messy();
    const items = itemsOf(mesh);
    const h = new WeightHistory();
    const runner = new WeightJobRunner({ createWorker: inProcessWorker });
    const states = [bytesOf(mesh)];
    for (const [label, op] of OPS) {
      const res = await runRepairJob(h, runner, label, items, op);
      expect(res.status, label).toBe("done");
      states.push(bytesOf(mesh));
    }
    expect(h.info().undo.map((s) => s.label)).toEqual(OPS.map(([l]) => l));
    for (let i = 6; i > 0; i--) {
      expect(bytesOf(mesh)).toBe(states[i]);
      h.undo();
    }
    expect(bytesOf(mesh)).toBe(states[0]);
    h.redo();
    expect(bytesOf(mesh)).toBe(states[1]);
  });

  it("one job over several meshes is one step", async () => {
    const a = messy(8, 4, "A");
    const b = messy(8, 4, "B");
    const items = itemsOf(a, b);
    const h = new WeightHistory();
    const runner = new WeightJobRunner({ createWorker: inProcessWorker });
    const res = await runRepairJob(h, runner, "Clean", items, { kind: "repair", steps: ["removeInvalid", "normalize"] });
    expect(res.status === "done" && res.step!.meshes.length).toBe(2);
    expect(h.info().undo.length).toBe(1);
  });
});

describe("formats and buffers", () => {
  it("the meshes' own buffers are never transferred (still attached, same objects)", async () => {
    const mesh = messy();
    const items = itemsOf(mesh);
    const g = mesh.geometry;
    const arrays = ["skinIndex", "skinWeight", "position"].map((n) => (g.getAttribute(n) as BufferAttribute).array);
    const runner = new WeightJobRunner({ createWorker: inProcessWorker });
    await runRepairJob(new WeightHistory(), runner, "Smooth", items, { kind: "smooth" });
    ["skinIndex", "skinWeight", "position"].forEach((n, i) => {
      const a = (g.getAttribute(n) as BufferAttribute).array;
      expect(a).toBe(arrays[i]);
      expect(a.byteLength).toBeGreaterThan(0);
    });
  });

  it("Uint8 normalized weights and interleaved attributes come through unchanged in kind", async () => {
    const u8 = messy(6, 3, "U8");
    const f = u8.geometry.attributes.skinWeight.array as Float32Array;
    const q = new Uint8Array(f.length);
    for (let v = 0; v < f.length / 4; v++) q.set([180, 60, 0, 0], v * 4);
    u8.geometry.setAttribute("skinWeight", new BufferAttribute(q, 4, true));

    const il = gridMesh({ name: "IL", cols: 3, rows: 1 });
    const data = new Float32Array([0, 1, 0, 0, 0.3, 0.3, 0, 0, 2, 0, 0, 0, 0.5, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0]);
    const buf = new InterleavedBuffer(data, 8);
    il.geometry.setAttribute("skinIndex", new InterleavedBufferAttribute(buf, 4, 0));
    il.geometry.setAttribute("skinWeight", new InterleavedBufferAttribute(buf, 4, 4));

    const items = itemsOf(u8, il);
    const h = new WeightHistory();
    const runner = new WeightJobRunner({ createWorker: inProcessWorker });
    const res = await runRepairJob(h, runner, "Normalize", items, { kind: "repair", steps: ["normalize"] });
    expect(res.status).toBe("done");
    const sw = u8.geometry.attributes.skinWeight as BufferAttribute;
    expect(sw.array).toBe(q);
    expect(sw.normalized).toBe(true);
    for (let v = 0; v < q.length / 4; v++) expect(q[v * 4] + q[v * 4 + 1] + q[v * 4 + 2] + q[v * 4 + 3]).toBe(255);
    expect((il.geometry.attributes.skinWeight as InterleavedBufferAttribute).data).toBe(buf);
    expect(Array.from(data.subarray(4, 8))).toEqual([0.5, 0.5, 0, 0]);
    h.undo();
    expect(Array.from(data.subarray(4, 8)).map((x) => Math.round(x * 10) / 10)).toEqual([0.3, 0.3, 0, 0]);
  });
});

describe("large mesh timings", () => {
  it("250,000 vertices: remove invalid + normalize + limit, and zero repair, through the runner", { timeout: 120000 }, async () => {
    const mesh = big(500, 500);
    const w = mesh.geometry.attributes.skinWeight.array as Float32Array;
    for (let v = 0; v < 250_000; v += 501) w.set([0, 0, 0, 0], v * 4);
    const items = itemsOf(mesh);
    const h = new WeightHistory();
    const runner = new WeightJobRunner({ createWorker: inProcessWorker });
    let t0 = performance.now();
    const a = await runRepairJob(h, runner, "Clean", items, { kind: "repair", steps: ["removeInvalid", "normalize", "limit"], options: { limit: 2 } });
    const t1 = performance.now() - t0;
    t0 = performance.now();
    const b = await runRepairJob(h, runner, "Zero", items, { kind: "repair", steps: ["zeroFromNeighbours"] });
    const t2 = performance.now() - t0;
    expect(a.status).toBe("done");
    expect(b.status).toBe("done");
    console.info(`[perf] 250k vertices: clean ${t1.toFixed(0)} ms, zero repair (with topology) ${t2.toFixed(0)} ms`);
    expect(t1 + t2).toBeLessThan(20000);
  });
});
