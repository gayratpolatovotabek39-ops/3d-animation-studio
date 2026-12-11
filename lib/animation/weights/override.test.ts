import { describe, expect, it } from "vitest";
import { BoxGeometry, BufferAttribute, Group, InterleavedBuffer, InterleavedBufferAttribute, Mesh, MeshBasicMaterial, type Object3D, type SkinnedMesh } from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import {
  acceptCurrentBase,
  applyOverrideSteps,
  applyWeightOverride,
  buildOverrideSteps,
  overrideCacheKey,
  overrideRecipe,
  packOverride,
  unpackOverride,
} from "./override";
import { commitRepairs, extractSkin, repairSkin, type RepairResult } from "./repair";
import { smoothSkin } from "./smooth";
import { mirrorSkin, restPositions } from "./mirror";
import { buildTopology } from "./topology";
import { collectSkinnedMeshes } from "./validate";
import { WeightHistory } from "./history";
import { gridMesh, modelOf } from "./fixtures";
import { drain, drive } from "./progress";
import { applyAutoRig, estimateJoints, AUTO_RIG_VERSION } from "@/lib/animation/autoRig";
import { mapModelFiles, modelFileSrcs } from "@/lib/modelFiles";
import type { SkinData, WeightOverrideRef } from "./types";
import type { ModelAsset } from "@/types/scene";

// ---------- helpers ----------

function bytesOf(root: Object3D) {
  const out: string[] = [];
  for (const { mesh } of collectSkinnedMeshes(root))
    for (const name of ["skinIndex", "skinWeight"]) {
      const a = mesh.geometry.getAttribute(name) as BufferAttribute & { isInterleavedBufferAttribute?: boolean; data?: { array: ArrayBufferView } };
      const arr = (a.isInterleavedBufferAttribute ? a.data!.array : a.array) as ArrayBufferView;
      out.push(Array.from(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength)).join(","));
    }
  return out.join("|");
}

/** A model of `n` named meshes, each built the same way by `make` (a fresh build = a reload). */
type Make = () => Object3D;
const OWN = overrideRecipe({ autoRigged: false });

/** Base copies of every mesh, then repairs, then the override. */
function repairAndSave(root: Object3D, repair: (mesh: SkinnedMesh, data: SkinData) => RepairResult, recipe = OWN) {
  const list = collectSkinnedMeshes(root);
  const bases = list.map(({ mesh, key }) => ({ mesh, key, base: extractSkin(mesh, key) }));
  commitRepairs(list.map(({ mesh, key }) => ({ mesh, result: repair(mesh, extractSkin(mesh, key)) })).filter((x) => x.result.changed.length));
  const built = drain(buildOverrideSteps(bases, recipe, ["test"]));
  if (!built) return null;
  const ref: WeightOverrideRef = { ...built.ref, src: "test:" };
  return { ref, data: built.data };
}

const apply = (root: Object3D, ref: WeightOverrideRef, data: ArrayBuffer, recipe = OWN) => drain(applyOverrideSteps(root, ref, data, recipe));

/** Native skeleton grid with blended, slightly-off weights (repairs have work to do). */
function native(opts: { W?: typeof Float32Array | typeof Uint16Array | typeof Uint8Array; I?: typeof Uint16Array | typeof Uint8Array | typeof Uint32Array; names?: string[] } = {}): Make {
  return () => {
    const W = opts.W ?? Float32Array;
    const I = opts.I ?? Uint16Array;
    const max = W === Float32Array ? 1 : W === Uint16Array ? 65535 : 255;
    const cols = 10, rows = 4, n = cols * rows;
    const w = new W(n * 4);
    const idx = new I(n * 4);
    for (let v = 0; v < n; v++) {
      const c = v % cols;
      idx.set([c >= 5 ? 1 : 2, 0, 0, 0], v * 4);
      const a = W === Float32Array ? 0.7 : Math.floor(0.7 * max);
      const b = W === Float32Array ? 0.2 : Math.floor(0.2 * max);
      w.set([a, b, 0, 0], v * 4);
      if (v % 9 === 0) w.set([0, 0, 0, 0], v * 4);
    }
    const mesh = gridMesh({ cols, rows, bones: 3, weights: w, index: idx as Uint16Array });
    mesh.geometry.translate(-(cols - 1) / 2, 0, 0);
    mesh.skeleton.bones.forEach((b, i) => (b.name = (opts.names ?? ["Hips", "arm.L", "arm.R"])[i]));
    return modelOf(mesh);
  };
}

