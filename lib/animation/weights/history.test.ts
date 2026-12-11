import { describe, expect, it } from "vitest";
import { BufferAttribute, InterleavedBuffer, InterleavedBufferAttribute, type SkinnedMesh } from "three";
import { HistoryConflict, WeightHistory } from "./history";
import { extractSkin, repairSkin, type RepairResult } from "./repair";
import { smoothSkin } from "./smooth";
import { mirrorSkin, restPositions } from "./mirror";
import { buildTopology } from "./topology";
import { collectSkinnedMeshes } from "./validate";
import { gridMesh, modelOf } from "./fixtures";
import type { SkinData } from "./types";

// ---------- helpers ----------

/** Exact bytes of a mesh's skin arrays (regular or interleaved). */
function bytesOf(mesh: SkinnedMesh) {
  const out: number[][] = [];
  for (const name of ["skinIndex", "skinWeight"]) {
    const a = mesh.geometry.getAttribute(name) as BufferAttribute & { isInterleavedBufferAttribute?: boolean; data?: { array: ArrayBufferView } };
    const arr = (a.isInterleavedBufferAttribute ? a.data!.array : a.array) as ArrayBufferView;
    out.push(Array.from(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength)));
  }
  return JSON.stringify(out);
}

function keyOf(mesh: SkinnedMesh) {
  const root = mesh.parent?.parent ?? modelOf(mesh);
  return collectSkinnedMeshes(root).find((x) => x.mesh === mesh)!.key;
}

/** Prepare a repair from the mesh's current state and record it. */
function run(h: WeightHistory, label: string, mesh: SkinnedMesh, fn: (d: SkinData) => RepairResult) {
  return h.apply(label, [{ mesh, result: fn(extractSkin(mesh, keyOf(mesh))) }]);
}

/** A 6 × 3 grid centered on x = 0 with every kind of problem, bones Hips / arm.L / arm.R. */
function messy(W: typeof Float32Array | typeof Uint16Array | typeof Uint8Array = Float32Array) {
  const cols = 6, rows = 3, n = cols * rows;
  const max = W === Float32Array ? 1 : W === Uint16Array ? 65535 : 255;
  const q = (x: number) => (W === Float32Array ? x : Math.floor(x * max)); // integers only rounded
  const w = new W(n * 4);
  const idx = new Uint16Array(n * 4);
  for (let v = 0; v < n; v++) {
    const c = v % cols;
    idx.set([c >= 3 ? 1 : 2, 0, 0, 0], v * 4);
    w.set([q(0.7), q(0.2), 0, 0], v * 4); // sum 0.9: needs normalize
  }
  if (W === Float32Array) w[5 * 4] = NaN;
  w.set([0, 0, 0, 0], 7 * 4); // zero vertex
  idx.set([1, 2, 0, 0], 9 * 4);
  w.set([q(0.25), q(0.25), q(0.25), q(0.25)], 10 * 4); // bone 0 twice: a duplicate for Remove Invalid
  idx.set([1, 2, 0, 0], 10 * 4);
  const mesh = gridMesh({ cols, rows, bones: 3, weights: w, index: idx });
  mesh.geometry.translate(-(cols - 1) / 2, 0, 0);
  mesh.skeleton.bones.forEach((b, i) => (b.name = ["Hips", "arm.L", "arm.R"][i]));
  modelOf(mesh);
  return mesh;
}

/** All six repairs, in order, each as its own history step. Returns the bytes after each. */
function sixSteps(h: WeightHistory, mesh: SkinnedMesh) {
  const topo = buildTopology(mesh.geometry);
  const states = [bytesOf(mesh)];
  const ops: [string, (d: SkinData) => RepairResult][] = [
    ["Remove invalid", (d) => repairSkin(d, ["removeInvalid"], null)],
    ["Normalize", (d) => repairSkin(d, ["normalize"], null)],
    ["Limit 2", (d) => repairSkin(d, ["limit"], null, { limit: 2 })],
    ["Zero weights", (d) => repairSkin(d, ["zeroFromNeighbours"], topo)],
    ["Smooth", (d) => smoothSkin(d, topo, { strength: 0.4, iterations: 2 })],
    ["Mirror", (d) => mirrorSkin(d, restPositions(mesh.geometry), ["Hips", "arm.L", "arm.R"])],
  ];
  for (const [label, fn] of ops) {
    const step = run(h, label, mesh, fn);
    expect(step, label).not.toBeNull();
    states.push(bytesOf(mesh));
  }
  return states;
}

