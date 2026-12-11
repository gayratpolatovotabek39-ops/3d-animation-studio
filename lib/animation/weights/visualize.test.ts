import { describe, expect, it } from "vitest";
import { BufferAttribute, BufferGeometry, MeshBasicMaterial, MeshStandardMaterial, ShaderLib, SkinnedMesh, UniformsUtils, type Material } from "three";
import { DATA_WIDTH, WeightVisualizer, patchShader, seamStrengthSteps, type VizMode } from "./visualize";
import { COLORS_GLSL, PROBLEM, WEIGHT_STOPS, boneHue, problemColor, weightColor } from "./colors";
import { bindMesh, gridMesh, modelOf, rows4, skinSnapshot } from "./fixtures";
import { collectSkinnedMeshes, validateModel } from "./validate";
import { buildTopology } from "./topology";
import { extractSkin, repairSkin } from "./repair";
import { drain } from "./progress";
import { WeightHistory } from "./history";

// ---------- helpers ----------

/** 10 × 2 grid: left half bone 1, right half bones 2 + 1 blended; with chosen problem vertices. */
function model(problems: Partial<Record<keyof typeof PROBLEM, number>> = {}) {
  const cols = 10, rows = 2, n = cols * rows;
  const w = new Float32Array(n * 4);
  const idx = new Uint16Array(n * 4);
  for (let v = 0; v < n; v++) {
    if (v % cols < 5) {
      idx.set([1, 0, 0, 0], v * 4);
      w.set([1, 0, 0, 0], v * 4);
    } else {
      idx.set([2, 1, 0, 0], v * 4);
      w.set([0.5, 0.5, 0, 0], v * 4);
    }
  }
  if (problems.invalid !== undefined) w[problems.invalid * 4] = NaN;
  if (problems.zero !== undefined) w.set([0, 0, 0, 0], problems.zero * 4);
  if (problems.nonNormalized !== undefined) w.set([0.5, 0.2, 0, 0], problems.nonNormalized * 4);
  if (problems.duplicate !== undefined) {
    idx.set([1, 1, 0, 0], problems.duplicate * 4);
    w.set([0.5, 0.5, 0, 0], problems.duplicate * 4);
  }
  const mesh = gridMesh({ cols, rows, bones: 4, weights: w, index: idx });
  if (problems.tooMany !== undefined) {
    // An extra glTF influence set: a 5th influence three.js ignores.
    const extra = new Float32Array(n * 4);
    extra[problems.tooMany * 4] = 0.1;
    mesh.geometry.setAttribute("weights_1", new BufferAttribute(extra, 4));
  }
  const root = modelOf(mesh);
  return { root, mesh, items: collectSkinnedMeshes(root) };
}

const dataOf = (viz: WeightVisualizer, mesh: SkinnedMesh) => {
  const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as Material & { onBeforeCompile: (s: never) => void };
  const shader = fakeShader();
  mat.onBeforeCompile(shader as never);
  return (shader.uniforms.uWvData as { value: { image: { data: Uint8Array } } }).value.image.data;
};

function fakeShader() {
  return { uniforms: UniformsUtils.clone(ShaderLib.lambert.uniforms), vertexShader: ShaderLib.lambert.vertexShader, fragmentShader: ShaderLib.lambert.fragmentShader } as {
    uniforms: Record<string, { value: unknown }>;
    vertexShader: string;
    fragmentShader: string;
  };
}

const uniformsOf = (mesh: SkinnedMesh) => {
  const s = fakeShader();
  ((Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as unknown as { onBeforeCompile: (s: unknown) => void }).onBeforeCompile(s);
  return s.uniforms as Record<string, { value: unknown }>;
};

// ---------- the shader patch ----------

describe("shader patch (three.js r187 Lambert)", () => {
  it("every anchor it hooks into exists, and every hook is applied", () => {
    const s = fakeShader();
    for (const a of ["#include <common>", "#include <begin_vertex>", "#include <skinning_vertex>", "#include <skinnormal_vertex>"]) expect(s.vertexShader).toContain(a);
    expect(s.fragmentShader).toContain("vec4 diffuseColor = vec4( diffuse, opacity );");
    patchShader(s as never, { uWvMode: { value: 0 } });
    expect(s.vertexShader).toContain("uniform int uWvMode;");
    expect(s.vertexShader).toContain("vWvColor = pow(");
    expect(s.vertexShader).toContain("texelFetch(uWvData");
    expect(s.vertexShader.match(/wvSum < 0\.000001\) transformed = vec3\(position\)/g)).toHaveLength(1);
    expect(s.vertexShader.match(/objectNormal = vec3\(normal\)/g)).toHaveLength(1);
    expect(s.fragmentShader).toContain("vec4 diffuseColor = vec4( vWvColor, opacity );");
    expect(s.uniforms.uWvMode).toBeDefined();
  });

  it("the GLSL colours are generated from the same numbers as the TypeScript ones", () => {
    for (const stop of WEIGHT_STOPS) expect(COLORS_GLSL).toContain(`vec3(${stop.map((x) => (Number.isInteger(x) ? `${x}.0` : x)).join(", ")})`);
    expect(weightColor(0)).toEqual([0, 0, 1]);
    expect(weightColor(0.5)).toEqual([0, 1, 0]);
    expect(weightColor(1).map((x) => Math.round(x * 1000) / 1000)).toEqual([1, 0, 0]);
    expect(boneHue(1)).not.toEqual(boneHue(2));
    expect(problemColor(PROBLEM.zero | PROBLEM.invalid)).toEqual(problemColor(PROBLEM.invalid)); // most serious wins
    expect(problemColor(0)).toBeNull();
  });
});

