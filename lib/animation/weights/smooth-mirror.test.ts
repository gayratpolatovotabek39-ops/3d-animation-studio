import { describe, expect, it } from "vitest";
import { BufferAttribute, BufferGeometry, MeshBasicMaterial, SkinnedMesh } from "three";
import { buildTopology } from "./topology";
import { smoothSkin } from "./smooth";
import { mirrorBoneMap, mirrorSkin, restPositions } from "./mirror";
import { commitRepairs, extractSkin } from "./repair";
import { collectSkinnedMeshes, validateModel } from "./validate";
import { bindMesh, gridMesh, modelOf, rows4, skinSnapshot } from "./fixtures";
import { readWeights } from "./numeric";

const vtx = (arr: ArrayLike<number>, v: number) => Array.from({ length: 4 }, (_, k) => arr[v * 4 + k]);

/** Weight of `bone` on vertex v (as three.js reads it). */
function boneWeight(mesh: SkinnedMesh, v: number, bone: number) {
  const g = mesh.geometry;
  const sw = g.attributes.skinWeight as BufferAttribute;
  const w = readWeights(sw.array as Float32Array, { kind: sw.array instanceof Float32Array ? "f32" : sw.array instanceof Uint16Array ? "u16" : "u8", normalized: sw.normalized, itemSize: 4 }, v, new Float64Array(4));
  let s = 0;
  for (let k = 0; k < 4; k++) if (g.attributes.skinIndex.array[v * 4 + k] === bone) s += w[k];
  return s;
}

function skinOf(mesh: SkinnedMesh) {
  const root = modelOf(mesh);
  const [{ key }] = collectSkinnedMeshes(root);
  return { root, data: extractSkin(mesh, key) };
}

/** A strip of cols × 2 grid: left part on bone 1, right part on bone 2 (hard edge). */
function hardEdge(cols = 8, W: typeof Float32Array | typeof Uint16Array = Float32Array) {
  const n = cols * 2;
  const w = new W(n * 4);
  const idx = new Uint16Array(n * 4);
  const one = W === Float32Array ? 1 : 65535;
  for (let v = 0; v < n; v++) {
    idx[v * 4] = v % cols < cols / 2 ? 1 : 2;
    w[v * 4] = one;
  }
  return gridMesh({ cols, rows: 2, weights: w, index: idx });
}

// ---------- smoothing ----------

