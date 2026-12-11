/**
 * Stress run for the weight tools: npm run stress
 * (STRESS_SIZES=100000,500000 npm run stress for other sizes).
 *
 * For each size it times every step of a real WeightRepairSession (jobs run
 * through the in-thread worker fallback, so the longest event-loop block also
 * counts the main-thread work around the job: copying, checking, applying),
 * checks that a cancelled job leaves weights and history untouched, and
 * prints a table (STRESS_OUT=file.json also writes the numbers to a file).
 */
import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_PARAMS, type RepairKind, WeightRepairSession } from "../session";
import { stressMesh } from "./mesh";

const SIZES = (process.env.STRESS_SIZES ?? "100000,500000,1000000,2000000").split(",").map(Number);

/** Longest gap between event-loop turns while `f` runs (≈ the longest main-thread block). */
async function measure<T>(f: () => Promise<T> | T): Promise<{ ms: number; block: number; value: T }> {
  let last = performance.now();
  let block = 0;
  const timer = setInterval(() => {
    const now = performance.now();
    block = Math.max(block, now - last);
    last = now;
  }, 1);
  const t0 = performance.now();
  last = t0;
  const value = await f();
  const ms = performance.now() - t0;
  block = Math.max(block, performance.now() - last);
  clearInterval(timer);
  return { ms, block, value };
}

/** FNV-1a over the live skin attributes (to prove a cancelled job wrote nothing). */
function skinHash(mesh: { geometry: { getAttribute(n: string): { array: ArrayLike<number> } } }) {
  let h = 2166136261;
  for (const name of ["skinIndex", "skinWeight"]) {
    const a = mesh.geometry.getAttribute(name).array;
    const bytes = new Uint8Array((a as unknown as ArrayBufferView).buffer, (a as unknown as ArrayBufferView).byteOffset, (a as unknown as ArrayBufferView).byteLength);
    for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 16777619);
  }
  return h >>> 0;
}

const mb = (b: number) => Math.round(b / 1048576);
const gc = () => (globalThis as { gc?: () => void }).gc?.();

interface Row { size: number; step: string; ms: number; block: number; note?: string }
const rows: Row[] = [];
const memory: Record<string, Record<string, number>> = {};
// The run keys memory by the requested size; rows carry the real vertex count.

describe("weight repair stress", () => {
  for (const size of SIZES) {
    it(`${size.toLocaleString("en")} vertices`, { timeout: 30 * 60_000 }, async () => {
      gc();
      const mem0 = process.memoryUsage();
      const refs: WeakRef<object>[] = [];
      const memOpenWork = await runSize(size, refs);
      // Everything the session made must be collectable once it is disposed and dropped.
      for (let i = 0; i < 3; i++) {
        gc();
        await new Promise((r) => setTimeout(r, 50));
      }
      const memEnd = process.memoryUsage();
      const alive = refs.filter((r) => r.deref() !== undefined).length;
      expect(alive).toBe(0);
      memory[size] = {
        "before (MB)": mb(mem0.heapUsed + mem0.arrayBuffers),
        "session open (MB)": mb(memOpenWork[0].heapUsed + memOpenWork[0].arrayBuffers),
        "after the work (MB)": mb(memOpenWork[1].heapUsed + memOpenWork[1].arrayBuffers),
        "after dispose + gc (MB)": mb(memEnd.heapUsed + memEnd.arrayBuffers),
        "objects still alive": alive,
      };
    });
  }

  async function runSize(size: number, refs: WeakRef<object>[]): Promise<[NodeJS.MemoryUsage, NodeJS.MemoryUsage]> {
    {
      const { root, mesh, vertices } = stressMesh({ vertices: size });
      const add = (step: string, r: { ms: number; block: number }, note?: string) => rows.push({ size: vertices, step, ms: Math.round(r.ms), block: Math.round(r.block), note });

      const created = await measure(() => WeightRepairSession.create(root, { recipe: "own:" }));
      const s = created.value;
      refs.push(new WeakRef(s), new WeakRef(mesh), new WeakRef(mesh.geometry), new WeakRef(s.history));
      add("open (copy base + validate)", created, `${((s.state.report?.totalVertices ?? 0) - (s.state.report?.validVertices ?? 0)).toLocaleString("en")} invalid`);
      expect(s.state.report).toBeTruthy();
      const memOpen = process.memoryUsage();

      // Cancel during every operation: weights and history must stay as they were.
      const kinds: RepairKind[] = ["removeInvalid", "normalize", "limit", "zero", "smooth", "mirror"];
      for (const kind of kinds) {
        const before = skinHash(mesh), steps = s.history.info().undo.length;
        const r = await measure(async () => {
          const p = s.run(kind, { ...DEFAULT_PARAMS, limit: 2 });
          await new Promise((res) => setTimeout(res, 30));
          const t = performance.now();
          s.cancel();
          await p;
          return performance.now() - t;
        });
        add(`cancel ${kind}`, { ms: r.value, block: r.block }, s.state.last?.label.includes("cancelled") ? "cancelled" : "finished before cancel");
        if (s.state.last?.label.includes("cancelled")) {
          expect(skinHash(mesh)).toBe(before);
          expect(s.history.info().undo.length).toBe(steps);
        }
      }
      // Undo anything that finished before its cancel, so the runs below start from the base.
      while (s.state.canUndo) await s.undo();

      for (const kind of kinds) {
        const steps = s.history.info().undo.length;
        const r = await measure(() => s.run(kind, { ...DEFAULT_PARAMS, limit: 2 }));
        expect(s.state.error).toBeNull();
        expect(s.history.info().undo.length).toBe(steps + (s.state.last!.changed ? 1 : 0));
        add(kind, r, `${s.state.last!.changed.toLocaleString("en")} changed`);
      }
      const afterAll = skinHash(mesh);
      add("undo (one step)", await measure(() => s.undo()));
      add("redo (one step)", await measure(() => s.redo()));
      expect(skinHash(mesh)).toBe(afterAll);

      // Visualization (CPU side: per-vertex data for problems and seams).
      add("viz show (bone weight)", await measure(() => s.showViz(true)));
      add("viz problems", await measure(() => s.setViz({ mode: "problems" })));
      add("viz seams", await measure(() => s.setViz({ mode: "seams" })));
      expect(mesh.material).not.toHaveProperty("name", "original");
      await s.showViz(false);
      expect((mesh.material as { name: string }).name).toBe("original");

      // Save, then open again with the saved repairs.
      const saved = await measure(() => s.buildSave());
      const ref = saved.value!;
      const bytes = (await (await fetch(ref.src)).arrayBuffer()).byteLength;
      add("save (build override)", saved, `${(bytes / 1024).toFixed(0)} KB`);
      s.markSaved(ref);
      const restored = await measure(() => s.restoreOriginal());
      add("restore original", restored);
      const memWork = process.memoryUsage();
      s.dispose();

      const again = stressMesh({ vertices: size });
      const loaded = await measure(() => WeightRepairSession.create(again.root, { recipe: "own:", weightOverride: ref }));
      add("open with saved repairs", loaded, loaded.value.state.persistence);
      expect(loaded.value.state.persistence).toBe("saved");
      expect(skinHash(again.mesh)).toBe(afterAll);
      refs.push(new WeakRef(loaded.value), new WeakRef(again.mesh));
      loaded.value.dispose();
      URL.revokeObjectURL(ref.src);
      return [memOpen, memWork];
    }
  }

  it("report", () => {
    console.table(rows);
    console.table(memory);
    if (process.env.STRESS_OUT) writeFileSync(process.env.STRESS_OUT, JSON.stringify({ rows, memory }, null, 1));
  });
});