// ---------- modes, bone selection, options ----------

describe("modes and options", () => {
  const MODES: [VizMode, number][] = [
    ["boneWeight", 0],
    ["distribution", 1],
    ["dominant", 2],
    ["heatmap", 3],
    ["problems", 4],
    ["seams", 5],
  ];

  it("every mode only changes uniforms: same material, same program key", async () => {
    const { mesh, items } = model({ zero: 3 });
    const viz = new WeightVisualizer(items);
    await viz.show();
    const mat = mesh.material as Material & { customProgramCacheKey: () => string };
    const key = mat.customProgramCacheKey();
    for (const [mode, id] of MODES) {
      await viz.setOptions({ mode });
      expect(mesh.material).toBe(mat);
      expect(mat.customProgramCacheKey()).toBe(key);
      expect(uniformsOf(mesh).uWvMode.value).toBe(id);
    }
    viz.dispose();
  });

  it("bone selection by name, per mesh (−1 where a mesh lacks the bone); switching updates at once", async () => {
    const a = model().mesh;
    const b = gridMesh({ name: "Other", cols: 2, rows: 1, bones: 2 });
    b.skeleton.bones[1].name = "special";
    const root = modelOf(a, b);
    const viz = new WeightVisualizer(collectSkinnedMeshes(root));
    await viz.show();
    await viz.setOptions({ bone: "bone2" });
    expect(viz.boneIndexFor(a)).toBe(2);
    expect(viz.boneIndexFor(b)).toBe(-1);
    await viz.setOptions({ bone: "special" });
    expect(viz.boneIndexFor(a)).toBe(-1);
    expect(viz.boneIndexFor(b)).toBe(1);
    expect(viz.boneNames()).toEqual(["bone0", "bone1", "bone2", "bone3", "special"]);
    viz.dispose();
  });

  it("heatmap range (sorted), problem overlay and seam threshold reach the shader", async () => {
    const { mesh, items } = model();
    const viz = new WeightVisualizer(items);
    await viz.show();
    await viz.setOptions({ mode: "heatmap", range: [0.9, 0.1], showProblems: true, seamThreshold: 0.3 });
    const u = uniformsOf(mesh);
    expect(u.uWvRange.value).toEqual([0.1, 0.9]);
    expect(u.uWvProblems.value).toBe(true);
    expect(u.uWvSeam.value).toBe(0.3);
    expect(u.uWvWidth.value).toBe(DATA_WIDTH);
    viz.dispose();
  });
});

// ---------- per-vertex data ----------

describe("problem flags", () => {
  it("invalid, zero, non-normalized, too many influences and duplicate bones are marked; clean vertices are not", async () => {
    const { mesh, items } = model({ invalid: 1, zero: 2, nonNormalized: 3, tooMany: 4, duplicate: 11 });
    const viz = new WeightVisualizer(items);
    await viz.show();
    await viz.setOptions({ mode: "problems" });
    const d = dataOf(viz, mesh);
    const flag = (v: number) => d[v * 4];
    expect(flag(1) & PROBLEM.invalid).toBeTruthy();
    expect(flag(2)).toBe(PROBLEM.zero);
    expect(flag(3)).toBe(PROBLEM.nonNormalized);
    expect(flag(4)).toBe(PROBLEM.tooMany);
    expect(flag(11)).toBe(PROBLEM.duplicate);
    for (const v of [0, 5, 6, 10, 19]) expect(flag(v)).toBe(0);
    viz.dispose();
  });

  it("the overlay uses the same flags in any mode; they are computed once", async () => {
    const { mesh, items } = model({ zero: 2 });
    const viz = new WeightVisualizer(items);
    await viz.show();
    await viz.setOptions({ mode: "dominant", showProblems: true });
    expect(dataOf(viz, mesh)[2 * 4]).toBe(PROBLEM.zero);
  });

  it("validator flags match its issues", () => {
    const { root } = model({ invalid: 1, zero: 2 });
    const rep = validateModel(root);
    const f = rep.vertexFlags["Armature/Body"];
    expect(f[1] & PROBLEM.invalid).toBeTruthy();
    expect(f[2]).toBe(PROBLEM.zero);
  });
});