describe("smooth", () => {
  it("softens a hard edge between two bones; sums stay exactly valid", () => {
    const mesh = hardEdge();
    const { root, data } = skinOf(mesh);
    const r = smoothSkin(data, buildTopology(mesh.geometry), { strength: 0.5, iterations: 2 });
    commitRepairs([{ mesh, result: r }]);
    // The columns next to the edge now blend both bones; far columns stay pure.
    expect(boneWeight(mesh, 3, 1)).toBeLessThan(1);
    expect(boneWeight(mesh, 3, 2)).toBeGreaterThan(0);
    expect(boneWeight(mesh, 4, 2)).toBeLessThan(1);
    expect(boneWeight(mesh, 0, 1)).toBe(1);
    expect(boneWeight(mesh, 7, 2)).toBe(1);
    const rep = validateModel(root);
    expect(rep.errorCount + rep.warningCount).toBe(0);
  });

  it("Uint16: exact integer sums after smoothing", () => {
    const mesh = hardEdge(8, Uint16Array);
    const { data } = skinOf(mesh);
    const r = smoothSkin(data, buildTopology(mesh.geometry), { strength: 0.7, iterations: 5 });
    expect(r.changed.length).toBeGreaterThan(0);
    for (const v of r.changed) expect(vtx(r.after.weight, v).reduce((a, b) => a + b)).toBe(65535);
  });

  it("more iterations / strength spread further; strength 0 changes nothing", () => {
    const mesh = hardEdge(12);
    const { data } = skinOf(mesh);
    const t = buildTopology(mesh.geometry);
    const a = smoothSkin(data, t, { strength: 0.5, iterations: 1 });
    const b = smoothSkin(data, t, { strength: 0.5, iterations: 6 });
    const z = smoothSkin(data, t, { strength: 0, iterations: 6 });
    expect(b.changed.length).toBeGreaterThan(a.changed.length);
    expect(z.changed).toHaveLength(0);
  });

  it("is deterministic and does not depend on vertex order (Jacobi)", () => {
    const mesh = hardEdge(10);
    const { data } = skinOf(mesh);
    const t = buildTopology(mesh.geometry);
    const a = smoothSkin(data, t, { strength: 0.6, iterations: 4 });
    const b = smoothSkin(data, t, { strength: 0.6, iterations: 4 });
    expect(Array.from(a.after.weight)).toEqual(Array.from(b.after.weight));
    // Renumber the vertices in reverse: every vertex must get the same weights as before.
    const g = mesh.geometry;
    const n = g.attributes.position.count;
    const rev = <T extends Float32Array | Uint16Array>(src: T, size: number) => {
      const out = new (src.constructor as new (k: number) => T)(src.length);
      for (let v = 0; v < n; v++) out.set(src.subarray(v * size, v * size + size), (n - 1 - v) * size);
      return out;
    };
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(rev(g.attributes.position.array as Float32Array, 3), 3));
    geo.setAttribute("skinWeight", new BufferAttribute(rev(g.attributes.skinWeight.array as Float32Array, 4), 4));
    geo.setAttribute("skinIndex", new BufferAttribute(rev(g.attributes.skinIndex.array as Uint16Array, 4), 4));
    geo.setIndex(Array.from(g.getIndex()!.array, (i) => n - 1 - i));
    const m2 = bindMesh(new SkinnedMesh(geo, new MeshBasicMaterial()), 4, "Rev");
    const c = smoothSkin(skinOf(m2).data, buildTopology(geo), { strength: 0.6, iterations: 4 });
    for (let v = 0; v < n; v++) {
      expect(vtx(c.after.weight, n - 1 - v)).toEqual(vtx(a.after.weight, v));
      expect(vtx(c.after.index, n - 1 - v)).toEqual(vtx(a.after.index, v));
    }
  });

  it("keeps the vertex's own strongest bone even when 5+ bones are around", () => {
    // Center vertex on bone 0 (weight 1); its 8 neighbours each on a different bone 1..6 (some repeated).
    const w = new Float32Array(9 * 4);
    const idx = new Uint16Array(9 * 4);
    const bones = [1, 2, 3, 4, 0, 5, 6, 1, 2];
    for (let v = 0; v < 9; v++) {
      w[v * 4] = 1;
      idx[v * 4] = bones[v];
    }
    const mesh = gridMesh({ cols: 3, rows: 3, bones: 7, weights: w, index: idx });
    const { data } = skinOf(mesh);
    const r = smoothSkin(data, buildTopology(mesh.geometry), { strength: 0.95, iterations: 1, vertices: [4] });
    expect(vtx(r.after.index, 4)).toContain(0);
    expect(vtx(r.after.weight, 4).filter((x) => x > 0)).toHaveLength(4);
  });

  it("never smooths across disconnected parts, even where they touch at a point", () => {
    // Two separate triangles sharing one position (vertex 2 and vertex 3 at the same place).
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 2, 1, 0, 2, 2, 0]), 3));
    geo.setIndex([0, 1, 2, 3, 4, 5]);
    geo.setAttribute("skinWeight", new BufferAttribute(rows4([[1, 0, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0]], Float32Array), 4));
    geo.setAttribute("skinIndex", new BufferAttribute(rows4([[1, 0, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0], [2, 0, 0, 0], [2, 0, 0, 0], [2, 0, 0, 0]], Uint16Array), 4));
    const mesh = bindMesh(new SkinnedMesh(geo, new MeshBasicMaterial()), 3, "Parts");
    const t = buildTopology(geo);
    expect(Array.from(t.twin.subarray(t.twinStart[2], t.twinStart[3]))).toEqual([3]); // they ARE twins …
    expect(t.seamStart[3] - t.seamStart[2]).toBe(0); // … but not seam twins
    const { data } = skinOf(mesh);
    const r = smoothSkin(data, t, { strength: 1, iterations: 10 });
    expect(r.changed).toHaveLength(0); // each part is uniform and sees only itself
  });

  it("a UV seam is crossed, and both sides of the seam get identical weights", () => {
    // 4 × 2 grid split down the middle into two islands with duplicated seam vertices.
    // Island A: x = 0..1.5, island B: x = 1.5..3 ; seam vertices at x = 1.5 exist twice.
    const P: number[] = [];
    const add = (x: number, y: number) => (P.push(x, y, 0), P.length / 3 - 1);
    const a = [add(0, 0), add(1.5, 0), add(0, 1), add(1.5, 1)];
    const b = [add(1.5, 0), add(3, 0), add(1.5, 1), add(3, 1)];
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(new Float32Array(P), 3));
    geo.setIndex([a[0], a[1], a[3], a[0], a[3], a[2], b[0], b[1], b[3], b[0], b[3], b[2]]);
    const bonesOf = [1, 1, 1, 1, 1, 2, 1, 2]; // seam copies agree (bone 1); far side of B on bone 2
    const w = new Float32Array(8 * 4);
    const idx = new Uint16Array(8 * 4);
    for (let v = 0; v < 8; v++) {
      w[v * 4] = 1;
      idx[v * 4] = bonesOf[v];
    }
    geo.setAttribute("skinWeight", new BufferAttribute(w, 4));
    geo.setAttribute("skinIndex", new BufferAttribute(idx, 4));
    const mesh = bindMesh(new SkinnedMesh(geo, new MeshBasicMaterial()), 3, "Seam");
    const t = buildTopology(geo);
    expect(Array.from(t.seam.subarray(t.seamStart[1], t.seamStart[2]))).toEqual([4]);
    const { data } = skinOf(mesh);
    const r = smoothSkin(data, t, { strength: 0.5, iterations: 1 });
    // Island A's seam vertices (1, 3) feel bone 2 from island B through the seam …
    expect(vtx(r.after.index, 1)).toContain(2);
    // … and each seam pair ends up identical.
    for (const [p, q] of [
      [1, 4],
      [3, 6],
    ]) {
      expect(vtx(r.after.weight, p)).toEqual(vtx(r.after.weight, q));
      expect(vtx(r.after.index, p)).toEqual(vtx(r.after.index, q));
    }
    // Island A's far vertices (0, 2) only see island A: unchanged.
    expect(Array.from(r.changed)).not.toContain(0);
  });

  it("invalid vertices are not smoothed (reported) and are not used as neighbours", () => {
    const mesh = hardEdge();
    const w = mesh.geometry.attributes.skinWeight.array as Float32Array;
    w[4 * 4] = NaN; // vertex 4 (right of the edge) invalid
    const { data } = skinOf(mesh);
    const r = smoothSkin(data, buildTopology(mesh.geometry), { strength: 0.5, iterations: 1 });
    expect(r.unrepaired).toEqual([expect.objectContaining({ vertex: 4, step: "smooth" })]);
    expect(Number.isNaN(r.after.weight[16])).toBe(true);
    // Vertex 3 sits next to 4 (invalid) and 11 (bone 2, valid): it still blends bone 2 from 11 only.
    expect(vtx(r.after.index, 3)).toContain(2);
  });

  it("only selected vertices change", () => {
    const mesh = hardEdge();
    const { data } = skinOf(mesh);
    const r = smoothSkin(data, buildTopology(mesh.geometry), { strength: 0.5, iterations: 3, vertices: [3] });
    expect(Array.from(r.changed)).toEqual([3]);
  });
});