const clean = (_m: SkinnedMesh, d: SkinData) => repairSkin(d, ["removeInvalid", "normalize"], null);

// ---------- tests ----------

describe("round trip on a native (imported) skeleton", () => {
  const OPS: [string, (m: SkinnedMesh, d: SkinData) => RepairResult][] = [
    ["Remove invalid + Normalize", clean],
    ["Limit 1", (_m, d) => repairSkin(d, ["normalize", "limit"], null, { limit: 1 })],
    ["Zero weights", (m, d) => repairSkin(d, ["normalize", "zeroFromNeighbours"], buildTopology(m.geometry))],
    ["Smooth", (m, d) => smoothSkin(repairSkin(d, ["normalize"], null).after, buildTopology(m.geometry), { strength: 0.5, iterations: 2 })],
    ["Mirror", (m, d) => mirrorSkin(repairSkin(d, ["normalize"], null).after, restPositions(m.geometry), ["Hips", "arm.L", "arm.R"])],
  ];
  for (const [label, op] of OPS)
    it(`${label}: a fresh load with the override has exactly the repaired bytes`, () => {
      const make = native();
      const a = make();
      // Smooth / Mirror above run on a normalized copy: commit needs the mesh to hold that copy's "before".
      const saved = repairAndSave(a, (m, d) => {
        const r = op(m, d);
        return { ...r, before: d, changed: changedBetween(d, r.after) };
      })!;
      expect(saved).not.toBeNull();
      const repaired = bytesOf(a);
      const b = make();
      expect(bytesOf(b)).not.toBe(repaired);
      expect(apply(b, saved.ref, saved.data)).toMatchObject({ state: "applied", meshes: 1 });
      expect(bytesOf(b)).toBe(repaired);
    });

  for (const [W, I] of [
    [Uint16Array, Uint8Array],
    [Uint8Array, Uint32Array],
    [Float32Array, Uint32Array],
  ] as const)
    it(`${W.name} weights with ${I.name} indices: types kept, exact bytes`, () => {
      const make = native({ W, I });
      const a = make();
      const saved = repairAndSave(a, clean)!;
      expect(saved.ref.meshes[0].weight.kind).toBe(W === Float32Array ? "f32" : W === Uint16Array ? "u16" : "u8");
      const b = make();
      apply(b, saved.ref, saved.data);
      expect(bytesOf(b)).toBe(bytesOf(a));
      const [{ mesh }] = collectSkinnedMeshes(b);
      expect(mesh.geometry.attributes.skinWeight.array).toBeInstanceOf(W);
      expect(mesh.geometry.attributes.skinIndex.array).toBeInstanceOf(I);
    });

  it("a different weight or index type on reload: skipped, nothing written", () => {
    const saved = repairAndSave(native({ W: Uint16Array })(), clean)!;
    const other = native({ W: Uint8Array })();
    const before = bytesOf(other);
    expect(apply(other, saved.ref, saved.data)).toMatchObject({ state: "skipped" });
    expect(bytesOf(other)).toBe(before);
    const otherI = native({ I: Uint32Array })();
    expect(apply(otherI, repairAndSave(native()(), clean)!.ref, repairAndSave(native()(), clean)!.data)).toMatchObject({ state: "skipped", reason: expect.stringMatching(/types or layout/) });
  });

  it("nothing repaired: no override", () => {
    expect(repairAndSave(native()(), (_m, d) => repairSkin(d, [], null))).toBeNull();
  });
});

/** The vertices whose stored values differ (for results built from a pre-processed copy). */
function changedBetween(a: SkinData, b: SkinData) {
  const out: number[] = [];
  for (let v = 0; v < a.weight.length / 4; v++)
    for (let k = 0; k < 4; k++)
      if (!Object.is(a.weight[v * 4 + k], b.weight[v * 4 + k]) || !Object.is(a.index[v * 4 + k], b.index[v * 4 + k])) {
        out.push(v);
        break;
      }
  return Uint32Array.from(out);
}

