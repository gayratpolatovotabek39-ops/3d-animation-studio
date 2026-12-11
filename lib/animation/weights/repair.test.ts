import { describe, expect, it } from "vitest";
import { BufferAttribute, InterleavedBuffer, InterleavedBufferAttribute, SkinnedMesh, Vector3 } from "three";
import { commitRepairs, extractSkin, repairSkin, restoreSkin, type RepairStep } from "./repair";
import { buildTopology } from "./topology";
import { collectSkinnedMeshes, validateModel } from "./validate";
import { gridMesh, modelOf, rows4, skinSnapshot } from "./fixtures";
import { readWeights } from "./numeric";

const ALL: RepairStep[] = ["removeInvalid", "normalize", "limit", "zeroFromNeighbours"];

/** Prepare a repair of the first skinned mesh under root. */
function prep(mesh: SkinnedMesh, steps: RepairStep[], opts: Parameters<typeof repairSkin>[3] = {}) {
  const root = modelOf(mesh);
  const [{ key }] = collectSkinnedMeshes(root);
  const data = extractSkin(mesh, key);
  const result = repairSkin(data, steps, steps.includes("zeroFromNeighbours") ? buildTopology(mesh.geometry) : null, opts);
  return { root, data, result };
}

const vtx = (arr: ArrayLike<number>, v: number) => Array.from({ length: 4 }, (_, k) => arr[v * 4 + k]);
const near = (a: number[], b: number[], eps = 1e-6) => a.every((x, i) => Math.abs(x - b[i]) <= eps);

describe("normalize", () => {
  it("Float32: scales to sum 1 and keeps the proportions; valid vertices are not touched", () => {
    const w = rows4([[0.6, 0.2, 0, 0], [1, 0, 0, 0], [0.25, 0.25, 0.25, 0.25], [2, 2, 0, 0]], Float32Array);
    const idx = rows4([[0, 1, 0, 0], [2, 0, 0, 0], [0, 1, 2, 3], [1, 2, 0, 0]], Uint16Array);
    const { result } = prep(gridMesh({ cols: 2, rows: 2, weights: w, index: idx }), ["normalize"]);
    expect(Array.from(result.changed)).toEqual([0, 3]);
    expect(near(vtx(result.after.weight, 0), [0.75, 0.25, 0, 0])).toBe(true);
    expect(near(vtx(result.after.weight, 3), [0.5, 0.5, 0, 0])).toBe(true);
    expect(vtx(result.after.index, 3)).toEqual([1, 2, 0, 0]);
    expect(result.unrepaired).toEqual([]);
  });

  it("Uint16 normalized: exact integer sum 65535", () => {
    const w = rows4([[30000, 30000, 0, 0], [65535, 0, 0, 0]], Uint16Array);
    const idx = rows4([[0, 1, 0, 0], [0, 0, 0, 0]], Uint16Array);
    const { result } = prep(gridMesh({ cols: 2, rows: 1, weights: w, index: idx }), ["normalize"]);
    expect(Array.from(result.changed)).toEqual([0]);
    const v0 = vtx(result.after.weight, 0);
    expect(v0[0] + v0[1]).toBe(65535);
    expect(result.after.weight).toBeInstanceOf(Uint16Array);
  });

  it("leaves NaN and zero vertices unchanged and reports them (no guess)", () => {
    const w = rows4([[NaN, 0.5, 0, 0], [0, 0, 0, 0]], Float32Array);
    const { result } = prep(gridMesh({ cols: 2, rows: 1, weights: w, index: rows4([[0, 1, 0, 0], [0, 0, 0, 0]], Uint16Array) }), ["normalize"]);
    expect(result.changed).toHaveLength(0);
    expect(result.unrepaired.map((u) => [u.vertex, u.step])).toEqual([
      [0, "normalize"],
      [1, "normalize"],
    ]);
    expect(Array.from(result.after.weight)).toEqual(Array.from(result.before.weight));
  });
});