// ---------- bone mapping ----------

describe("mirror bone map", () => {
  it("pairs common conventions and keeps center bones on themselves", () => {
    const names = [
      "mixamorigHips",
      "mixamorigLeftArm",
      "mixamorigRightArm",
      "hand.L",
      "hand.R",
      "thigh_l",
      "thigh_r",
      "L_Foot",
      "R_Foot",
      "upperArmL",
      "upperArmR",
      "LEFT_EYE",
      "RIGHT_EYE",
      "Spine",
    ];
    const bm = mirrorBoneMap(names);
    expect(bm.missing).toEqual([]);
    expect(bm.ambiguous).toEqual([]);
    expect(bm.pairs).toEqual([
      ["LEFT_EYE", "RIGHT_EYE"],
      ["L_Foot", "R_Foot"],
      ["hand.L", "hand.R"],
      ["mixamorigLeftArm", "mixamorigRightArm"],
      ["thigh_l", "thigh_r"],
      ["upperArmL", "upperArmR"],
    ]);
    expect(bm.map[0]).toBe(0);
    expect(bm.map[13]).toBe(13);
    expect(bm.map[1]).toBe(2);
    expect(bm.map[2]).toBe(1);
  });

  it("the project's own auto-rig names all pair up", async () => {
    const { RIG_BONES } = await import("@/lib/animation/autoRig");
    const bm = mirrorBoneMap(RIG_BONES.map((b) => b[0]));
    expect(bm.missing).toEqual([]);
    expect(bm.ambiguous).toEqual([]);
    expect(bm.pairs.length).toBe(8);
  });

  it("a side bone with no partner is missing (never guessed)", () => {
    const bm = mirrorBoneMap(["Hips", "LeftArm", "hand.L"]);
    expect(bm.missing.map((m) => m.bone)).toEqual(["LeftArm", "hand.L"]);
    expect(bm.map).toEqual([0, null, null]);
  });

  it("two conventions pointing at different existing bones: ambiguous", () => {
    // "Left_L" → by word rule "Right_L", by token rule "Left_R": both exist.
    const bm = mirrorBoneMap(["Left_L", "Right_L", "Left_R"]);
    expect(bm.ambiguous.find((a) => a.bone === "Left_L")).toMatchObject({ candidates: ["Left_R", "Right_L"] });
    expect(bm.map[0]).toBeNull();
  });

  it("repeated bone names are ambiguous", () => {
    const bm = mirrorBoneMap(["arm.L", "arm.L", "arm.R"]);
    expect(bm.ambiguous.map((a) => a.bone)).toContain("arm.L");
    expect(bm.map[0]).toBeNull();
    expect(bm.map[1]).toBeNull();
  });

  it("an explicit map wins over conventions, works both ways, and can mark a center bone", () => {
    const bm = mirrorBoneMap(["Arm_Lft", "Arm_Rgt", "TailR"], { Arm_Lft: "Arm_Rgt", TailR: "TailR" });
    expect(bm.map).toEqual([1, 0, 2]);
    expect(bm.missing).toEqual([]);
  });

  it("explicit maps that conflict or name unknown bones are reported", () => {
    const bm = mirrorBoneMap(["A", "B", "C"], { A: "B", C: "B", D: "A" });
    // A has partners B and D, B has A and C; C → B is then not mutual: all three ambiguous.
    expect(bm.ambiguous.map((a) => a.bone).sort()).toEqual(["A", "B", "C"]);
    expect(bm.missing.map((a) => a.bone)).toEqual(["D"]);
    expect(bm.map.every((x) => x === null || x === 2)).toBe(true);
  });
});