describe("auto-rigged models", () => {
  const statue = (dx = 0): Make => () => {
    const root = new Group();
    root.name = "Model";
    const m = new Mesh(new BoxGeometry(0.5, 1.8, 0.3, 4, 18, 3), new MeshBasicMaterial());
    m.name = "Statue";
    m.position.y = 0.9;
    root.add(m);
    const joints = estimateJoints(root);
    if (dx) joints.handL = [joints.handL[0] + dx, joints.handL[1], joints.handL[2]];
    applyAutoRig(root, joints);
    (root as Object3D & { joints?: unknown }).userData.joints = joints;
    return root;
  };
  const recipeOf = (root: Object3D) => overrideRecipe({ autoRigged: true, joints: root.userData.joints });

  it("auto-rig → smooth → save → fresh auto-rig + override = the repaired bytes", () => {
    const a = statue()();
    const saved = repairAndSave(a, (m, d) => smoothSkin(d, buildTopology(m.geometry), { strength: 0.6, iterations: 3 }), recipeOf(a))!;
    expect(saved.ref.recipe).toContain(`auto-rig:v${AUTO_RIG_VERSION}:`);
    const b = statue()();
    expect(apply(b, saved.ref, saved.data, recipeOf(b))).toMatchObject({ state: "applied" });
    expect(bytesOf(b)).toBe(bytesOf(a));
  });

  it("joints moved since (other recipe): skipped as stale, never 'apply anyway'", () => {
    const a = statue()();
    const saved = repairAndSave(a, (m, d) => smoothSkin(d, buildTopology(m.geometry)), recipeOf(a))!;
    const b = statue(0.05)();
    const before = bytesOf(b);
    const st = apply(b, saved.ref, saved.data, recipeOf(b));
    expect(st).toMatchObject({ state: "skipped", stale: "recipe", canApplyAnyway: false });
    expect(bytesOf(b)).toBe(before);
    expect(() => acceptCurrentBase(saved.ref, st)).toThrow();
  });

  it("a new auto-rig algorithm version (other recipe) is never applied silently", () => {
    const a = statue()();
    const saved = repairAndSave(a, (m, d) => smoothSkin(d, buildTopology(m.geometry)), recipeOf(a))!;
    const b = statue()();
    const newer = recipeOf(b).replace(`auto-rig:v${AUTO_RIG_VERSION}:`, `auto-rig:v${AUTO_RIG_VERSION + 1}:`);
    expect(apply(b, saved.ref, saved.data, newer)).toMatchObject({ state: "skipped", stale: "recipe" });
  });

  it("same recipe but different base weights: skipped; applies only after the explicit confirmation", () => {
    const a = statue()();
    const saved = repairAndSave(a, (m, d) => smoothSkin(d, buildTopology(m.geometry)), recipeOf(a))!;
    const b = statue()();
    // Simulate the auto-rig giving slightly different weights (same geometry and skeleton).
    const [{ mesh }] = collectSkinnedMeshes(b);
    const w = mesh.geometry.attributes.skinWeight.array as Float32Array;
    const k = w.findIndex((x) => x > 0.3 && x < 0.7);
    w[k] += 1e-4;
    w[k + 1] -= 1e-4;
    const before = bytesOf(b);
    const st = apply(b, saved.ref, saved.data, recipeOf(b));
    expect(st).toMatchObject({ state: "skipped", stale: "base", canApplyAnyway: true });
    expect(bytesOf(b)).toBe(before); // never automatic
    const accepted = acceptCurrentBase(saved.ref, st);
    expect(apply(b, accepted, saved.data, recipeOf(b))).toMatchObject({ state: "applied" });
  });
});