describe("seam detection", () => {
  it("strong at the edge between bones, zero inside uniform areas, half on a half blend", () => {
    const { mesh, items } = model();
    const s = drain(seamStrengthSteps(extractSkin(mesh, items[0].key), buildTopology(mesh.geometry)));
    // Columns 0..3 all bone 1 → 0; column 4 (bone 1) next to column 5 (0.5 / 0.5): 0.5; column 9 uniform blend → 0.
    expect(s[0]).toBe(0);
    expect(s[2]).toBe(0);
    expect(s[4]).toBe(Math.round(0.5 * 255));
    expect(s[5]).toBe(Math.round(0.5 * 255));
    expect(s[9]).toBe(0);
  });

  it("not measured across disconnected parts touching at a point", () => {
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 2, 1, 0, 2, 2, 0]), 3));
    geo.setIndex([0, 1, 2, 3, 4, 5]);
    geo.setAttribute("skinWeight", new BufferAttribute(rows4(Array.from({ length: 6 }, () => [1, 0, 0, 0]), Float32Array), 4));
    geo.setAttribute("skinIndex", new BufferAttribute(rows4([[1, 0, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0], [2, 0, 0, 0], [2, 0, 0, 0], [2, 0, 0, 0]], Uint16Array), 4));
    const mesh = bindMesh(new SkinnedMesh(geo, new MeshBasicMaterial()), 3, "Parts");
    const [{ key }] = collectSkinnedMeshes(modelOf(mesh));
    const s = drain(seamStrengthSteps(extractSkin(mesh, key), buildTopology(geo)));
    expect(Array.from(s)).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it("seams mode fills the texture's second channel", async () => {
    const { mesh, items } = model();
    const viz = new WeightVisualizer(items);
    await viz.show();
    await viz.setOptions({ mode: "seams" });
    const d = dataOf(viz, mesh);
    expect(d[4 * 4 + 1]).toBe(128);
    expect(d[0 * 4 + 1]).toBe(0);
    viz.dispose();
  });
});

// ---------- materials, cleanup, read-only ----------

describe("materials and cleanup", () => {
  it("restore() puts the exact original material back (single and multi-material), show() again works", async () => {
    const { mesh, items } = model();
    const orig = new MeshStandardMaterial();
    mesh.material = orig;
    const viz = new WeightVisualizer(items);
    await viz.show();
    expect(mesh.material).not.toBe(orig);
    viz.restore();
    expect(mesh.material).toBe(orig);
    await viz.show();
    expect((mesh.material as Material).name).toBe("weight-visualizer");
    viz.dispose();
    expect(mesh.material).toBe(orig);

    const m2 = model().mesh;
    const arr = [new MeshStandardMaterial(), new MeshBasicMaterial()];
    m2.material = arr;
    const viz2 = new WeightVisualizer(collectSkinnedMeshes(m2.parent!.parent!));
    await viz2.show();
    expect(Array.isArray(m2.material) && m2.material.length).toBe(2); // material groups still have a material each
    viz2.dispose();
    expect(m2.material).toBe(arr);
    expect(arr.every((m) => m.version === 0)).toBe(true); // originals untouched
  });

  it("dispose() frees every material and texture it created", async () => {
    const { mesh, items } = model();
    const viz = new WeightVisualizer(items);
    await viz.show();
    await viz.setOptions({ mode: "seams" });
    const mat = mesh.material as Material;
    const tex = uniformsOf(mesh).uWvData.value as { addEventListener: (t: string, f: () => void) => void };
    let freed = 0;
    mat.addEventListener("dispose", () => freed++);
    tex.addEventListener("dispose", () => freed++);
    viz.dispose();
    expect(freed).toBe(2);
    viz.dispose(); // twice is harmless
    await expect(viz.setOptions({ mode: "dominant" })).rejects.toThrow(/disposed/);
  });

  it("setMeshes switches meshes: the old ones get their materials back, their resources are freed", async () => {
    const a = model();
    const b = model();
    const origA = a.mesh.material;
    const viz = new WeightVisualizer(a.items);
    await viz.show();
    const matA = a.mesh.material as Material;
    let freed = false;
    matA.addEventListener("dispose", () => (freed = true));
    await viz.setMeshes(b.items);
    expect(a.mesh.material).toBe(origA);
    expect(freed).toBe(true);
    expect((b.mesh.material as Material).name).toBe("weight-visualizer");
    viz.dispose();
  });

  it("dispose while per-vertex data is being computed: stops quietly, originals back", async () => {
    const cols = 300;
    const mesh = gridMesh({ cols, rows: cols, bones: 3 });
    const orig = mesh.material;
    const viz = new WeightVisualizer(collectSkinnedMeshes(modelOf(mesh)));
    const p = viz.setOptions({ mode: "seams" });
    viz.dispose();
    await expect(p).resolves.toBeUndefined();
    expect(mesh.material).toBe(orig);
  });
});