// ---------- mirroring vertices ----------

describe("mirror weights", () => {
  /** A symmetric 5 × 3 grid centered on x = 0 (x = -2..2); bones: 0 Hips, 1 LeftArm, 2 RightArm. */
  function sym(names = ["Hips", "LeftArm", "RightArm"]) {
    const mesh = gridMesh({ cols: 5, rows: 3, bones: names.length });
    mesh.geometry.translate(-2, 0, 0);
    mesh.skeleton.bones.forEach((b, i) => (b.name = names[i]));
    // +x side (cols 3, 4) on LeftArm blended with Hips; -x side garbage on Hips only.
    const w = mesh.geometry.attributes.skinWeight.array as Float32Array;
    const idx = mesh.geometry.attributes.skinIndex.array as Uint16Array;
    for (let v = 0; v < 15; v++) {
      const col = v % 5;
      idx.set([0, 0, 0, 0], v * 4);
      w.set([1, 0, 0, 0], v * 4);
      if (col >= 3) {
        idx.set([1, 0, 0, 0], v * 4);
        w.set([col === 4 ? 1 : 0.6, col === 4 ? 0 : 0.4, 0, 0], v * 4);
      }
    }
    return mesh;
  }

  it("copies the + side to the − side with bones swapped; the plane and source are untouched", () => {
    const mesh = sym();
    const { root, data } = skinOf(mesh);
    const r = mirrorSkin(data, restPositions(mesh.geometry), mesh.skeleton.bones.map((b) => b.name), { axis: "x" });
    expect(r.unrepaired).toEqual([]);
    commitRepairs([{ mesh, result: r }]);
    for (let row = 0; row < 3; row++) {
      expect(boneWeight(mesh, row * 5 + 0, 2)).toBe(1); // col 0 ↔ col 4: RightArm 1
      expect(boneWeight(mesh, row * 5 + 1, 2)).toBeCloseTo(0.6, 6); // col 1 ↔ col 3
      expect(boneWeight(mesh, row * 5 + 1, 0)).toBeCloseTo(0.4, 6);
    }
    // Plane (col 2) and source side not in `changed`.
    expect(Array.from(r.changed).every((v) => v % 5 < 2)).toBe(true);
    expect(validateModel(root).errorCount).toBe(0);
  });

  it("direction −to+ and other axes", () => {
    const mesh = sym();
    const { data } = skinOf(mesh);
    const r = mirrorSkin(data, restPositions(mesh.geometry), ["Hips", "LeftArm", "RightArm"], { direction: "-to+" });
    // − side was all Hips, so + side becomes all Hips.
    for (const v of r.changed) expect(vtx(r.after.index, v)[0]).toBe(0);
    expect(r.changed.length).toBe(6);
    const ry = mirrorSkin(data, restPositions(mesh.geometry), ["Hips", "LeftArm", "RightArm"], { axis: "y", center: 1 });
    expect(Array.from(ry.changed).every((v) => Math.floor(v / 5) === 0)).toBe(true); // row 0 mirrors row 2
  });

  it("a vertex with no mirror partner is left unchanged and reported", () => {
    const mesh = sym();
    const pos = mesh.geometry.attributes.position.array as Float32Array;
    pos[(5 + 4) * 3] = 2.3; // move the +side partner of vertex 5 away
    const { data } = skinOf(mesh);
    const r = mirrorSkin(data, restPositions(mesh.geometry), ["Hips", "LeftArm", "RightArm"], { tol: 1e-3 });
    expect(r.unrepaired).toEqual([expect.objectContaining({ vertex: 5, step: "mirror", reason: expect.stringMatching(/no vertex at its mirror point/) })]);
    expect(vtx(r.after.weight, 5)).toEqual(vtx(r.before.weight, 5));
  });

  it("several different vertices near the mirror point: ambiguous, unchanged", () => {
    const mesh = sym();
    const { data } = skinOf(mesh);
    const P = restPositions(mesh.geometry);
    P[(4) * 3] = 2.0004; // vertex 4 nudged; vertex 3 nudged toward it → two points near the mirror of vertex 0
    P[(3) * 3] = 1.9998;
    const r = mirrorSkin(data, P, ["Hips", "LeftArm", "RightArm"], { tol: 0.01 });
    expect(r.unrepaired.find((u) => u.vertex === 0)?.reason).toMatch(/ambiguous: 2 different vertices/);
  });

  it("coincident mirror vertices (seam twins) that disagree: ambiguous, unchanged; that agree: fine", () => {
    const mk = (agree: boolean) => {
      const geo = new BufferGeometry();
      geo.setAttribute("position", new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 0, 0]), 3));
      geo.setIndex([0, 1, 2]);
      geo.setAttribute("skinWeight", new BufferAttribute(rows4([[1, 0, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0]], Float32Array), 4));
      geo.setAttribute("skinIndex", new BufferAttribute(rows4([[0, 0, 0, 0], [1, 0, 0, 0], [agree ? 1 : 0, 0, 0, 0]], Uint16Array), 4));
      const mesh = bindMesh(new SkinnedMesh(geo, new MeshBasicMaterial()), 3, "T");
      mesh.skeleton.bones.forEach((b, i) => (b.name = ["Hips", "arm.L", "arm.R"][i]));
      const { data } = skinOf(mesh);
      return mirrorSkin(data, restPositions(geo), ["Hips", "arm.L", "arm.R"]);
    };
    expect(mk(false).unrepaired[0]?.reason).toMatch(/coincident vertices .* different weights/);
    const ok = mk(true);
    expect(ok.unrepaired).toEqual([]);
    expect(vtx(ok.after.index, 0)[0]).toBe(2);
  });

  it("a source vertex using a bone without a mirror is unchanged and names the bone", () => {
    const mesh = sym(["Hips", "LeftArm", "Spine2"]); // RightArm missing
    const { data } = skinOf(mesh);
    const r = mirrorSkin(data, restPositions(mesh.geometry), ["Hips", "LeftArm", "Spine2"]);
    expect(r.boneMap.missing.map((m) => m.bone)).toEqual(["LeftArm"]);
    const reasons = new Set(r.unrepaired.map((u) => u.reason));
    expect(reasons).toEqual(new Set(['bone "LeftArm" has no mirror bone (missing)']));
    // Columns 0 and 1 use LeftArm on the source side: unchanged. None changed at all.
    expect(r.changed).toHaveLength(0);
  });

  it("only selected target vertices change", () => {
    const mesh = sym();
    const { data } = skinOf(mesh);
    const r = mirrorSkin(data, restPositions(mesh.geometry), ["Hips", "LeftArm", "RightArm"], { vertices: [0, 4] });
    expect(Array.from(r.changed)).toEqual([0]); // 4 is on the source side
  });

  it("Uint8 weights: exact sums after mirroring", () => {
    const mesh = sym();
    const f = mesh.geometry.attributes.skinWeight.array as Float32Array;
    const u = new Uint8Array(f.length);
    for (let v = 0; v < 15; v++) {
      const a = Math.round(f[v * 4] * 255);
      u.set([a, 255 - a, 0, 0], v * 4);
    }
    mesh.geometry.setAttribute("skinWeight", new BufferAttribute(u, 4, true));
    const { data } = skinOf(mesh);
    const r = mirrorSkin(data, restPositions(mesh.geometry), ["Hips", "LeftArm", "RightArm"]);
    expect(r.changed.length).toBeGreaterThan(0);
    for (const v of r.changed) expect(vtx(r.after.weight, v).reduce((a, b) => a + b)).toBe(255);
  });
});