describe("interleaved attributes", () => {
  const make = (interleaved: boolean): Make => () => {
    const root = native()();
    if (interleaved) {
      const [{ mesh }] = collectSkinnedMeshes(root);
      const g = mesh.geometry;
      const n = g.attributes.position.count;
      const data = new Float32Array(n * 8);
      for (let v = 0; v < n; v++) {
        for (let k = 0; k < 4; k++) data[v * 8 + k] = g.attributes.skinIndex.array[v * 4 + k];
        for (let k = 0; k < 4; k++) data[v * 8 + 4 + k] = g.attributes.skinWeight.array[v * 4 + k];
      }
      const buf = new InterleavedBuffer(data, 8);
      g.setAttribute("skinIndex", new InterleavedBufferAttribute(buf, 4, 0));
      g.setAttribute("skinWeight", new InterleavedBufferAttribute(buf, 4, 4));
    }
    return root;
  };

  it("saved and applied through stride / offset; layout recorded exactly", () => {
    const a = make(true)();
    const saved = repairAndSave(a, clean)!;
    expect(saved.ref.meshes[0].weight.interleaved).toEqual({ stride: 8, offset: 4 });
    expect(saved.ref.meshes[0].index.interleaved).toEqual({ stride: 8, offset: 0 });
    const b = make(true)();
    expect(apply(b, saved.ref, saved.data)).toMatchObject({ state: "applied" });
    expect(bytesOf(b)).toBe(bytesOf(a));
  });

  it("interleaved on save, plain on reload (or the other way): skipped", () => {
    const s1 = repairAndSave(make(true)(), clean)!;
    expect(apply(make(false)(), s1.ref, s1.data)).toMatchObject({ state: "skipped", reason: expect.stringMatching(/layout/) });
    const s2 = repairAndSave(make(false)(), clean)!;
    expect(apply(make(true)(), s2.ref, s2.data)).toMatchObject({ state: "skipped", reason: expect.stringMatching(/layout/) });
  });
});

describe("matching meshes", () => {
  /** Two meshes with the same name and identical geometry, side by side. */
  const twins = (renamed = false): Make => () => {
    const a = native()().getObjectByProperty("isSkinnedMesh", true) as SkinnedMesh;
    const b = native()().getObjectByProperty("isSkinnedMesh", true) as SkinnedMesh;
    if (renamed) {
      a.name = "Left";
      b.name = "Right";
    }
    return modelOf(a, b);
  };

  it("same name and geometry: told apart by path (#0 / #1), each gets its own repairs", () => {
    const a = twins()();
    const list = collectSkinnedMeshes(a);
    expect(list.map((x) => x.key.path)).toEqual(["Armature/Body#0", "Armature/Body#1"]);
    const saved = repairAndSave(a, (m, d) => (m === list[0].mesh ? clean(m, d) : repairSkin(d, ["normalize", "limit"], null, { limit: 1 })))!;
    const b = twins()();
    expect(apply(b, saved.ref, saved.data)).toMatchObject({ state: "applied", meshes: 2 });
    expect(bytesOf(b)).toBe(bytesOf(a));
  });

  it("both renamed and identical: cannot tell them apart → skipped, nothing written", () => {
    const saved = repairAndSave(twins()(), clean)!;
    const b = twins(true)();
    const before = bytesOf(b);
    expect(apply(b, saved.ref, saved.data)).toMatchObject({ state: "skipped", reason: expect.stringMatching(/same geometry/) });
    expect(bytesOf(b)).toBe(before);
  });

  it("one mesh renamed with unique geometry: found by its geometry", () => {
    const a = native()();
    const saved = repairAndSave(a, clean)!;
    const b = native()();
    (b.getObjectByProperty("isSkinnedMesh", true) as SkinnedMesh).name = "BodyRenamed";
    expect(apply(b, saved.ref, saved.data)).toMatchObject({ state: "applied" });
    expect(bytesOf(b)).toBe(bytesOf(a));
  });
});