describe("a step that fails after starting leaves the vertex as it was", () => {
  it("removeInvalid keeps a weight too small to normalize (zeroEps above minInfluence): vertex unchanged and reported", () => {
    const w = rows4([[5e-4, NaN, 0, 0], [1, 0, 0, 0]], Float32Array);
    const { result } = prep(gridMesh({ cols: 2, rows: 1, weights: w, index: rows4([[1, 2, 0, 0], [0, 0, 0, 0]], Uint16Array) }), ["removeInvalid", "normalize"], {
      tolerances: { minInfluence: 1e-9, zeroEps: 1e-3 },
    });
    expect(result.changed).toHaveLength(0);
    expect(result.unrepaired).toEqual([{ vertex: 0, step: "removeInvalid", reason: "remaining influences are too small to normalize" }]);
    expect(Array.from(new Uint8Array(result.after.weight.buffer))).toEqual(Array.from(new Uint8Array(result.before.weight.buffer)));
  });
});

describe("limit N", () => {
  it("keeps the strongest influences, normalizes them; ties go to the lower bone", () => {
    const w = rows4([[0.1, 0.4, 0.3, 0.2], [0.25, 0.25, 0.25, 0.25], [0.6, 0.4, 0, 0]], Float32Array);
    const idx = rows4([[0, 1, 2, 3], [3, 2, 1, 0], [0, 1, 0, 0]], Uint16Array);
    const { result } = prep(gridMesh({ cols: 3, rows: 1, weights: w, index: idx }), ["limit"], { limit: 2 });
    expect(Array.from(result.changed)).toEqual([0, 1]);
    expect(vtx(result.after.index, 0)).toEqual([1, 2, 0, 0]);
    expect(near(vtx(result.after.weight, 0), [4 / 7, 3 / 7, 0, 0])).toBe(true);
    expect(vtx(result.after.index, 1)).toEqual([0, 1, 0, 0]); // all equal: bones 0 and 1
    expect(near(vtx(result.after.weight, 1), [0.5, 0.5, 0, 0])).toBe(true);
  });

  it("limit 1 on Uint8: the single strongest bone, exactly 255", () => {
    const w = rows4([[100, 80, 50, 25]], Uint8Array);
    const { result } = prep(gridMesh({ cols: 1, rows: 1, weights: w, index: rows4([[3, 1, 2, 0]], Uint8Array) }), ["limit"], { limit: 1 });
    expect(vtx(result.after.weight, 0)).toEqual([255, 0, 0, 0]);
    expect(vtx(result.after.index, 0)).toEqual([3, 0, 0, 0]);
  });

  it("does nothing to vertices within the limit, and refuses invalid ones", () => {
    const w = rows4([[0.5, 0.5, 0, 0], [0.4, 0.3, -0.1, 0.4]], Float32Array);
    const { result } = prep(gridMesh({ cols: 2, rows: 1, weights: w, index: rows4([[0, 1, 0, 0], [0, 1, 2, 3]], Uint16Array) }), ["limit"], { limit: 2 });
    expect(result.changed).toHaveLength(0);
    expect(result.unrepaired).toEqual([expect.objectContaining({ vertex: 1, step: "limit" })]);
  });
});