// ---------- safety ----------

describe("backup and rollback with smooth / mirror", () => {
  it("pure: neither the input copy nor the mesh is modified before commit", () => {
    const mesh = hardEdge();
    const { root, data } = skinOf(mesh);
    const snap = skinSnapshot(root);
    const copy = Array.from(data.weight);
    smoothSkin(data, buildTopology(mesh.geometry), { strength: 1, iterations: 5 });
    mirrorSkin(data, restPositions(mesh.geometry), ["bone0", "bone1", "bone2", "bone3"]);
    expect(Array.from(data.weight)).toEqual(copy);
    expect(skinSnapshot(root)).toEqual(snap);
  });

  it("a smooth and a mirror committed together roll back together when the second write fails", () => {
    const a = hardEdge();
    a.name = "A";
    const b = gridMesh({ name: "B", cols: 5, rows: 1, bones: 3 });
    b.geometry.translate(-2, 0, 0);
    b.skeleton.bones.forEach((x, i) => (x.name = ["Hips", "arm.L", "arm.R"][i]));
    (b.geometry.attributes.skinIndex.array as Uint16Array).set([1, 0, 0, 0], 4 * 4);
    const root = modelOf(a, b);
    const [ka, kb] = collectSkinnedMeshes(root);
    const ra = smoothSkin(extractSkin(a, ka.key), buildTopology(a.geometry), { strength: 0.5 });
    const rb = mirrorSkin(extractSkin(b, kb.key), restPositions(b.geometry), ["Hips", "arm.L", "arm.R"]);
    expect(ra.changed.length).toBeGreaterThan(0);
    expect(rb.changed.length).toBeGreaterThan(0);
    const before = [a, b].map((m) => Array.from(m.geometry.attributes.skinIndex.array).concat(Array.from(m.geometry.attributes.skinWeight.array)));
    Object.defineProperty(b.geometry.attributes.skinIndex, "needsUpdate", {
      set() {
        throw new Error("upload failed");
      },
    });
    expect(() => commitRepairs([{ mesh: a, result: ra }, { mesh: b, result: rb }])).toThrow(/upload failed/);
    const after = [a, b].map((m) => Array.from(m.geometry.attributes.skinIndex.array).concat(Array.from(m.geometry.attributes.skinWeight.array)));
    expect(after).toEqual(before);
  });

  it("a stale smooth result (mesh painted after it was prepared) is refused and writes nothing", () => {
    const mesh = hardEdge();
    const { root, data } = skinOf(mesh);
    const r = smoothSkin(data, buildTopology(mesh.geometry), { strength: 0.5 });
    (mesh.geometry.attributes.skinWeight.array as Float32Array)[0] = 0.5;
    const snap = skinSnapshot(root);
    expect(() => commitRepairs([{ mesh, result: r }])).toThrow(/changed since/);
    expect(skinSnapshot(root)).toEqual(snap);
  });
});