describe("mismatches skip the whole override and change nothing", () => {
  const saved = () => repairAndSave(native()(), clean)!;
  const cases: [string, (root: Object3D, s: { ref: WeightOverrideRef; data: ArrayBuffer }) => { ref: WeightOverrideRef; data: ArrayBuffer } | void, RegExp][] = [
    ["a moved vertex", (r) => void ((collectSkinnedMeshes(r)[0].mesh.geometry.attributes.position.array as Float32Array)[3] += 0.01), /no mesh with this geometry/],
    ["changed topology", (r) => { const g = collectSkinnedMeshes(r)[0].mesh.geometry; const ix = Array.from(g.getIndex()!.array); [ix[0], ix[1]] = [ix[1], ix[0]]; g.setIndex(ix); }, /no mesh with this geometry/],
    ["a deleted (renamed) bone", (r) => void (collectSkinnedMeshes(r)[0].mesh.skeleton.bones[2].name = "gone"), /skeleton changed/],
    ["a changed bind pose", (r) => void (collectSkinnedMeshes(r)[0].mesh.skeleton.boneInverses[1].elements[12] += 0.5), /skeleton changed/],
    ["a missing mesh", (r) => void collectSkinnedMeshes(r)[0].mesh.removeFromParent(), /no mesh with this geometry/],
    ["unknown version", (_r, s) => ({ ref: { ...s.ref, version: 2 as 1 }, data: s.data }), /version 2 is not supported/],
    ["wrong magic", (_r, s) => { const d = s.data.slice(0); new DataView(d).setUint32(0, 1, true); return { ref: s.ref, data: d }; }, /wrong format/],
    ["truncated data", (_r, s) => ({ ref: s.ref, data: s.data.slice(0, s.data.byteLength - 4) }), /cut short/],
    ["extra bytes", (_r, s) => { const d = new Uint8Array(s.data.byteLength + 4); d.set(new Uint8Array(s.data)); return { ref: s.ref, data: d.buffer }; }, /extra bytes/],
    ["unsorted vertex ids", (_r, s) => { const d = s.data.slice(0); const v = new Uint32Array(d, 32, 2); [v[0], v[1]] = [v[1], v[0]]; return { ref: s.ref, data: d }; }, /out of range or out of order/],
    ["a stored bone outside the list", (_r, s) => { const d = s.data.slice(0); new Uint16Array(d, 32 + s.ref.meshes[0].deltaVertices * 4, 1)[0] = 99; return { ref: s.ref, data: d }; }, /outside the bone list/],
    ["an invalid stored weight", (_r, s) => { const d = s.data.slice(0); const n = s.ref.meshes[0].deltaVertices; new Float32Array(d, 32 + n * 4 + ((n * 8 + 3) & ~3), 1)[0] = NaN; return { ref: s.ref, data: d }; }, /not valid/],
    ["description and data disagree", (_r, s) => ({ ref: { ...s.ref, meshes: [{ ...s.ref.meshes[0], deltaVertices: 1 }] }, data: s.data }), /stored vertices/],
  ];
  for (const [label, change, msg] of cases)
    it(label, () => {
      const s = saved();
      const b = native()();
      const alt = change(b, s) ?? s;
      const before = bytesOf(b);
      const st = apply(b, alt.ref, alt.data);
      expect(st).toMatchObject({ state: "skipped", reason: expect.stringMatching(msg) });
      expect(bytesOf(b)).toBe(before);
    });

  it("duplicate bone names: an override using them cannot even be built (the names would be ambiguous on load)", () => {
    const root = native({ names: ["Hips", "arm.L", "arm.L"] })();
    expect(() => repairAndSave(root, clean)).toThrow(/names are not unique/);
  });

  it("atomic: the second mesh fails → the first is not written either", () => {
    const make = () => modelOf(native()().getObjectByProperty("isSkinnedMesh", true) as SkinnedMesh, (() => {
      const m = native()().getObjectByProperty("isSkinnedMesh", true) as SkinnedMesh;
      m.name = "Arm";
      m.geometry.translate(0, 10, 0);
      return m;
    })());
    const a = make();
    const s = repairAndSave(a, clean)!;
    expect(s.ref.meshes.length).toBe(2);
    const b = make();
    // Break only the second mesh's data: a stored weight becomes NaN.
    const d = s.data.slice(0);
    const n0 = s.ref.meshes[0].deltaVertices;
    const first = 16 + 16 + n0 * 4 + ((n0 * 8 + 3) & ~3) + n0 * 16;
    const n1 = s.ref.meshes[1].deltaVertices;
    new Float32Array(d, first + 16 + n1 * 4 + ((n1 * 8 + 3) & ~3), 1)[0] = NaN;
    const before = bytesOf(b);
    expect(apply(b, s.ref, d)).toMatchObject({ state: "skipped", reason: expect.stringMatching(/Arm: stored vertex .* not valid/) });
    expect(bytesOf(b)).toBe(before);
  });
});