describe("remove invalid", () => {
  it("drops NaN, Infinity, negative and out-of-range influences, then normalizes the rest", () => {
    const w = rows4([[NaN, 0.5, 0.5, 0], [Infinity, 0.3, 0, 0], [0.8, -0.2, 0.2, 0], [0.5, 0.5, 0, 0]], Float32Array);
    const idx = rows4([[0, 1, 2, 0], [0, 1, 0, 0], [0, 1, 2, 0], [0, 9, 0, 0]], Uint16Array);
    const { result } = prep(gridMesh({ cols: 2, rows: 2, weights: w, index: idx }), ["removeInvalid"]);
    expect(Array.from(result.changed)).toEqual([0, 1, 2, 3]);
    expect(vtx(result.after.index, 0).slice(0, 2)).toEqual([1, 2]);
    expect(near(vtx(result.after.weight, 0), [0.5, 0.5, 0, 0])).toBe(true);
    expect(vtx(result.after.index, 1)[0]).toBe(1);
    expect(near(vtx(result.after.weight, 1), [1, 0, 0, 0])).toBe(true);
    expect(near(vtx(result.after.weight, 2), [0.8, 0.2, 0, 0])).toBe(true);
    expect(vtx(result.after.index, 2).slice(0, 2)).toEqual([0, 2]);
    expect(vtx(result.after.index, 3)).toEqual([0, 0, 0, 0]);
    expect(near(vtx(result.after.weight, 3), [1, 0, 0, 0])).toBe(true);
  });

  it("merges a bone that appears twice, and cleans invalid indices in empty slots", () => {
    const w = rows4([[0.3, 0.3, 0.4, 0], [1, 0, 0, 0]], Float32Array);
    const idx = rows4([[1, 1, 2, 0], [0, 77, 77, 77]], Uint16Array);
    const { result } = prep(gridMesh({ cols: 2, rows: 1, weights: w, index: idx }), ["removeInvalid"]);
    expect(vtx(result.after.index, 0).slice(0, 2)).toEqual([1, 2]);
    expect(near(vtx(result.after.weight, 0), [0.6, 0.4, 0, 0])).toBe(true);
    expect(vtx(result.after.index, 1)).toEqual([0, 0, 0, 0]);
  });

  it("a vertex with no valid influence left is NOT given a bone: unchanged and reported", () => {
    const w = rows4([[NaN, -1, 0, 0], [1, 0, 0, 0]], Float32Array);
    const idx = rows4([[0, 1, 0, 0], [0, 0, 0, 0]], Uint16Array);
    const { result } = prep(gridMesh({ cols: 2, rows: 1, weights: w, index: idx }), ["removeInvalid"]);
    expect(result.changed).toHaveLength(0);
    expect(result.unrepaired).toEqual([{ vertex: 0, step: "removeInvalid", reason: "no valid influence is left: needs neighbour repair or painting" }]);
    expect(Object.is(result.after.weight[0], NaN) || Number.isNaN(result.after.weight[0])).toBe(true);
  });
});

