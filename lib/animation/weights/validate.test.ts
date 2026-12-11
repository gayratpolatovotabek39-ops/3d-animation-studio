import { describe, expect, it } from "vitest";
import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  Group,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Matrix4,
  MeshBasicMaterial,
  Object3D,
  Skeleton,
  SkinnedMesh,
} from "three";
import { collectSkinnedMeshes, pathOf, validateModel } from "./validate";
import type { ValidationReport, WeightIssue, WeightIssueKind } from "./types";

// ---------- fixtures ----------

type Arr = Float32Array | Uint16Array | Uint8Array | Uint32Array | Int16Array | number[];

interface MeshSpec {
  name?: string;
  n?: number;
  bones?: number;
  /** Weights per vertex (4 each); default: all on bone 0. */
  weights?: Arr;
  weightNormalized?: boolean;
  index?: Arr;
  indexNormalized?: boolean;
  noIndex?: boolean;
  noWeight?: boolean;
  itemSize?: number;
}

function skeleton(count: number, names?: string[]) {
  const bones = Array.from({ length: count }, (_, i) => {
    const b = new Bone();
    b.name = names?.[i] ?? `bone${i}`;
    b.position.y = i ? 0.5 : 0;
    return b;
  });
  for (let i = 1; i < count; i++) bones[i - 1].add(bones[i]);
  return { bones, skeleton: new Skeleton(bones) };
}

function makeMesh(spec: MeshSpec = {}) {
  const n = spec.n ?? 8;
  const bones = spec.bones ?? 3;
  const geo = new BufferGeometry();
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) pos.set([i % 2, Math.floor(i / 2) * 0.25, 0], i * 3);
  geo.setAttribute("position", new BufferAttribute(pos, 3));
  const size = spec.itemSize ?? 4;
  if (!spec.noWeight) {
    const w = spec.weights ?? (() => {
      const a = new Float32Array(n * size);
      for (let i = 0; i < n; i++) a[i * size] = 1;
      return a;
    })();
    geo.setAttribute("skinWeight", new BufferAttribute(w as Float32Array, size, spec.weightNormalized ?? false));
  }
  if (!spec.noIndex) {
    const idx = spec.index ?? (() => {
      const a = new Uint16Array(n * size);
      for (let i = 0; i < n; i++) a[i * size] = i % bones;
      return a;
    })();
    geo.setAttribute("skinIndex", new BufferAttribute(idx as Uint16Array, size, spec.indexNormalized ?? false));
  }
  const mesh = new SkinnedMesh(geo, new MeshBasicMaterial());
  mesh.name = spec.name ?? "Body";
  const s = skeleton(bones);
  mesh.add(s.bones[0]);
  mesh.bind(s.skeleton, new Matrix4());
  return mesh;
}

/** A model: root → Armature → meshes. */
function model(...meshes: SkinnedMesh[]) {
  const root = new Group();
  root.name = "Model";
  const arm = new Object3D();
  arm.name = "Armature";
  root.add(arm);
  meshes.forEach((m) => arm.add(m));
  return root;
}

/** Weights array from rows of 4. */
const rows = (r: number[][], T: new (n: number) => Float32Array | Uint16Array | Uint8Array = Float32Array) => {
  const a = new T(r.length * 4);
  r.forEach((x, i) => a.set(x, i * 4));
  return a;
};

const kinds = (rep: ValidationReport) => rep.byKind;
const find = (rep: ValidationReport, kind: WeightIssueKind) => rep.issues.filter((i) => i.kind === kind);

// ---------- byte-for-byte guard ----------

/** Every array, flag and matrix the validator could touch, copied. */
function fingerprint(root: Object3D) {
  const out: unknown[] = [];
  root.traverse((o) => {
    out.push(o.matrix.elements.slice(), o.matrixWorld.elements.slice());
    const m = o as SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    for (const [name, a] of Object.entries(m.geometry.attributes)) {
      const at = a as BufferAttribute & InterleavedBufferAttribute;
      const arr = (at.isInterleavedBufferAttribute ? at.data.array : at.array) as ArrayLike<number> & { buffer?: ArrayBuffer; byteOffset?: number; byteLength?: number };
      const bytes = arr.buffer ? new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength).slice() : Array.from(arr);
      out.push(name, arr, bytes, at.isInterleavedBufferAttribute ? at.data.version : at.version, at.normalized, at.itemSize);
    }
    out.push(m.bindMatrix.elements.slice(), m.bindMatrixInverse.elements.slice());
    m.skeleton?.boneInverses?.forEach((b) => out.push(b?.elements.slice()));
  });
  return out;
}