describe("shared geometry", () => {
  it("scene clones share the geometry: one application covers them all; a second application is refused", () => {
    const a = native()();
    const s = repairAndSave(a, clean)!;
    const loaded = native()(); // the loader's cached model
    expect(apply(loaded, s.ref, s.data)).toMatchObject({ state: "applied" });
    const c1 = cloneSkinned(loaded);
    const c2 = cloneSkinned(loaded);
    const g = (r: Object3D) => (r.getObjectByProperty("isSkinnedMesh", true) as SkinnedMesh).geometry;
    expect(g(c1)).toBe(g(loaded));
    expect(g(c2)).toBe(g(loaded));
    expect(bytesOf(c1)).toBe(bytesOf(a));
    // Applying again on an already-repaired geometry (or on a clone) is caught: its base is now the repaired skin.
    const again = apply(c1, s.ref, s.data);
    expect(again).toMatchObject({ state: "skipped", stale: "base" });
    expect(bytesOf(loaded)).toBe(bytesOf(a));
  });
});

describe("save / reload", () => {
  const toDataUrl = (buf: ArrayBuffer) => `data:application/octet-stream;base64,${Buffer.from(buf).toString("base64")}`;

  it("saved project JSON (override embedded as a data: URL) → reload → applied", async () => {
    const a = native()();
    const s = repairAndSave(a, clean)!;
    const asset = { id: "m1", name: "Model", sources: [{ name: "m.glb", format: "gltf", src: "blob:model" }], clips: [], baseScale: 1, groundOffset: 0, weightOverride: { ...s.ref, src: toDataUrl(s.data) } } as unknown as ModelAsset;
    const reloaded = JSON.parse(JSON.stringify(asset)) as ModelAsset;
    const b = native()();
    expect(await applyWeightOverride(b, reloaded.weightOverride!, OWN)).toMatchObject({ state: "applied" });
    expect(bytesOf(b)).toBe(bytesOf(a));
  });

  it("every binary file of an asset goes through the save / autosave helpers, and back", async () => {
    const ref = { version: 1, src: "blob:ovr", bytes: 1, savedAt: "", ops: [], recipe: "", meshes: [] } as WeightOverrideRef;
    const asset = { id: "m1", sources: [{ src: "blob:a" }, { src: "blob:b" }], weightOverride: ref } as unknown as ModelAsset;
    expect(modelFileSrcs(asset).map((x) => [x.src, x.kind])).toEqual([
      ["blob:a", "source"],
      ["blob:b", "source"],
      ["blob:ovr", "override"],
    ]);
    const stored = await mapModelFiles(asset, async (src) => src.replace("blob:", "idb:"));
    expect(stored.weightOverride!.src).toBe("idb:ovr");
    expect(asset.weightOverride!.src).toBe("blob:ovr"); // the live asset is not changed
    const back = await mapModelFiles(stored, (src) => src.replace("idb:", "blob:"));
    expect(back).toEqual(asset);
  });

  it("an old project without weightOverride is untouched", async () => {
    const asset = { id: "m1", sources: [{ src: "blob:a" }] } as unknown as ModelAsset;
    expect(await mapModelFiles(asset, (s) => s)).toEqual(asset);
    expect(overrideCacheKey(undefined)).toBe("");
  });

  it("a missing override file (autosave) only skips the repairs", async () => {
    const s = repairAndSave(native()(), clean)!;
    const b = native()();
    const before = bytesOf(b);
    const st = await applyWeightOverride(b, { ...s.ref, src: "missing:abc" }, OWN, async () => {
      throw new Error("not stored");
    });
    expect(st).toMatchObject({ state: "skipped", reason: expect.stringMatching(/could not be read/) });
    expect(bytesOf(b)).toBe(before);
  });

  it("cache key changes with the override", () => {
    const s = repairAndSave(native()(), clean)!;
    const a = overrideCacheKey({ ...s.ref, src: "blob:1" });
    expect(overrideCacheKey({ ...s.ref, src: "blob:2" })).not.toBe(a);
    expect(overrideCacheKey(acceptCurrentBaseLike(s.ref))).not.toBe(overrideCacheKey(s.ref));
  });
});

const acceptCurrentBaseLike = (ref: WeightOverrideRef): WeightOverrideRef => ({ ...ref, meshes: ref.meshes.map((m) => ({ ...m, baseSkinHash: "0".repeat(16) })) });