describe("zero-weight repair from neighbours", () => {
  /** 5 × 5 grid; every vertex on bone b(v); `zeros` get all-zero weights. */
  function grid(zeros: number[], bone: (v: number) => number = () => 1, cols = 5, rows = 5) {
    const n = cols * rows;
    const w = new Float32Array(n * 4);
    const idx = new Uint16Array(n * 4);
    for (let v = 0; v < n; v++) {
      idx[v * 4] = bone(v);
      w[v * 4] = zeros.includes(v) ? 0 : 1;
    }
    return gridMesh({ cols, rows, weights: w, index: idx });
  }

  it("a zero vertex surrounded by one bone takes that bone", () => {
    const { result } = prep(grid([12]), ["zeroFromNeighbours"]);
    expect(Array.from(result.changed)).toEqual([12]);
    expect(vtx(result.after.index, 12)[0]).toBe(1);
    expect(vtx(result.after.weight, 12)).toEqual([1, 0, 0, 0]);
  });

  it("between two bones it blends them, closer neighbours counting more", () => {
    // left half bone 1, right half bone 2 (column ≥ 3), center column 2 zero at row 2.
    const { result } = prep(grid([12], (v) => (v % 5 >= 3 ? 2 : 1)), ["zeroFromNeighbours"]);
    const idx = vtx(result.after.index, 12);
    const w = vtx(result.after.weight, 12);
    expect(new Set(idx.slice(0, 2))).toEqual(new Set([1, 2]));
    expect(w[0] + w[1]).toBeCloseTo(1, 6);
    expect(w[2] + w[3]).toBe(0);
  });

  it("an isolated vertex (no edges, no twin) is left unchanged and reported", () => {
    const mesh = grid([0], () => 1, 3, 1);
    mesh.geometry.setIndex([1, 2, 2]); // vertex 0 in no triangle
    const { result } = prep(mesh, ["zeroFromNeighbours"]);
    expect(result.changed).toHaveLength(0);
    expect(result.unrepaired[0]).toMatchObject({ vertex: 0, step: "zeroFromNeighbours" });
    expect(result.unrepaired[0].reason).toMatch(/found 0, need 2/);
  });

  it("too few valid neighbours (minNeighbours) → unchanged", () => {
    // 3 vertices in a row: 0 valid, 1 zero, 2 zero. Vertex 1 sees only 1 valid neighbour within 1 ring.
    const mesh = grid([1, 2], () => 1, 3, 1);
    mesh.geometry.setIndex([0, 1, 2]);
    const { result } = prep(mesh, ["zeroFromNeighbours"], { zero: { maxRings: 1, minNeighbours: 2 } });
    expect(result.changed).toHaveLength(0);
    expect(result.unrepaired.map((u) => u.vertex)).toEqual([1, 2]);
  });

  it("a twin (same position, e.g. a UV seam) with valid weights is used as is", () => {
    const mesh = grid([], () => 1, 2, 1);
    const g = mesh.geometry;
    // Add vertex 2 at the position of vertex 0, in no triangle, with zero weights.
    const pos = new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 0]);
    g.setAttribute("position", new BufferAttribute(pos, 3));
    g.setAttribute("skinWeight", new BufferAttribute(rows4([[0.7, 0.3, 0, 0], [1, 0, 0, 0], [0, 0, 0, 0]], Float32Array), 4));
    g.setAttribute("skinIndex", new BufferAttribute(rows4([[2, 3, 0, 0], [1, 0, 0, 0], [0, 0, 0, 0]], Uint16Array), 4));
    g.setIndex([0, 1, 1]);
    const { result } = prep(mesh, ["zeroFromNeighbours"]);
    expect(vtx(result.after.index, 2).slice(0, 2)).toEqual([2, 3]);
    expect(near(vtx(result.after.weight, 2), [0.7, 0.3, 0, 0])).toBe(true);
  });

  it("repaired vertices are not used as evidence in the same pass (a large hole stays unrepaired in the middle)", () => {
    // 7 × 1 strip; vertices 1..5 zero; maxRings 1 → only 1 and 5 have valid neighbours (one each).
    const mesh = grid([1, 2, 3, 4, 5], () => 1, 7, 1);
    // A plain chain: edges 0-1, 1-2, … 5-6 only (degenerate triangles carry one edge each).
    mesh.geometry.setIndex([0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6]);
    const { result } = prep(mesh, ["zeroFromNeighbours"], { zero: { maxRings: 1, minNeighbours: 1 } });
    expect(Array.from(result.changed)).toEqual([1, 5]);
    expect(result.unrepaired.map((u) => u.vertex)).toEqual([2, 3, 4]);
  });

  it("removeInvalid + zero repair: a vertex with only invalid influences is rebuilt from its neighbours", () => {
    const mesh = grid([], () => 1);
    const w = mesh.geometry.attributes.skinWeight.array as Float32Array;
    w.set([NaN, -1, 0, 0], 12 * 4);
    const { result } = prep(mesh, ["removeInvalid", "zeroFromNeighbours"]);
    expect(Array.from(result.changed)).toEqual([12]);
    expect(result.unrepaired).toEqual([]);
    expect(vtx(result.after.weight, 12)).toEqual([1, 0, 0, 0]);
  });
});

describe("selection", () => {
  it("only selected vertices change; others may still serve as evidence", () => {
    const w = new Float32Array(25 * 4);
    const idx = new Uint16Array(25 * 4);
    for (let v = 0; v < 25; v++) {
      w[v * 4] = v === 12 || v === 6 ? 0 : 1;
      idx[v * 4] = 1;
    }
    const { result } = prep(gridMesh({ cols: 5, rows: 5, weights: w, index: idx }), ["zeroFromNeighbours"], { vertices: [12] });
    expect(Array.from(result.changed)).toEqual([12]);
    expect(vtx(result.after.weight, 6)).toEqual([0, 0, 0, 0]);
  });
});