// ---------- tests ----------

describe("undo / redo of every repair", () => {
  for (const W of [Float32Array, Uint16Array, Uint8Array] as const)
    it(`${W.name}: six steps, then undo all and redo all, exact bytes at every state`, () => {
      const mesh = messy(W);
      const h = new WeightHistory();
      const states = sixSteps(h, mesh);
      expect(new Set(states).size).toBe(7); // every step changed something
      expect(h.info().undo.map((s) => s.label)).toEqual(["Remove invalid", "Normalize", "Limit 2", "Zero weights", "Smooth", "Mirror"]);
      for (let i = 6; i > 0; i--) {
        expect(bytesOf(mesh)).toBe(states[i]);
        h.undo();
      }
      expect(bytesOf(mesh)).toBe(states[0]);
      expect(h.undo()).toBeNull();
      for (let i = 1; i <= 6; i++) {
        h.redo();
        expect(bytesOf(mesh)).toBe(states[i]);
      }
      expect(h.redo()).toBeNull();
    });

  it("deterministic: 10 undo / redo cycles give the same bytes", () => {
    const mesh = messy();
    const h = new WeightHistory();
    const states = sixSteps(h, mesh);
    for (let c = 0; c < 10; c++) {
      for (let i = 0; i < 3; i++) h.undo();
      expect(bytesOf(mesh)).toBe(states[3]);
      for (let i = 0; i < 3; i++) h.redo();
      expect(bytesOf(mesh)).toBe(states[6]);
    }
  });

  it("a new step after undo clears the redo list", () => {
    const mesh = messy();
    const h = new WeightHistory();
    sixSteps(h, mesh);
    h.undo();
    h.undo();
    expect(h.canRedo()).toBe(true);
    run(h, "Normalize again", mesh, (d) => repairSkin(d, ["limit"], null, { limit: 1 }));
    expect(h.canRedo()).toBe(false);
    expect(h.info().undo.map((s) => s.label).at(-1)).toBe("Normalize again");
  });

  it("a step that changes nothing is not recorded", () => {
    const mesh = messy();
    const h = new WeightHistory();
    run(h, "Remove invalid", mesh, (d) => repairSkin(d, ["removeInvalid"], null));
    const n = h.info().undo.length;
    expect(run(h, "Remove invalid again", mesh, (d) => repairSkin(d, ["removeInvalid"], null))).toBeNull();
    expect(h.info().undo.length).toBe(n);
  });

  it("several meshes in one step undo and redo together", () => {
    const a = messy();
    const b = messy(Uint16Array);
    b.name = "B";
    const root = modelOf(a, b);
    const list = collectSkinnedMeshes(root);
    const h = new WeightHistory();
    const s0 = [bytesOf(a), bytesOf(b)];
    h.apply("Normalize all", list.map(({ mesh, key }) => ({ mesh, result: repairSkin(extractSkin(mesh, key), ["removeInvalid", "normalize"], null) })));
    const s1 = [bytesOf(a), bytesOf(b)];
    expect(s1).not.toEqual(s0);
    expect(h.info().undo[0].vertices).toBeGreaterThan(18);
    h.undo();
    expect([bytesOf(a), bytesOf(b)]).toEqual(s0);
    h.redo();
    expect([bytesOf(a), bytesOf(b)]).toEqual(s1);
  });
});

describe("restore original", () => {
  it("restores the exact original bytes after many steps, and can itself be undone", () => {
    const mesh = messy();
    const h = new WeightHistory();
    const states = sixSteps(h, mesh);
    h.restoreOriginal();
    expect(bytesOf(mesh)).toBe(states[0]);
    expect(h.info().undo.at(-1)!.label).toBe("Restore original");
    h.undo();
    expect(bytesOf(mesh)).toBe(states[6]);
  });

  it("still exact after the oldest steps were evicted by the limits", () => {
    const mesh = messy();
    const h = new WeightHistory({ maxSteps: 2 });
    const states = sixSteps(h, mesh);
    expect(h.info().undo.length).toBe(2);
    h.restoreOriginal();
    expect(bytesOf(mesh)).toBe(states[0]);
  });

  it("restores NaN and invalid indices exactly (original data, not a repaired guess)", () => {
    const mesh = messy();
    const w = mesh.geometry.attributes.skinWeight.array as Float32Array;
    expect(Number.isNaN(w[20])).toBe(true);
    const h = new WeightHistory();
    sixSteps(h, mesh);
    expect(Number.isNaN(w[20])).toBe(false);
    h.restoreOriginal();
    expect(Number.isNaN(w[20])).toBe(true);
  });

  it("with nothing recorded it does nothing", () => {
    expect(new WeightHistory().restoreOriginal()).toBeNull();
  });
});