describe("history after loading an override", () => {
  it("seedOriginal: Restore Original goes back to the base skin, not the loaded repairs", () => {
    const a = native()();
    const s = repairAndSave(a, clean)!;
    const b = native()();
    const [{ mesh, key }] = collectSkinnedMeshes(b);
    const base = extractSkin(mesh, key); // copied before the override is applied
    const baseBytes = bytesOf(b);
    apply(b, s.ref, s.data);
    const h = new WeightHistory();
    h.seedOriginal(mesh, base);
    h.restoreOriginal();
    expect(bytesOf(b)).toBe(baseBytes);
    // …and saving then gives no override at all.
    expect(drain(buildOverrideSteps([{ mesh, key, base }], OWN, []))).toBeNull();
    expect(() => h.seedOriginal(mesh, base)).toThrow(/already/);
  });
});

describe("packing", () => {
  it("pack / unpack round trip for each weight type", () => {
    for (const kind of ["f32", "u16", "u8"] as const) {
      const W = kind === "f32" ? Float32Array : kind === "u16" ? Uint16Array : Uint8Array;
      const verts = Uint32Array.from([2, 5, 9]);
      const slots = Uint16Array.from([0, 1, 0, 0, 1, 0, 0, 0, 2, 1, 0, 0]);
      const weights = W.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
      const buf = packOverride([{ verts, slots, weights, kind, boneCount: 3 }]);
      const ref = { version: 1, meshes: [{ path: "x", vertexCount: 10, deltaVertices: 3, bones: ["a", "b", "c"], weight: { kind } }] } as unknown as WeightOverrideRef;
      const [m] = unpackOverride(buf, ref);
      expect(Array.from(m.verts)).toEqual([2, 5, 9]);
      expect(Array.from(m.slots)).toEqual(Array.from(slots));
      expect(Array.from(m.weights)).toEqual(Array.from(weights));
      expect(m.weights).toBeInstanceOf(W);
    }
  });
});

describe("large mesh", () => {
  it("500,000 vertices, 10% repaired: save and apply in slices, measured", { timeout: 120000 }, async () => {
    const make = () => {
      const cols = 1000, rows = 500, n = cols * rows;
      const w = new Float32Array(n * 4);
      const idx = new Uint16Array(n * 4);
      for (let v = 0; v < n; v++) {
        idx.set([v % cols < 500 ? 1 : 2, 0, 0, 0], v * 4);
        w.set(v % 10 === 0 ? [0.7, 0.2, 0, 0] : [0.7, 0.3, 0, 0], v * 4);
      }
      return modelOf(gridMesh({ cols, rows, bones: 3, weights: w, index: idx }));
    };
    const a = make();
    const list = collectSkinnedMeshes(a);
    const bases = list.map(({ mesh, key }) => ({ mesh, key, base: extractSkin(mesh, key) }));
    commitRepairs(list.map(({ mesh, key }) => ({ mesh, result: repairSkin(extractSkin(mesh, key), ["normalize"], null) })));
    let t0 = performance.now();
    const built = (await drive(buildOverrideSteps(bases, OWN, ["Normalize"]), { isCancelled: () => false }))!;
    const tSave = performance.now() - t0;
    const ref = { ...built.ref, src: "x" };
    const b = make();
    let last = performance.now();
    let worst = 0;
    const timer = setInterval(() => {
      const now = performance.now();
      worst = Math.max(worst, now - last);
      last = now;
    }, 5);
    t0 = performance.now();
    const st = await applyWeightOverride(b, ref, OWN, async () => built.data);
    const tApply = performance.now() - t0;
    clearInterval(timer);
    expect(st).toMatchObject({ state: "applied", vertices: 50000 });
    expect(bytesOf(b)).toBe(bytesOf(a));
    console.info(`[perf] override 500k vertices (50k stored, ${(built.data.byteLength / 1e6).toFixed(2)} MB): save ${tSave.toFixed(0)} ms, apply ${tApply.toFixed(0)} ms, longest event-loop gap during apply ${worst.toFixed(0)} ms`);
    expect(built.data.byteLength).toBe(16 + 16 + 50000 * (4 + 8 + 16));
  });
});