function expectUnchanged(root: Object3D, run: () => void) {
  const before = fingerprint(root);
  run();
  const after = fingerprint(root);
  expect(after.length).toBe(before.length);
  for (let i = 0; i < before.length; i++) {
    const a = before[i];
    const b = after[i];
    if (ArrayBuffer.isView(a) || Array.isArray(a)) expect(Array.from(b as ArrayLike<number>)).toEqual(Array.from(a as ArrayLike<number>));
    else expect(b).toBe(a); // same array object, same version / flags
  }
}

// ---------- tests ----------

describe("valid models", () => {
  it("a normal valid character: no errors, no warnings, every vertex valid", () => {
    const rep = validateModel(model(makeMesh({ name: "Body" }), makeMesh({ name: "Head", n: 12 })));
    expect(rep.errorCount).toBe(0);
    expect(rep.warningCount).toBe(0);
    expect(rep.meshes).toHaveLength(2);
    expect(rep.totalVertices).toBe(20);
    expect(rep.validVertices).toBe(20);
    expect(rep.meshes.every((m) => m.checked && m.boneCount === 3)).toBe(true);
  });

  it("blended weights in normalized Uint16 and Uint8 are valid", () => {
    const u16 = rows([[32768, 32767, 0, 0], [65535, 0, 0, 0], [21845, 21845, 21845, 0], [16384, 16384, 16384, 16383]], Uint16Array);
    const u8 = rows([[128, 127, 0, 0], [255, 0, 0, 0], [85, 85, 85, 0], [64, 64, 64, 63]], Uint8Array);
    const idx = rows([[0, 1, 0, 0], [2, 0, 0, 0], [0, 1, 2, 0], [0, 1, 2, 3]], Uint16Array);
    for (const w of [u16, u8]) {
      const rep = validateModel(model(makeMesh({ n: 4, bones: 4, weights: w, weightNormalized: true, index: idx.slice() })));
      expect(rep.errorCount + rep.warningCount).toBe(0);
    }
  });
});