describe("formats and identity", () => {
  it("keeps array objects, types, normalized flags, itemSize and geometry", () => {
    const mesh = messy(Uint8Array);
    const g = mesh.geometry;
    const sw = g.attributes.skinWeight as BufferAttribute;
    const si = g.attributes.skinIndex as BufferAttribute;
    const ids = [g, sw, si, sw.array, si.array];
    const h = new WeightHistory();
    sixSteps(h, mesh);
    h.undo();
    h.redo();
    h.restoreOriginal();
    h.undo();
    expect([mesh.geometry, mesh.geometry.attributes.skinWeight, mesh.geometry.attributes.skinIndex, sw.array, si.array]).toEqual(ids);
    expect(sw.array).toBeInstanceOf(Uint8Array);
    expect(sw.normalized).toBe(true);
    expect(si.normalized).toBe(false);
    expect(sw.itemSize).toBe(4);
  });

  it("interleaved attributes: undo / redo / restore through stride and offset", () => {
    const mesh = gridMesh({ cols: 3, rows: 1 });
    const data = new Float32Array([0, 1, 0, 0, 0.3, 0.3, 0, 0, /**/ 2, 0, 0, 0, 0.5, 0, 0, 0, /**/ 0, 0, 0, 0, 1, 0, 0, 0]);
    const orig = data.slice();
    const buf = new InterleavedBuffer(data, 8);
    mesh.geometry.setAttribute("skinIndex", new InterleavedBufferAttribute(buf, 4, 0));
    mesh.geometry.setAttribute("skinWeight", new InterleavedBufferAttribute(buf, 4, 4));
    modelOf(mesh);
    const h = new WeightHistory();
    run(h, "Normalize", mesh, (d) => repairSkin(d, ["normalize"], null));
    const after = data.slice();
    expect(Array.from(after)).not.toEqual(Array.from(orig));
    h.undo();
    expect(Array.from(data)).toEqual(Array.from(orig));
    h.redo();
    expect(Array.from(data)).toEqual(Array.from(after));
    h.restoreOriginal();
    expect(Array.from(data)).toEqual(Array.from(orig));
    expect((mesh.geometry.attributes.skinWeight as InterleavedBufferAttribute).data).toBe(buf);
  });
});

describe("memory", () => {
  it("a step stores only the changed vertices", () => {
    const n = 100 * 100;
    const w = new Float32Array(n * 4);
    for (let v = 0; v < n; v++) w[v * 4] = 1;
    w[5 * 4] = 0.5; // one vertex to normalize
    const mesh = gridMesh({ cols: 100, rows: 100, weights: w });
    modelOf(mesh);
    const h = new WeightHistory();
    const step = run(h, "Normalize", mesh, (d) => repairSkin(d, ["normalize"], null))!;
    expect(step.meshes[0].verts.length).toBe(1);
    // 4 (vertex id) + 2 × 4 × 2 (Uint16 index before/after) + 2 × 4 × 4 (Float32 weight before/after)
    expect(step.bytes).toBe(4 + 16 + 32);
    // The original is kept once, in full.
    expect(h.info().originalBytes).toBe(n * 4 * 2 + n * 4 * 4);
  });

  it("maxSteps drops the oldest steps", () => {
    const mesh = messy();
    const h = new WeightHistory({ maxSteps: 3 });
    sixSteps(h, mesh);
    expect(h.info().undo.map((s) => s.label)).toEqual(["Zero weights", "Smooth", "Mirror"]);
    h.undo();
    h.undo();
    h.undo();
    expect(h.undo()).toBeNull();
  });

  it("maxBytes drops the oldest steps; setLimits applies at once", () => {
    const mesh = messy();
    const h = new WeightHistory();
    sixSteps(h, mesh);
    const all = h.info();
    const lastTwo = all.undo.slice(-2);
    const sizes = (h as unknown as { past: { bytes: number }[] }).past.map((s) => s.bytes);
    h.setLimits({ maxBytes: sizes.at(-1)! + sizes.at(-2)! });
    expect(h.info().undo.map((s) => s.label)).toEqual(lastTwo.map((s) => s.label));
    expect(h.bytes()).toBeLessThanOrEqual(h.maxBytes);
  });

  it("a step bigger than maxBytes is applied but clears the history (no broken chain), Restore Original still works", () => {
    const mesh = messy();
    const h = new WeightHistory({ maxBytes: 10 });
    const s0 = bytesOf(mesh);
    run(h, "Normalize", mesh, (d) => repairSkin(d, ["removeInvalid", "normalize"], null));
    expect(h.lastStepDropped).toBe(true);
    expect(h.canUndo()).toBe(false);
    expect(bytesOf(mesh)).not.toBe(s0);
    h.restoreOriginal();
    expect(bytesOf(mesh)).toBe(s0);
  });
});