describe("large mesh", () => {
  it("200 × 200 grid: topology + 3 smoothing iterations + mirror in a few seconds", () => {
    const cols = 200;
    const n = cols * cols;
    const w = new Float32Array(n * 4);
    const idx = new Uint16Array(n * 4);
    for (let v = 0; v < n; v++) {
      idx[v * 4] = v % cols < cols / 2 ? 1 : 2;
      w[v * 4] = 1;
    }
    const mesh = gridMesh({ cols, rows: cols, bones: 3, weights: w, index: idx });
    mesh.geometry.translate(-(cols - 1) / 2, 0, 0);
    mesh.skeleton.bones.forEach((b, i) => (b.name = ["Hips", "arm.L", "arm.R"][i]));
    const { data } = skinOf(mesh);
    const t0 = performance.now();
    const s = smoothSkin(data, buildTopology(mesh.geometry), { strength: 0.5, iterations: 3 });
    const m = mirrorSkin(s.after, restPositions(mesh.geometry), ["Hips", "arm.L", "arm.R"]);
    const ms = performance.now() - t0;
    expect(s.changed.length).toBeGreaterThan(0);
    expect(m.changed.length).toBeGreaterThan(0);
    expect(m.unrepaired).toEqual([]);
    expect(ms).toBeLessThan(10000);
  });
});
