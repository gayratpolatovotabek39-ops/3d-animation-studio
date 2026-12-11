import { describe, expect, it } from "vitest";
import { BufferAttribute, type SkinnedMesh } from "three";
import { WeightJobRunner, inProcessWorker, type WorkerLike } from "./runner";
import type { SeamRunner } from "./runner";
import { WeightVisualizer } from "./visualize";
import { seamStrengthSteps } from "./seams";
import { buildTopology } from "./topology";
import { extractSkin } from "./repair";
import { collectSkinnedMeshes } from "./validate";
import { drain } from "./progress";
import { gridMesh, modelOf } from "./fixtures";

/** A grid with blends, zero, NaN and out-of-range bones, plus a duplicated seam column. */
function mesh(cols = 40, rows = 30, seed = 7) {
  const n = cols * rows;
  let s = seed;
  const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const w = new Float32Array(n * 4);
  const idx = new Uint16Array(n * 4);
  for (let v = 0; v < n; v++) {
    idx.set([Math.floor(r() * 4), Math.floor(r() * 4), Math.floor(r() * 4), 0], v * 4);
    const a = r(), b = r() * (1 - a);
    w.set([a, b, 1 - a - b, 0], v * 4);
    if (v % 17 === 0) w.set([0, 0, 0, 0], v * 4);
    if (v % 23 === 0) w[v * 4 + 1] = NaN;
  }
  const m = gridMesh({ cols, rows, bones: 4, weights: w, index: idx, name: "Body" });
  const [{ key }] = collectSkinnedMeshes(modelOf(m));
  return { mesh: m, items: [{ mesh: m, key }] };
}

/** The reference: the seam strength on this thread. */
const local = (m: SkinnedMesh, key: Parameters<typeof extractSkin>[1]) => drain(seamStrengthSteps(extractSkin(m, key), buildTopology(m.geometry)));

const seamChannel = (viz: WeightVisualizer, m: SkinnedMesh) => {
  const tex = (m.material as unknown as { uniforms?: unknown }) && (viz as unknown as { entries: { mesh: SkinnedMesh; data: Uint8Array }[] }).entries.find((e) => e.mesh === m)!.data;
  const n = m.geometry.getAttribute("position").count;
  return Array.from({ length: n }, (_, v) => tex[v * 4 + 1]);
};