describe("read-only", () => {
  it("no skin array, version, flag, geometry attribute or history changes in any mode", async () => {
    const { root, mesh, items } = model({ invalid: 1, zero: 2, nonNormalized: 3, tooMany: 4, duplicate: 11 });
    const h = new WeightHistory();
    // One real history step first.
    const data = extractSkin(mesh, items[0].key);
    h.apply("Normalize", [{ mesh, result: repairSkin(data, ["normalize"], null) }]);
    const snap = skinSnapshot(root);
    const attrs = Object.keys(mesh.geometry.attributes);
    const info = h.info();
    const viz = new WeightVisualizer(items);
    await viz.show();
    for (const mode of ["boneWeight", "distribution", "dominant", "heatmap", "problems", "seams"] as VizMode[]) await viz.setOptions({ mode, bone: "bone1", showProblems: true });
    await viz.invalidate();
    viz.dispose();
    expect(skinSnapshot(root)).toEqual(snap);
    expect(Object.keys(mesh.geometry.attributes)).toEqual(attrs); // no colour attribute added
    expect(h.info()).toEqual(info);
    // The history's fingerprint still matches: undo works.
    expect(h.undo()?.label).toBe("Normalize");
  });

  it("invalidate() after a repair recomputes the flags", async () => {
    const { mesh, items } = model({ zero: 2, nonNormalized: 3 });
    const viz = new WeightVisualizer(items);
    await viz.show();
    await viz.setOptions({ mode: "problems" });
    expect(dataOf(viz, mesh)[3 * 4]).toBe(PROBLEM.nonNormalized);
    const h = new WeightHistory();
    h.apply("Normalize", [{ mesh, result: repairSkin(extractSkin(mesh, items[0].key), ["normalize"], null) }]);
    await viz.invalidate();
    expect(dataOf(viz, mesh)[3 * 4]).toBe(0);
    expect(dataOf(viz, mesh)[2 * 4]).toBe(PROBLEM.zero); // not repairable by Normalize: still marked
    viz.dispose();
  });
});

describe("large meshes", () => {
  for (const [label, cols, rows] of [
    ["500,000", 1000, 500],
    ["1,000,000", 1000, 1000],
  ] as const)
    it(`${label} vertices: problems + seams data in slices, measured`, { timeout: 180000 }, async () => {
      const n = cols * rows;
      const w = new Float32Array(n * 4);
      const idx = new Uint16Array(n * 4);
      for (let v = 0; v < n; v++) {
        idx.set([v % cols < cols / 2 ? 1 : 2, 0, 0, 0], v * 4);
        w.set([1, 0, 0, 0], v * 4);
        if (v % 1000 === 0) w.set([0, 0, 0, 0], v * 4);
      }
      const mesh = gridMesh({ cols, rows, bones: 3, weights: w, index: idx });
      const viz = new WeightVisualizer(collectSkinnedMeshes(modelOf(mesh)));
      let last = performance.now();
      let worst = 0;
      const timer = setInterval(() => {
        const now = performance.now();
        worst = Math.max(worst, now - last);
        last = now;
      }, 5);
      let t0 = performance.now();
      await viz.show();
      const tShow = performance.now() - t0;
      t0 = performance.now();
      await viz.setOptions({ mode: "problems" });
      const tFlags = performance.now() - t0;
      t0 = performance.now();
      await viz.setOptions({ mode: "seams" });
      const tSeams = performance.now() - t0;
      t0 = performance.now();
      await viz.setOptions({ mode: "boneWeight", bone: "bone2" });
      const tSwitch = performance.now() - t0;
      clearInterval(timer);
      const d = dataOf(viz, mesh);
      expect(d[0]).toBe(PROBLEM.zero);
      expect(d.length).toBe(DATA_WIDTH * Math.ceil(n / DATA_WIDTH) * 4);
      console.info(
        `[perf] visualizer ${label} vertices: show ${tShow.toFixed(0)} ms, problem flags ${tFlags.toFixed(0)} ms, seams (incl. topology) ${tSeams.toFixed(0)} ms, mode/bone switch ${tSwitch.toFixed(1)} ms, longest event-loop gap ${worst.toFixed(0)} ms, data texture ${(d.length / 1e6).toFixed(1)} MB`,
      );
      expect(tSwitch).toBeLessThan(5);
      viz.dispose();
    });
});