describe("failures keep the history consistent", () => {
  it("a stale repair (mesh changed after it was prepared) is refused: no write, no step", () => {
    const mesh = messy();
    const h = new WeightHistory();
    run(h, "Remove invalid", mesh, (d) => repairSkin(d, ["removeInvalid"], null));
    const result = repairSkin(extractSkin(mesh, keyOf(mesh)), ["normalize"], null);
    (mesh.geometry.attributes.skinWeight.array as Float32Array)[0] = 0.123; // painted meanwhile
    const before = bytesOf(mesh);
    const info = h.info();
    expect(() => h.apply("Normalize", [{ mesh, result }])).toThrow(HistoryConflict);
    expect(bytesOf(mesh)).toBe(before);
    expect(h.info()).toEqual(info);
  });

  it("a write that fails in apply leaves mesh and history as they were", () => {
    const mesh = messy();
    const h = new WeightHistory();
    run(h, "Remove invalid", mesh, (d) => repairSkin(d, ["removeInvalid"], null));
    const result = repairSkin(extractSkin(mesh, keyOf(mesh)), ["normalize"], null);
    const before = bytesOf(mesh);
    const info = h.info();
    const attr = mesh.geometry.attributes.skinWeight as BufferAttribute;
    Object.defineProperty(attr, "needsUpdate", { configurable: true, set() { throw new Error("GPU lost"); } });
    expect(() => h.apply("Normalize", [{ mesh, result }])).toThrow(/GPU lost/);
    delete (attr as unknown as Record<string, unknown>).needsUpdate;
    expect(bytesOf(mesh)).toBe(before);
    expect(h.info()).toEqual(info);
    // The history still works afterwards.
    h.undo();
    h.redo();
    expect(bytesOf(mesh)).toBe(before);
  });

  it("an undo whose write fails rolls back and stays undoable", () => {
    const mesh = messy();
    const h = new WeightHistory();
    const states = sixSteps(h, mesh);
    const attr = mesh.geometry.attributes.skinIndex as BufferAttribute;
    Object.defineProperty(attr, "needsUpdate", { configurable: true, set() { throw new Error("GPU lost"); } });
    expect(() => h.undo()).toThrow(/GPU lost/);
    expect(bytesOf(mesh)).toBe(states[6]);
    expect(h.info().undo.length).toBe(6);
    delete (attr as unknown as Record<string, unknown>).needsUpdate;
    h.undo();
    expect(bytesOf(mesh)).toBe(states[5]);
  });
});

