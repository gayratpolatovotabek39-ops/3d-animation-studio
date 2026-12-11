import { describe, expect, it } from "vitest";
import {
  Bone,
  BoxGeometry,
  BufferAttribute,
  Matrix4,
  MeshBasicMaterial,
  REVISION,
  Skeleton,
  SkinnedMesh,
  Vector3,
} from "three";
import {
  FLOAT32_SUM_TOL,
  indexLayoutProblem,
  layoutOf,
  normalize4,
  quantize4,
  readWeights,
  storedSum,
  writeWeights,
  weightLayoutProblem,
} from "./numeric";
import type { SkinLayout } from "./types";

const F32: SkinLayout = { kind: "f32", normalized: false, itemSize: 4 };
const U16: SkinLayout = { kind: "u16", normalized: true, itemSize: 4 };
const U8: SkinLayout = { kind: "u8", normalized: true, itemSize: 4 };

/** Deterministic PRNG (mulberry32), so failures are reproducible. */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Random vertex weights summing to 1: 1–4 influences, some tiny, some exact ties. */
function randomWeights(r: () => number, out: Float64Array) {
  const n = 1 + Math.floor(r() * 4);
  out.fill(0);
  const mode = r();
  for (let k = 0; k < n; k++) out[k] = mode < 0.1 ? 1 : mode < 0.2 ? r() * 1e-6 + 1e-9 : r();
  if (!normalize4(out)) out.set([1, 0, 0, 0]);
  // Shuffle slots so the empty ones are not always at the end.
  for (let k = 3; k > 0; k--) {
    const j = Math.floor(r() * (k + 1));
    const t = out[k];
    out[k] = out[j];
    out[j] = t;
  }
  return out;
}

describe("three.js version", () => {
  it("is r187 (the version these rules were checked against)", () => {
    expect(REVISION).toBe("187");
  });
});

describe("layout rules", () => {
  it("accepts Float32 weights and normalized Uint8 / Uint16 weights", () => {
    expect(weightLayoutProblem(F32)).toBeNull();
    expect(weightLayoutProblem(U16)).toBeNull();
    expect(weightLayoutProblem(U8)).toBeNull();
  });
  it("rejects integer weights that are not normalized, normalized floats, wrong itemSize and other types", () => {
    expect(weightLayoutProblem({ kind: "u16", normalized: false, itemSize: 4 })).toMatch(/not marked normalized/);
    expect(weightLayoutProblem({ kind: "u8", normalized: false, itemSize: 4 })).toMatch(/not marked normalized/);
    expect(weightLayoutProblem({ kind: "f32", normalized: true, itemSize: 4 })).toMatch(/Float32 marked normalized/);
    expect(weightLayoutProblem({ kind: "f32", normalized: false, itemSize: 3 })).toMatch(/itemSize/);
    expect(weightLayoutProblem({ kind: "i16", normalized: true, itemSize: 4 })).toMatch(/unsupported/);
  });
  it("rejects a normalized skinIndex, accepts plain unsigned / Float32 indices", () => {
    expect(indexLayoutProblem({ kind: "u16", normalized: true, itemSize: 4 })).toMatch(/skinIndex marked normalized/);
    for (const kind of ["u8", "u16", "u32", "f32"] as const) expect(indexLayoutProblem({ kind, normalized: false, itemSize: 4 })).toBeNull();
    expect(indexLayoutProblem({ kind: "i8", normalized: false, itemSize: 4 })).toMatch(/unsupported/);
  });
  it("reads the layout from a BufferAttribute", () => {
    expect(layoutOf(new BufferAttribute(new Uint16Array(8), 4, true))).toEqual(U16);
    expect(layoutOf({ array: [0, 0, 0, 1], normalized: false, itemSize: 4 })).toBeNull();
  });
});

describe("normalize4 (Float64)", () => {
  it("scales to sum 1", () => {
    const w = new Float64Array([2, 1, 1, 0]);
    expect(normalize4(w)).toBe(true);
    expect(Array.from(w)).toEqual([0.5, 0.25, 0.25, 0]);
  });
  it("refuses NaN, Infinity, negatives and zero sums without touching the values", () => {
    for (const bad of [
      [NaN, 1, 0, 0],
      [Infinity, 0, 0, 0],
      [-0.5, 1, 0, 0],
      [0, 0, 0, 0],
    ]) {
      const w = new Float64Array(bad);
      expect(normalize4(w)).toBe(false);
      expect(Array.from(w)).toEqual(Array.from(new Float64Array(bad)));
    }
  });
});