describe("seams in the background worker", () => {
  it("the worker gives exactly the same seam strength as this thread", async () => {
    const { mesh: m, items } = mesh();
    const runner = new WeightJobRunner({ createWorker: () => inProcessWorker() });
    const out = await runner.runSeams(items);
    expect(out.status).toBe("done");
    if (out.status !== "done") return;
    expect(Array.from(out.seams[0])).toEqual(Array.from(local(m, items[0].key)));
    runner.dispose();
  });

  it("the visualizer uses the runner, and its result equals the in-thread one; read-only", async () => {
    const { mesh: m, items } = mesh();
    const before = Array.from((m.geometry.getAttribute("skinWeight") as BufferAttribute).array as Float32Array);
    let calls = 0;
    const runner = new WeightJobRunner({ createWorker: () => inProcessWorker() });
    const counting: SeamRunner = { runSeams: (i, o) => (calls++, runner.runSeams(i, o)) };
    const viz = new WeightVisualizer(items, { seamRunner: counting });
    await viz.show();
    await viz.setOptions({ mode: "seams" });
    expect(calls).toBe(1);
    expect(seamChannel(viz, m)).toEqual(Array.from(local(m, items[0].key)));
    expect(Array.from((m.geometry.getAttribute("skinWeight") as BufferAttribute).array as Float32Array)).toEqual(before);
    viz.dispose();
    runner.dispose();
  });

  it("cancel: an aborted seam job answers cancelled and adds no lock", async () => {
    const { items } = mesh(300, 300);
    const runner = new WeightJobRunner({ createWorker: () => inProcessWorker({ sliceMs: 1 }) });
    const ac = new AbortController();
    const p = runner.runSeams(items, { signal: ac.signal });
    expect(runner.isBusy(items[0].mesh)).toBe(false);
    await new Promise((r) => setTimeout(r, 5));
    ac.abort();
    expect((await p).status).toBe("cancelled");
    // The runner still works afterwards.
    expect((await runner.runSeams(mesh().items)).status).toBe("done");
    runner.dispose();
  });

  it("weights changing while seams compute: the old answer is dropped, the new one shown", async () => {
    const { mesh: m, items } = mesh();
    const runner = new WeightJobRunner({ createWorker: () => inProcessWorker() });
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let first = true;
    const slow: SeamRunner = {
      runSeams: async (i, o) => {
        if (first) {
          first = false;
          const out = await runner.runSeams(i); // computed on the OLD weights, not abortable here
          await gate;
          return out;
        }
        return runner.runSeams(i, o);
      },
    };
    const viz = new WeightVisualizer(items, { seamRunner: slow });
    await viz.show();
    const showing = viz.setOptions({ mode: "seams" });
    await new Promise((r) => setTimeout(r, 20));
    // A repair: every vertex now has one bone → no seams anywhere.
    const w = m.geometry.getAttribute("skinWeight") as BufferAttribute;
    const ix = m.geometry.getAttribute("skinIndex") as BufferAttribute;
    for (let v = 0; v < w.count; v++) {
      w.setXYZW(v, 1, 0, 0, 0);
      ix.setXYZW(v, 1, 0, 0, 0);
    }
    const inval = viz.invalidate();
    release();
    await showing;
    await inval;
    expect(seamChannel(viz, m).every((x) => x === 0)).toBe(true);
    viz.dispose();
    runner.dispose();
  });

  it("a worker that crashes: seams are computed on this thread instead, same values", async () => {
    const { mesh: m, items } = mesh();
    const crashing = (): WorkerLike => {
      const w: WorkerLike = {
        postMessage: () => setTimeout(() => w.onerror?.(new Error("boom")), 0),
        onmessage: null,
        onerror: null,
        terminate: () => {},
      };
      return w;
    };
    const runner = new WeightJobRunner({ createWorker: crashing });
    const viz = new WeightVisualizer(items, { seamRunner: runner });
    await viz.show();
    await viz.setOptions({ mode: "seams" });
    expect(viz.lastSeamError).toMatch(/boom/);
    expect(seamChannel(viz, m)).toEqual(Array.from(local(m, items[0].key)));
    viz.dispose();
    runner.dispose();
  });

  it("a malformed seam answer is refused", async () => {
    const { items } = mesh();
    const liar = (): WorkerLike => {
      const w: WorkerLike = {
        postMessage: (msg) => setTimeout(() => w.onmessage?.({ data: { type: "seamsDone", jobId: (msg as { jobId: number }).jobId, seams: [new Uint8Array(3)] } }), 0),
        onmessage: null,
        onerror: null,
        terminate: () => {},
      };
      return w;
    };
    const runner = new WeightJobRunner({ createWorker: liar });
    const out = await runner.runSeams(items);
    expect(out.status).toBe("error");
    runner.dispose();
  });

  it("dispose while the worker computes seams: stops quietly, original material back", async () => {
    const { mesh: m, items } = mesh(300, 300);
    const original = m.material;
    const runner = new WeightJobRunner({ createWorker: () => inProcessWorker({ sliceMs: 1 }) });
    const viz = new WeightVisualizer(items, { seamRunner: runner });
    await viz.show();
    const p = viz.setOptions({ mode: "seams" });
    await new Promise((r) => setTimeout(r, 5));
    viz.dispose();
    await p;
    expect(m.material).toBe(original);
    runner.dispose();
  });

  it("cancelPrepare: stops the seam job, the previous view stays, progress was reported", async () => {
    const { mesh: m, items } = mesh(300, 300);
    const runner = new WeightJobRunner({ createWorker: () => inProcessWorker({ sliceMs: 1, progressMs: 0 }) });
    const seen: (number | null)[] = [];
    const viz = new WeightVisualizer(items, { seamRunner: runner, onProgress: (p) => seen.push(p) });
    await viz.show();
    await viz.setOptions({ mode: "dominant" });
    const p = viz.setOptions({ mode: "seams" });
    await new Promise((r) => setTimeout(r, 30));
    viz.cancelPrepare();
    await p;
    expect(viz.options.mode).toBe("dominant");
    expect(seen.some((x) => typeof x === "number" && x > 0)).toBe(true);
    expect(seamChannel(viz, m).every((x) => x === 0)).toBe(true);
    // Asking again computes it.
    await viz.setOptions({ mode: "seams" });
    expect(viz.options.mode).toBe("seams");
    viz.dispose();
    runner.dispose();
  });
});