describe("never invalid, deterministic, pure", () => {
  /** Random corrupt data on a 20 × 20 grid. */
  function messy(seed: number, W: typeof Float32Array | typeof Uint16Array = Float32Array) {
    let s = seed;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const n = 400;
    const w = new W(n * 4);
    const idx = new Uint16Array(n * 4);
    const max = W === Uint16Array ? 65535 : 1;
    for (let v = 0; v < n; v++)
      for (let k = 0; k < 4; k++) {
        const t = r();
        idx[v * 4 + k] = t < 0.05 ? 50 : Math.floor(r() * 6);
        const x = t < 0.1 ? 0 : r();
        w[v * 4 + k] = W === Float32Array ? (t > 0.97 ? NaN : t > 0.94 ? -0.5 : x) : Math.floor(x * max * 0.5);
      }
    for (let v = 0; v < n; v += 7) for (let k = 0; k < 4; k++) w[v * 4 + k] = 0;
    return gridMesh({ cols: 20, rows: 20, bones: 6, weights: w, index: idx });
  }

  for (const [label, W] of [
    ["Float32", Float32Array],
    ["Uint16", Uint16Array],
  ] as const)
    it(`${label}: after all steps every vertex is either fully valid or byte-identical to before`, () => {
      const mesh = messy(11, W);
      const { root, result } = prep(mesh, ALL, { limit: 3 });
      const unrep = new Set(result.unrepaired.map((u) => u.vertex));
      commitRepairs([{ mesh, result }]);
      const rep = validateModel(root);
      for (const i of rep.issues) if (i.vertex !== null && i.severity === "error") expect(unrep.has(i.vertex)).toBe(true);
      for (const v of unrep) {
        expect(vtx(result.after.weight, v)).toEqual(vtx(result.before.weight, v));
        expect(vtx(result.after.index, v)).toEqual(vtx(result.before.index, v));
      }
      expect(result.changed.length).toBeGreaterThan(100);
    });

  it("the same input gives the same bytes", () => {
    const a = prep(messy(5), ALL).result;
    const b = prep(messy(5), ALL).result;
    expect(Array.from(a.after.weight)).toEqual(Array.from(b.after.weight));
    expect(Array.from(a.after.index)).toEqual(Array.from(b.after.index));
    expect(a.unrepaired).toEqual(b.unrepaired);
  });

  it("extract copies, repair does not touch its input or the mesh", () => {
    const mesh = messy(3);
    const root = modelOf(mesh);
    const before = skinSnapshot(root);
    const [{ key }] = collectSkinnedMeshes(root);
    const data = extractSkin(mesh, key);
    expect(data.weight.buffer).not.toBe((mesh.geometry.attributes.skinWeight.array as Float32Array).buffer);
    const copy = Array.from(data.weight);
    repairSkin(data, ALL, buildTopology(mesh.geometry));
    expect(Array.from(data.weight)).toEqual(copy);
    expect(skinSnapshot(root)).toEqual(before);
  });
});