describe("largest-remainder rounding", () => {
  it("gives exact integer sums (Uint16: 65535, Uint8: 255) over 1,000,000 random vertices", () => {
    const r = rng(42);
    const w = new Float64Array(4);
    const q16 = new Int32Array(4);
    const q8 = new Int32Array(4);
    let bad = 0;
    for (let i = 0; i < 1_000_000; i++) {
      randomWeights(r, w);
      quantize4(w, 65535, q16);
      quantize4(w, 255, q8);
      const s16 = q16[0] + q16[1] + q16[2] + q16[3];
      const s8 = q8[0] + q8[1] + q8[2] + q8[3];
      for (let k = 0; k < 4; k++) {
        // In range, zero stays zero, each slot within one step of the true value.
        if (q16[k] < 0 || q16[k] > 65535 || q8[k] < 0 || q8[k] > 255) bad++;
        if (w[k] === 0 && (q16[k] !== 0 || q8[k] !== 0)) bad++;
        if (Math.abs(q16[k] / 65535 - w[k]) >= 1 / 65535 || Math.abs(q8[k] / 255 - w[k]) >= 1 / 255) bad++;
      }
      if (s16 !== 65535 || s8 !== 255) bad++;
    }
    expect(bad).toBe(0);
  });

  it("handles the hard cases: thirds, quarters, a single bone, and ties", () => {
    const q = new Int32Array(4);
    quantize4(new Float64Array([1 / 3, 1 / 3, 1 / 3, 0]), 255, q);
    expect(q[0] + q[1] + q[2] + q[3]).toBe(255);
    expect(q[3]).toBe(0);
    quantize4(new Float64Array([0.25, 0.25, 0.25, 0.25]), 65535, q);
    expect(Array.from(q).reduce((a, b) => a + b)).toBe(65535);
    quantize4(new Float64Array([0, 0, 1, 0]), 65535, q);
    expect(Array.from(q)).toEqual([0, 0, 65535, 0]);
    // Equal remainders: the larger weight wins, then the lower slot.
    quantize4(new Float64Array([0.5, 0.25, 0.125, 0.125]), 255, q);
    expect(Array.from(q).reduce((a, b) => a + b)).toBe(255);
  });

  it("is deterministic", () => {
    const a = new Int32Array(4);
    const b = new Int32Array(4);
    const w = new Float64Array([0.4, 0.3, 0.2, 0.1]);
    quantize4(w, 65535, a);
    quantize4(w, 65535, b);
    expect(Array.from(a)).toEqual(Array.from(b));
  });
});

describe("writeWeights / readWeights round trips", () => {
  const N = 200_000;

  it("Float32: sums within FLOAT32_SUM_TOL, each slot within Float32 precision", () => {
    const r = rng(7);
    const arr = new Float32Array(N * 4);
    const w = new Float64Array(4);
    const back = new Float64Array(4);
    let worstSum = 0;
    let worstSlot = 0;
    for (let v = 0; v < N; v++) {
      randomWeights(r, w);
      writeWeights(arr, F32, v, w);
      readWeights(arr, F32, v, back);
      worstSum = Math.max(worstSum, Math.abs(back[0] + back[1] + back[2] + back[3] - 1));
      for (let k = 0; k < 4; k++) worstSlot = Math.max(worstSlot, Math.abs(back[k] - w[k]));
    }
    expect(worstSum).toBeLessThanOrEqual(FLOAT32_SUM_TOL);
    expect(worstSlot).toBeLessThanOrEqual(1.2e-7);
  });

  it("Float32 → Uint16 → Float32: each slot within 1/65535, integer sum exact", () => {
    const r = rng(9);
    const f = new Float32Array(N * 4);
    const u = new Uint16Array(N * 4);
    const w = new Float64Array(4);
    const a = new Float64Array(4);
    const b = new Float64Array(4);
    let worst = 0;
    for (let v = 0; v < N; v++) {
      writeWeights(f, F32, v, randomWeights(r, w));
      readWeights(f, F32, v, a);
      normalize4(a);
      writeWeights(u, U16, v, a);
      expect(u[v * 4] + u[v * 4 + 1] + u[v * 4 + 2] + u[v * 4 + 3]).toBe(65535);
      readWeights(u, U16, v, b);
      for (let k = 0; k < 4; k++) worst = Math.max(worst, Math.abs(b[k] - a[k]));
    }
    expect(worst).toBeLessThan(1 / 65535);
    // Per-slot rounding never moves a weight by a full step: about 1/131070 on average.
  });

  it("Uint8 normalized: exact sum 255", () => {
    const r = rng(11);
    const u = new Uint8Array(1000 * 4);
    const w = new Float64Array(4);
    for (let v = 0; v < 1000; v++) {
      writeWeights(u, U8, v, randomWeights(r, w));
      expect(u[v * 4] + u[v * 4 + 1] + u[v * 4 + 2] + u[v * 4 + 3]).toBe(255);
      expect(Math.abs(storedSum(u, U8, v) - 1)).toBeLessThan(1e-12);
    }
  });

  it("refuses to write into a layout that can't hold weights (no guessing)", () => {
    expect(() => writeWeights(new Uint16Array(4), { kind: "u16", normalized: false, itemSize: 4 }, 0, new Float64Array([1, 0, 0, 0]))).toThrow(
      /not marked normalized/,
    );
    expect(() => writeWeights(new Int16Array(4), { kind: "i16", normalized: true, itemSize: 4 }, 0, new Float64Array([1, 0, 0, 0]))).toThrow();
  });
});