describe("external changes", () => {
  it("painting outside the history blocks undo, redo, apply and restore — nothing written", () => {
    const mesh = messy();
    const h = new WeightHistory();
    sixSteps(h, mesh);
    h.undo();
    (mesh.geometry.attributes.skinWeight.array as Float32Array)[3 * 4 + 1] += 0.01; // a brush dab elsewhere
    const painted = bytesOf(mesh);
    const info = h.info();
    for (const op of [() => h.undo(), () => h.redo(), () => h.restoreOriginal(), () => run(h, "Smooth", mesh, (d) => smoothSkin(d, buildTopology(mesh.geometry)))]) {
      let err: unknown;
      try {
        op();
      } catch (e) {
        err = e;
      }
      expect(err).toBeInstanceOf(HistoryConflict);
      expect((err as HistoryConflict).meshes).toEqual(["Armature/Body"]);
      expect((err as Error).message).toMatch(/changed outside the weight history/);
    }
    expect(bytesOf(mesh)).toBe(painted);
    expect(h.info()).toEqual(info);
  });

  it("acceptExternalChanges clears undo / redo but keeps the original; forced restore overwrites the paint and is undoable", () => {
    const mesh = messy();
    const h = new WeightHistory();
    const states = sixSteps(h, mesh);
    (mesh.geometry.attributes.skinWeight.array as Float32Array)[0] = 0.5;
    const painted = bytesOf(mesh);
    h.restoreOriginal({ force: true });
    expect(bytesOf(mesh)).toBe(states[0]);
    h.undo(); // back to the painted state
    expect(bytesOf(mesh)).toBe(painted);
    // The paint (vertex 0) sits on a vertex the Mirror step changed: undoing Mirror now would
    // overwrite the paint with Mirror's "before" — refused, nothing written.
    expect(() => h.undo()).toThrow(/not what this step left/);
    expect(bytesOf(mesh)).toBe(painted);
    expect(h.info().undo.at(-1)!.label).toBe("Mirror");

    const h2 = new WeightHistory();
    const m2 = messy();
    const st2 = sixSteps(h2, m2);
    (m2.geometry.attributes.skinWeight.array as Float32Array)[0] = 0.5;
    h2.acceptExternalChanges();
    expect(h2.canUndo()).toBe(false);
    run(h2, "Normalize", m2, (d) => repairSkin(d, ["normalize"], null));
    expect(h2.canUndo()).toBe(true);
    h2.restoreOriginal();
    expect(bytesOf(m2)).toBe(st2[0]);
  });

  it("a replaced attribute, array or geometry is detected, even with a forced restore", () => {
    for (const replace of ["attribute", "array", "geometry"] as const) {
      const mesh = messy();
      const h = new WeightHistory();
      sixSteps(h, mesh);
      const g = mesh.geometry;
      const sw = g.attributes.skinWeight as BufferAttribute;
      if (replace === "attribute") g.setAttribute("skinWeight", new BufferAttribute((sw.array as Float32Array).slice(), 4));
      if (replace === "array") sw.array = (sw.array as Float32Array).slice();
      if (replace === "geometry") mesh.geometry = g.clone();
      expect(() => h.undo(), replace).toThrow(/replaced/);
      expect(() => h.restoreOriginal({ force: true }), replace).toThrow(/replaced/);
    }
  });

  it("forget() drops a removed mesh's steps without breaking the others", () => {
    const a = messy();
    const b = messy();
    b.name = "B";
    modelOf(a, b);
    const h = new WeightHistory();
    run(h, "A1", a, (d) => repairSkin(d, ["removeInvalid"], null));
    run(h, "B1", b, (d) => repairSkin(d, ["removeInvalid"], null));
    run(h, "A2", a, (d) => repairSkin(d, ["normalize"], null));
    h.forget(b);
    expect(h.info().undo.map((s) => s.label)).toEqual(["A2"]);
    h.undo();
    expect(h.info().meshes).toBe(1);
  });
});

describe("subscriptions", () => {
  it("listeners hear every change and can unsubscribe", () => {
    const mesh = messy();
    const h = new WeightHistory();
    let calls = 0;
    const off = h.subscribe(() => calls++);
    sixSteps(h, mesh);
    h.undo();
    h.redo();
    expect(calls).toBe(8);
    off();
    h.undo();
    expect(calls).toBe(8);
  });
});

describe("large mesh", () => {
  it("90,000 vertices: apply + undo + redo + restore in a few seconds", () => {
    const n = 300 * 300;
    const w = new Float32Array(n * 4);
    const idx = new Uint16Array(n * 4);
    for (let v = 0; v < n; v++) {
      w.set([0.6, 0.3, 0, 0], v * 4);
      idx.set([0, 1, 0, 0], v * 4);
    }
    const mesh = gridMesh({ cols: 300, rows: 300, weights: w, index: idx });
    modelOf(mesh);
    const s0 = bytesOf(mesh);
    const h = new WeightHistory();
    const t0 = performance.now();
    run(h, "Normalize", mesh, (d) => repairSkin(d, ["normalize"], null));
    const s1 = bytesOf(mesh);
    h.undo();
    h.redo();
    h.restoreOriginal();
    const ms = performance.now() - t0;
    expect(bytesOf(mesh)).toBe(s0);
    h.undo();
    expect(bytesOf(mesh)).toBe(s1);
    expect(ms).toBeLessThan(8000);
  });
});