describe("weight values", () => {
  const base = () => [[1, 0, 0, 0], [0.5, 0.5, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0]];
  const idx = () => rows([[0, 0, 0, 0], [1, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], Uint16Array);

  it("NaN: error with vertex, slot and bone", () => {
    const r = base();
    r[1][1] = NaN;
    const rep = validateModel(model(makeMesh({ n: 4, weights: rows(r), index: idx() })));
    const [i] = find(rep, "nan");
    expect(i).toMatchObject({ vertex: 1, slot: 1, bone: 2, severity: "error", value: "NaN" });
    expect(rep.byKind["bad-sum"]).toBeUndefined(); // no sum check on a vertex with a NaN
    expect(rep.badVertices["Armature/Body"][1]).toBe(2);
  });

  it("Infinity: error (both signs)", () => {
    const r = base();
    r[2][0] = Infinity;
    r[3][0] = -Infinity;
    const rep = validateModel(model(makeMesh({ n: 4, weights: rows(r), index: idx() })));
    expect(find(rep, "infinite").map((i) => [i.vertex, i.value])).toEqual([
      [2, Infinity],
      [3, -Infinity],
    ]);
    expect(find(rep, "infinite").every((i) => i.severity === "error")).toBe(true);
  });

  it("negative weight: error with the value", () => {
    const r = base();
    r[1] = [1.25, -0.25, 0, 0];
    const rep = validateModel(model(makeMesh({ n: 4, weights: rows(r), index: idx() })));
    expect(find(rep, "negative")).toEqual([expect.objectContaining({ vertex: 1, slot: 1, bone: 2, value: -0.25, severity: "error" })]);
  });

  it("zero weights: error, no bone suggested or assigned", () => {
    const r = base();
    r[3] = [0, 0, 0, 0];
    const rep = validateModel(model(makeMesh({ n: 4, weights: rows(r), index: idx() })));
    const [i] = find(rep, "zero-sum");
    expect(i).toMatchObject({ vertex: 3, bone: null, severity: "error", value: 0 });
    expect(i.fix).not.toMatch(/bone \d/);
  });

  it("sums: inside sumEps fine, a little off is a warning, far off is an error", () => {
    const r = base();
    r[0] = [0.9995, 0, 0, 0]; // within 1e-3
    r[1] = [0.5, 0.45, 0, 0]; // 0.95 → warning
    r[2] = [2, 0, 0, 0]; // 2 → error
    const rep = validateModel(model(makeMesh({ n: 4, weights: rows(r), index: idx() })));
    expect(find(rep, "bad-sum").map((i) => [i.vertex, i.severity])).toEqual([
      [1, "warning"],
      [2, "error"],
    ]);
    expect(rep.badVertices["Armature/Body"][1]).toBe(1);
    expect(rep.validVertices).toBe(2);
  });

  it("tolerances are configurable", () => {
    const r = base();
    r[1] = [0.5, 0.45, 0, 0];
    const strict = validateModel(model(makeMesh({ n: 4, weights: rows(r), index: idx() })));
    const loose = validateModel(model(makeMesh({ n: 4, weights: rows(r), index: idx() })), { tolerances: { sumEps: 0.06 } });
    expect(strict.byKind["bad-sum"]).toBe(1);
    expect(loose.byKind["bad-sum"]).toBeUndefined();
    expect(loose.tolerances.sumEps).toBe(0.06);
  });
});

describe("bone indices", () => {
  it("index ≥ bone count with weight: error; without weight: warning", () => {
    const w = rows([[0.5, 0.5, 0, 0], [1, 0, 0, 0]]);
    const idx = rows([[0, 7, 0, 0], [0, 0, 9, 0]], Uint16Array);
    const rep = validateModel(model(makeMesh({ n: 2, weights: w, index: idx })));
    expect(find(rep, "bad-bone-index").map((i) => [i.vertex, i.slot, i.bone, i.severity])).toEqual([
      [0, 1, 7, "error"],
      [1, 2, 9, "warning"],
    ]);
  });

  it("Float32 indices: negative, fractional and NaN are invalid", () => {
    const w = rows([[0.5, 0.5, 0, 0], [0.5, 0.5, 0, 0], [0.5, 0.5, 0, 0]]);
    const idx = rows([[0, -1, 0, 0], [0, 1.5, 0, 0], [0, NaN, 0, 0]]);
    const rep = validateModel(model(makeMesh({ n: 3, weights: w, index: idx })));
    expect(find(rep, "bad-bone-index").map((i) => [i.vertex, i.value, i.severity])).toEqual([
      [0, -1, "error"],
      [1, 1.5, "error"],
      [2, "NaN", "error"],
    ]);
  });

  it("the same bone in two weighted slots: warning", () => {
    const rep = validateModel(model(makeMesh({ n: 1, weights: rows([[0.5, 0.5, 0, 0]]), index: rows([[1, 1, 0, 0]], Uint16Array) })));
    expect(find(rep, "duplicate-bone")).toEqual([expect.objectContaining({ vertex: 0, slot: 1, bone: 1, severity: "warning" })]);
  });

  it("more bones than the index type can address: error", () => {
    const rep = validateModel(model(makeMesh({ n: 2, bones: 300, index: new Uint8Array(8) })));
    expect(find(rep, "bad-format").map((i) => i.value)).toEqual(["300 bones, but u8 indices stop at 255"]);
  });
});

describe("influence count", () => {
  it("extra glTF sets (weights_1) with weight: warning, three.js ignores them", () => {
    const mesh = makeMesh({ n: 2, weights: rows([[0.25, 0.25, 0.25, 0.15], [1, 0, 0, 0]]), index: rows([[0, 1, 2, 0], [0, 0, 0, 0]], Uint16Array) });
    mesh.geometry.setAttribute("weights_1", new BufferAttribute(rows([[0.1, 0, 0, 0], [0, 0, 0, 0]]), 4));
    mesh.geometry.setAttribute("joints_1", new BufferAttribute(rows([[1, 0, 0, 0], [0, 0, 0, 0]], Uint16Array), 4));
    const rep = validateModel(model(mesh));
    expect(find(rep, "too-many-influences")).toEqual([expect.objectContaining({ vertex: 0, severity: "warning", value: "5 influences (1 beyond the 4 three.js reads)" })]);
  });

  it("over a lower configured limit: warning", () => {
    const w = rows([[0.4, 0.3, 0.3, 0], [0.5, 0.5, 0, 0]]);
    const idx = rows([[0, 1, 2, 0], [0, 1, 0, 0]], Uint16Array);
    const rep = validateModel(model(makeMesh({ n: 2, weights: w, index: idx })), { tolerances: { maxInfluences: 2 } });
    expect(find(rep, "too-many-influences").map((i) => [i.vertex, i.value])).toEqual([[0, "3 influences (limit 2)"]]);
  });
});

describe("attributes and layouts", () => {
  it("missing skinIndex / skinWeight: mesh-level errors, vertices not checked", () => {
    const rep = validateModel(model(makeMesh({ name: "A", noIndex: true }), makeMesh({ name: "B", noWeight: true })));
    expect(find(rep, "missing-skinIndex")).toEqual([expect.objectContaining({ vertex: null, severity: "error", mesh: expect.objectContaining({ name: "A" }) })]);
    expect(find(rep, "missing-skinWeight")).toEqual([expect.objectContaining({ vertex: null, severity: "error", mesh: expect.objectContaining({ name: "B" }) })]);
    expect(rep.meshes.map((m) => m.checked)).toEqual([false, false]);
    expect(rep.validVertices).toBe(0);
  });

  it("integer weights not normalized, normalized floats, normalized skinIndex, unsupported types: bad-format errors", () => {
    const cases: [ReturnType<typeof makeMesh>, string][] = [
      [makeMesh({ n: 1, weights: new Uint16Array([65535, 0, 0, 0]), weightNormalized: false }), "skinWeight: Uint16 weights not marked normalized"],
      [makeMesh({ n: 1, weights: new Float32Array([1, 0, 0, 0]), weightNormalized: true }), "skinWeight: Float32 marked normalized"],
      [makeMesh({ n: 1, index: new Uint16Array(4), indexNormalized: true }), "skinIndex: skinIndex marked normalized"],
      [makeMesh({ n: 1, index: new Int16Array(4) }), "skinIndex: unsupported index type i16"],
    ];
    for (const [mesh, msg] of cases) {
      const rep = validateModel(model(mesh));
      expect(find(rep, "bad-format").map((i) => i.value)).toContain(msg);
      expect(find(rep, "bad-format")[0].severity).toBe("error");
    }
  });

  it("itemSize other than 4: bad-format, vertices not checked", () => {
    const rep = validateModel(model(makeMesh({ n: 2, itemSize: 3, weights: new Float32Array([1, 0, 0, 1, 0, 0]), index: new Uint16Array(6) })));
    expect(find(rep, "bad-format").map((i) => i.value)).toEqual(["skinIndex: itemSize 3 (must be 4)", "skinWeight: itemSize 3 (must be 4)"]);
    expect(rep.meshes[0].checked).toBe(false);
  });

  it("attribute counts that differ from position: count-mismatch, unchecked vertices marked", () => {
    const rep = validateModel(model(makeMesh({ n: 4, weights: rows([[1, 0, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0]]) })));
    expect(find(rep, "count-mismatch").map((i) => i.value)).toEqual(["skinWeight has 3 vertices, position has 4"]);
    expect(Array.from(rep.badVertices["Armature/Body"])).toEqual([0, 0, 0, 2]);
  });

  it("malformed data: plain arrays, lengths not a multiple of 4, no position", () => {
    const plain = makeMesh({ n: 1 });
    (plain.geometry.attributes.skinWeight as BufferAttribute).array = [1, 0, 0, 0] as unknown as Float32Array;
    expect(find(validateModel(model(plain)), "malformed").map((i) => i.value)).toEqual([
      "skinWeight: its data is not a typed array (or lives only on the GPU)",
    ]);

    const odd = makeMesh({ n: 2 });
    (odd.geometry.attributes.skinIndex as BufferAttribute).array = new Uint16Array(7);
    expect(find(validateModel(model(odd)), "malformed")[0].value).toMatch(/not a multiple of itemSize 4/);

    const nopos = makeMesh({ n: 2 });
    nopos.geometry.deleteAttribute("position");
    expect(find(validateModel(model(nopos)), "malformed")[0]).toMatchObject({ value: "no position attribute", severity: "error" });
  });

  it("interleaved attributes are read through their stride and offset", () => {
    const mesh = makeMesh({ n: 3 });
    // index (as float) and weight interleaved: [i0..i3, w0..w3] per vertex
    const data = new Float32Array([0, 1, 0, 0, 0.5, 0.5, 0, 0, 2, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, NaN, 0, 0, 0]);
    const buf = new InterleavedBuffer(data, 8);
    mesh.geometry.setAttribute("skinIndex", new InterleavedBufferAttribute(buf, 4, 0));
    mesh.geometry.setAttribute("skinWeight", new InterleavedBufferAttribute(buf, 4, 4));
    const root = model(mesh);
    let rep!: ValidationReport;
    expectUnchanged(root, () => (rep = validateModel(root)));
    expect(rep.issues.map((i) => [i.kind, i.vertex])).toEqual([["nan", 2]]);
    expect(rep.validVertices).toBe(2);
  });
});

describe("skeleton", () => {
  it("bone inverse count, non-finite bind matrices and a singular bindMatrix are errors", () => {
    const a = makeMesh({ name: "A" });
    a.skeleton.boneInverses.pop();
    const b = makeMesh({ name: "B" });
    b.skeleton.boneInverses[1].elements[5] = NaN;
    const c = makeMesh({ name: "C" });
    c.bindMatrix.makeScale(0, 1, 1);
    const rep = validateModel(model(a, b, c));
    expect(find(rep, "bad-skeleton").map((i) => [i.mesh?.name, i.value, i.severity])).toEqual([
      ["A", "2 bind matrices for 3 bones", "error"],
      ["B", "bind matrix of bone 1 is not finite", "error"],
      ["C", "bind matrix cannot be inverted", "error"],
    ]);
  });

  it("a SkinnedMesh never bound: error; every slot's index is out of range (weighted: error, empty: warning)", () => {
    const geo = makeMesh({ n: 2 }).geometry;
    const unbound = new SkinnedMesh(geo, new MeshBasicMaterial());
    unbound.name = "Loose";
    const rep = validateModel(model(unbound));
    expect(find(rep, "bad-skeleton")[0]).toMatchObject({ severity: "error" });
    // 2 vertices × 4 slots, all pointing at bone 0 of a skeleton with no bones.
    const bad = find(rep, "bad-bone-index");
    expect(bad.filter((i) => i.severity === "error").map((i) => [i.vertex, i.slot])).toEqual([
      [0, 0],
      [1, 0],
    ]);
    expect(bad.filter((i) => i.severity === "warning")).toHaveLength(6);
  });

  it("repeated bone names: info, not counted as an error", () => {
    const mesh = makeMesh();
    mesh.skeleton.bones[2].name = "bone1";
    const rep = validateModel(model(mesh));
    expect(find(rep, "bad-skeleton")).toEqual([expect.objectContaining({ severity: "info", value: "repeated bone names: bone1" })]);
    expect(rep.errorCount).toBe(0);
    expect(rep.validVertices).toBe(8);
  });
});

describe("multiple meshes and identity", () => {
  it("names, paths (with sibling index for repeated names), order and counts", () => {
    const a = makeMesh({ name: "Body", n: 4 });
    const b = makeMesh({ name: "Body", n: 6 });
    const c = makeMesh({ name: "", n: 2 });
    const r = rows([[1, 0, 0, 0], [0, 0, 0, 0]]);
    c.geometry.setAttribute("skinWeight", new BufferAttribute(r, 4));
    const root = model(a, b, c);
    const keys = collectSkinnedMeshes(root).map((x) => x.key);
    expect(keys).toEqual([
      { name: "Body", path: "Armature/Body#0", order: 0, vertexCount: 4 },
      { name: "Body", path: "Armature/Body#1", order: 1, vertexCount: 6 },
      { name: "", path: "Armature/<SkinnedMesh>", order: 2, vertexCount: 2 },
    ]);
    const rep = validateModel(root);
    expect(rep.meshes.map((m) => [m.mesh.path, m.vertices, m.validVertices])).toEqual([
      ["Armature/Body#0", 4, 4],
      ["Armature/Body#1", 6, 6],
      ["Armature/<SkinnedMesh>", 2, 1],
    ]);
    expect(find(rep, "zero-sum")[0].mesh).toEqual(keys[2]);
    expect(Object.keys(rep.badVertices)).toEqual(["Armature/Body#0", "Armature/Body#1", "Armature/<SkinnedMesh>"]);
  });

  it("pathOf on the root itself", () => {
    const m = makeMesh({ name: "Solo" });
    expect(pathOf(m, m)).toBe("Solo");
  });

  it("a model with no skinned mesh: one info issue", () => {
    const rep = validateModel(new Group());
    expect(rep.issues).toEqual([expect.objectContaining({ kind: "no-skinned-mesh", severity: "info", mesh: null })]);
    expect(rep.errorCount).toBe(0);
  });
});

describe("report", () => {
  it("every issue carries mesh, vertex, bone, slot, kind, severity, value and a recommended fix", () => {
    const w = rows([[NaN, 0, 0, 0], [0.5, -0.5, 0, 0], [0, 0, 0, 0], [0.5, 0.5, 0, 0]]);
    const idx = rows([[0, 0, 0, 0], [0, 1, 0, 0], [0, 0, 0, 0], [0, 5, 0, 0]], Uint16Array);
    const rep = validateModel(model(makeMesh({ n: 4, weights: w, index: idx })));
    expect(rep.issues.length).toBeGreaterThan(0);
    for (const i of rep.issues as WeightIssue[]) {
      expect(i.mesh?.name).toBe("Body");
      expect(i.mesh?.path).toBe("Armature/Body");
      expect(["error", "warning", "info"]).toContain(i.severity);
      expect(typeof i.fix).toBe("string");
      expect(i.fix.length).toBeGreaterThan(10);
      expect(i).toHaveProperty("value");
      expect(i).toHaveProperty("bone");
      expect(i).toHaveProperty("slot");
    }
    expect(rep.errorCount).toBe(rep.issues.filter((i) => i.severity === "error").length);
  });

  it("the detailed list is capped, counts stay complete", () => {
    const n = 100;
    const w = new Float32Array(n * 4); // all zero → 100 zero-sum errors
    const rep = validateModel(model(makeMesh({ n, weights: w })), { maxIssues: 10 });
    expect(rep.issues).toHaveLength(10);
    expect(rep.truncated).toBe(true);
    expect(kinds(rep)["zero-sum"]).toBe(100);
    expect(rep.errorCount).toBe(100);
  });
});

describe("read-only", () => {
  it("original attributes, arrays, versions, flags and matrices are byte-for-byte unchanged for every fixture", () => {
    const fixtures = [
      model(makeMesh(), makeMesh({ name: "Head" })),
      model(makeMesh({ n: 2, weights: rows([[NaN, Infinity, -1, 0], [0, 0, 0, 0]]), index: rows([[99, 0, 0, 0], [0, 0, 0, 0]], Uint16Array) })),
      model(makeMesh({ n: 2, weights: rows([[40000, 0, 0, 0], [1, 2, 3, 4]], Uint16Array), weightNormalized: true })),
      model(makeMesh({ n: 1, weights: new Uint16Array([65535, 0, 0, 0]), weightNormalized: false })),
      model(makeMesh({ n: 2, index: rows([[0, -1, 0.5, NaN], [0, 0, 0, 0]]) })),
      model(makeMesh({ noIndex: true }), makeMesh({ noWeight: true })),
    ];
    const extra = makeMesh({ n: 1 });
    extra.geometry.setAttribute("weights_1", new BufferAttribute(new Float32Array([0.2, 0, 0, 0]), 4));
    fixtures.push(model(extra));
    for (const root of fixtures) expectUnchanged(root, () => validateModel(root));
  });

  it("the byte-for-byte guard itself catches a change", () => {
    const root = model(makeMesh());
    expect(() => expectUnchanged(root, () => ((root.children[0].children[0] as SkinnedMesh).geometry.attributes.skinWeight.array[0] = 0.5))).toThrow();
    const root2 = model(makeMesh());
    expect(() => expectUnchanged(root2, () => ((root2.children[0].children[0] as SkinnedMesh).geometry.attributes.skinWeight.needsUpdate = true))).toThrow();
  });
});

describe("large mesh", () => {
  it("500,000 vertices with scattered faults in well under 2 seconds", () => {
    const n = 500_000;
    const w = new Float32Array(n * 4);
    const idx = new Uint16Array(n * 4);
    for (let v = 0; v < n; v++) {
      w[v * 4] = 0.7;
      w[v * 4 + 1] = 0.3;
      idx[v * 4] = v % 40;
      idx[v * 4 + 1] = (v + 1) % 40;
    }
    for (let v = 0; v < n; v += 1000) w[v * 4] = NaN;
    const root = model(makeMesh({ n, bones: 40, weights: w, index: idx }));
    const t0 = performance.now();
    const rep = validateModel(root);
    const ms = performance.now() - t0;
    expect(rep.byKind.nan).toBe(500);
    expect(rep.validVertices).toBe(n - 500);
    expect(ms).toBeLessThan(2000);
  });
});