describe("three.js 0.187 compatibility", () => {
  it("BufferAttribute.getComponent reads normalized Uint16 / Uint8 exactly as readWeights does", () => {
    const r = rng(3);
    const w = new Float64Array(4);
    const mine = new Float64Array(4);
    for (const [Arr, layout] of [
      [Uint16Array, U16],
      [Uint8Array, U8],
      [Float32Array, F32],
    ] as const) {
      const attr = new BufferAttribute(new Arr(100 * 4), 4, layout.normalized);
      for (let v = 0; v < 100; v++) {
        writeWeights(attr.array, layout, v, randomWeights(r, w));
        readWeights(attr.array, layout, v, mine);
        for (let k = 0; k < 4; k++) expect(attr.getComponent(v, k)).toBe(mine[k]);
      }
    }
  });

  it("writing keeps the attribute's array object, element type, normalized flag and itemSize", () => {
    for (const attr of [
      new BufferAttribute(new Uint16Array(16), 4, true),
      new BufferAttribute(new Uint8Array(16), 4, true),
      new BufferAttribute(new Float32Array(16), 4, false),
    ]) {
      const arr = attr.array;
      const layout = layoutOf(attr)!;
      writeWeights(attr.array, layout, 2, new Float64Array([0.7, 0.2, 0.1, 0]));
      expect(attr.array).toBe(arr);
      expect(attr.array.constructor).toBe(arr.constructor);
      expect(layoutOf(attr)).toEqual(layout);
    }
  });

  it("three's own normalizeSkinWeights() does NOT give exact Uint16 sums (why we round ourselves)", () => {
    // Four equal influences: three rounds each slot on its own, round(0.25 * 65535) = 16384, sum 65536.
    const geo = new BoxGeometry(1, 1, 1);
    const n = geo.attributes.position.count;
    const w = new Uint16Array(n * 4).fill(1);
    geo.setAttribute("skinWeight", new BufferAttribute(w, 4, true));
    geo.setAttribute("skinIndex", new BufferAttribute(new Uint16Array(n * 4), 4));
    new SkinnedMesh(geo, new MeshBasicMaterial()).normalizeSkinWeights();
    expect(w[0] + w[1] + w[2] + w[3]).toBe(65536);

    const ours = new Uint16Array(4);
    writeWeights(ours, U16, 0, new Float64Array([0.25, 0.25, 0.25, 0.25]));
    expect(ours[0] + ours[1] + ours[2] + ours[3]).toBe(65535);
  });

  it("skinning gives the same vertex position with Float32 and Uint16 weights (within 1e-4 of size)", () => {
    // Two bones, one bent 60°: weights decide where each vertex goes.
    const root = new Bone();
    const child = new Bone();
    child.position.set(0, 1, 0);
    root.add(child);
    const skeleton = new Skeleton([root, child]);

    const r = rng(5);
    const make = (layout: SkinLayout, data: Float64Array[]) => {
      const geo = new BoxGeometry(0.4, 2, 0.4, 2, 8, 2);
      geo.translate(0, 1, 0);
      const n = geo.attributes.position.count;
      const W = layout.kind === "u16" ? new Uint16Array(n * 4) : new Float32Array(n * 4);
      const I = new Uint16Array(n * 4);
      for (let v = 0; v < n; v++) {
        I.set([0, 1, 0, 0], v * 4);
        writeWeights(W, layout, v, data[v]);
      }
      geo.setAttribute("skinIndex", new BufferAttribute(I, 4));
      geo.setAttribute("skinWeight", new BufferAttribute(W, 4, layout.normalized));
      const m = new SkinnedMesh(geo, new MeshBasicMaterial());
      m.add(root);
      m.bind(skeleton, new Matrix4());
      return m;
    };
    const count = new BoxGeometry(0.4, 2, 0.4, 2, 8, 2).attributes.position.count;
    const data = Array.from({ length: count }, () => {
      const t = r();
      return new Float64Array([1 - t, t, 0, 0]);
    });
    const a = make(F32, data);
    const b = make(U16, data);
    child.rotation.z = Math.PI / 3;
    root.updateMatrixWorld(true);
    skeleton.update();

    let worst = 0;
    const pa = new Vector3();
    const pb = new Vector3();
    for (let v = 0; v < count; v++) {
      pa.fromBufferAttribute(a.geometry.attributes.position, v);
      pb.fromBufferAttribute(b.geometry.attributes.position, v);
      a.applyBoneTransform(v, pa);
      b.applyBoneTransform(v, pb);
      worst = Math.max(worst, pa.distanceTo(pb));
    }
    expect(worst).toBeLessThan(1e-4 * 2); // model is 2 units tall
  });
});