describe("commit", () => {
  it("writes into the same arrays, keeps type / normalized / itemSize, bumps the version", () => {
    for (const W of [Float32Array, Uint16Array, Uint8Array] as const) {
      const max = W === Float32Array ? 1 : W === Uint16Array ? 65535 : 255;
      const q = (x: number) => (W === Float32Array ? x : Math.floor(x * max));
      const w = rows4<Float32Array | Uint16Array | Uint8Array>([[q(0.3), q(0.3), 0, 0], [q(1), 0, 0, 0]], W as new (n: number) => Float32Array | Uint16Array | Uint8Array);
      const mesh = gridMesh({ cols: 2, rows: 1, weights: w, index: rows4([[0, 1, 0, 0], [0, 0, 0, 0]], Uint8Array) });
      const attr = mesh.geometry.attributes.skinWeight as BufferAttribute;
      const arr = attr.array;
      const ver = attr.version;
      const { result } = prep(mesh, ["normalize"]);
      commitRepairs([{ mesh, result }]);
      expect(attr.array).toBe(arr);
      expect(attr.array.constructor).toBe(W);
      expect(attr.normalized).toBe(W !== Float32Array);
      expect(attr.itemSize).toBe(4);
      expect(attr.version).toBe(ver + 1);
      expect(mesh.geometry.attributes.skinIndex.array).toBeInstanceOf(Uint8Array);
      const back = readWeights(attr.array as Float32Array, { kind: W === Float32Array ? "f32" : W === Uint16Array ? "u16" : "u8", normalized: W !== Float32Array, itemSize: 4 }, 0, new Float64Array(4));
      expect(back[0] + back[1]).toBeCloseTo(1, 7);
    }
  });

  it("interleaved attributes are written through stride and offset", () => {
    const mesh = gridMesh({ cols: 2, rows: 1 });
    const data = new Float32Array([0, 1, 0, 0, 0.3, 0.3, 0, 0, 2, 0, 0, 0, 1, 0, 0, 0]);
    const buf = new InterleavedBuffer(data, 8);
    mesh.geometry.setAttribute("skinIndex", new InterleavedBufferAttribute(buf, 4, 0));
    mesh.geometry.setAttribute("skinWeight", new InterleavedBufferAttribute(buf, 4, 4));
    const { result } = prep(mesh, ["normalize"]);
    commitRepairs([{ mesh, result }]);
    expect(Array.from(data.subarray(4, 8))).toEqual([0.5, 0.5, 0, 0]);
    expect(Array.from(data.subarray(0, 4))).toEqual([0, 1, 0, 0]);
    expect(Array.from(data.subarray(8, 16))).toEqual([2, 0, 0, 0, 1, 0, 0, 0]);
    expect(buf.version).toBe(2); // index + weight attributes share the buffer: two updates
  });

  it("refuses (writes nothing) when the mesh changed since the repair was prepared", () => {
    const mesh = gridMesh({ cols: 2, rows: 1, weights: rows4([[0.3, 0.3, 0, 0], [1, 0, 0, 0]], Float32Array), index: rows4([[0, 1, 0, 0], [0, 0, 0, 0]], Uint16Array) });
    const { root, result } = prep(mesh, ["normalize"]);
    (mesh.geometry.attributes.skinWeight.array as Float32Array)[4] = 0.9; // someone painted
    const snap = skinSnapshot(root);
    expect(() => commitRepairs([{ mesh, result }])).toThrow(/changed since the repair was prepared/);
    expect(skinSnapshot(root)).toEqual(snap);
  });

  it("refuses (writes nothing) when the layout changed", () => {
    const mesh = gridMesh({ cols: 2, rows: 1, weights: rows4([[0.3, 0.3, 0, 0], [1, 0, 0, 0]], Float32Array), index: rows4([[0, 1, 0, 0], [0, 0, 0, 0]], Uint16Array) });
    const { root, result } = prep(mesh, ["normalize"]);
    mesh.geometry.setAttribute("skinWeight", new BufferAttribute(rows4([[19660, 19660, 0, 0], [65535, 0, 0, 0]], Uint16Array), 4, true));
    const snap = skinSnapshot(root);
    expect(() => commitRepairs([{ mesh, result }])).toThrow(/layout changed/);
    expect(skinSnapshot(root)).toEqual(snap);
  });

  it("a failure while writing the second mesh puts BOTH meshes back byte-for-byte", () => {
    const mk = (name: string) =>
      gridMesh({ name, cols: 2, rows: 1, weights: rows4([[0.3, 0.3, 0, 0], [0.2, 0, 0, 0]], Float32Array), index: rows4([[0, 1, 0, 0], [2, 0, 0, 0]], Uint16Array) });
    const a = mk("A");
    const b = mk("B");
    const root = modelOf(a, b);
    const list = collectSkinnedMeshes(root);
    const results = list.map(({ mesh, key }) => ({ mesh, result: repairSkin(extractSkin(mesh, key), ["normalize"], null) }));
    expect(results.every((r) => r.result.changed.length === 2)).toBe(true);
    // The second mesh's attribute throws when it is marked for upload (after its values were written).
    const attr = b.geometry.attributes.skinWeight as BufferAttribute;
    let armed = true;
    Object.defineProperty(attr, "needsUpdate", {
      set() {
        if (armed) throw new Error("GPU lost");
      },
    });
    const valuesBefore = [a, b].map((m) => [Array.from(m.geometry.attributes.skinWeight.array), Array.from(m.geometry.attributes.skinIndex.array)]);
    expect(() => commitRepairs(results)).toThrow(/GPU lost/);
    armed = false;
    const valuesAfter = [a, b].map((m) => [Array.from(m.geometry.attributes.skinWeight.array), Array.from(m.geometry.attributes.skinIndex.array)]);
    expect(valuesAfter).toEqual(valuesBefore);
  });

  it("multiple meshes are repaired and committed together; the validator is clean after", () => {
    const a = gridMesh({ name: "A", cols: 2, rows: 1, weights: rows4([[0.3, 0.3, 0, 0], [NaN, 1, 0, 0]], Float32Array), index: rows4([[0, 1, 0, 0], [0, 2, 0, 0]], Uint16Array) });
    const b = gridMesh({ name: "B", cols: 2, rows: 1, weights: rows4([[40000, 0, 0, 0], [65535, 0, 0, 0]], Uint16Array), index: rows4([[3, 0, 0, 0], [0, 0, 0, 0]], Uint16Array) });
    const root = modelOf(a, b);
    expect(validateModel(root).errorCount).toBeGreaterThan(0);
    const items = collectSkinnedMeshes(root).map(({ mesh, key }) => ({ mesh, result: repairSkin(extractSkin(mesh, key), ["removeInvalid", "normalize"], null) }));
    commitRepairs(items);
    const rep = validateModel(root);
    expect(rep.errorCount + rep.warningCount).toBe(0);
  });

  it("restoreSkin puts the backup back byte-for-byte", () => {
    const mesh = gridMesh({ cols: 2, rows: 1, weights: rows4([[0.3, 0.3, 0, 0], [0.2, 0, 0, 0]], Float32Array), index: rows4([[0, 1, 0, 0], [2, 0, 0, 0]], Uint16Array) });
    const { result } = prep(mesh, ["normalize"]);
    const orig = Array.from(new Uint8Array((mesh.geometry.attributes.skinWeight.array as Float32Array).buffer));
    commitRepairs([{ mesh, result }]);
    expect(Array.from(new Uint8Array((mesh.geometry.attributes.skinWeight.array as Float32Array).buffer))).not.toEqual(orig);
    restoreSkin(mesh, result.before);
    expect(Array.from(new Uint8Array((mesh.geometry.attributes.skinWeight.array as Float32Array).buffer))).toEqual(orig);
  });

  it("repaired meshes skin to finite positions in three.js", () => {
    const mesh = gridMesh({ cols: 3, rows: 3, weights: rows4(Array.from({ length: 9 }, (_, v) => (v === 4 ? [0, 0, 0, 0] : [0.5, 0.5, 0, 0])), Float32Array), index: rows4(Array.from({ length: 9 }, () => [0, 1, 0, 0]), Uint16Array) });
    const { result } = prep(mesh, ALL);
    commitRepairs([{ mesh, result }]);
    mesh.skeleton.bones[1].rotation.z = 1;
    mesh.skeleton.bones[0].updateMatrixWorld(true);
    mesh.skeleton.update();
    for (let v = 0; v < 9; v++) {
      const p = new Vector3().fromBufferAttribute(mesh.geometry.attributes.position, v);
      mesh.applyBoneTransform(v, p);
      expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
    }
  });
});

describe("large mesh", () => {
  it("300 × 300 grid (90,000 vertices): all steps + commit in a few seconds", () => {
    const n = 90_000;
    const w = new Float32Array(n * 4);
    const idx = new Uint16Array(n * 4);
    for (let v = 0; v < n; v++) {
      w.set([0.5, 0.3, 0.15, 0.1], v * 4);
      idx.set([v % 8, (v + 1) % 8, (v + 2) % 8, (v + 3) % 8], v * 4);
      if (v % 997 === 0) w.set([0, 0, 0, 0], v * 4);
      if (v % 1009 === 0) w[v * 4] = NaN;
    }
    const mesh = gridMesh({ cols: 300, rows: 300, bones: 8, weights: w, index: idx });
    const t0 = performance.now();
    const { result } = prep(mesh, ALL, { limit: 3 });
    commitRepairs([{ mesh, result }]);
    const ms = performance.now() - t0;
    expect(result.unrepaired).toEqual([]);
    expect(result.changed.length).toBe(n);
    expect(ms).toBeLessThan(8000);
  });
});
