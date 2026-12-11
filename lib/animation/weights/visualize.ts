/**
 * Weight visualizer: shows skin weights on skinned meshes without changing
 * them.
 *
 * GPU: one material per mesh (MeshLambertMaterial patched with
 * onBeforeCompile, as the wind / cloth effects do) computes the colour in the
 * vertex shader from the mesh's own skinIndex / skinWeight attributes, after
 * skinning, so it follows animation. Per-vertex data the GPU cannot work out
 * (problem flags from the validator, seam strength from the neighbours) goes
 * into a small RGBA8 DataTexture read with texelFetch by gl_VertexID — the
 * geometry gets no new attribute and is never copied.
 *
 * Switching mode, bone, range, overlay or seam threshold only changes
 * uniforms: no new shader program, no new material.
 *
 * Read-only: skinIndex / skinWeight, geometry, skeleton and WeightHistory are
 * never written. The original materials are put back by restore() / dispose(),
 * which also disposes everything the visualizer created.
 */
import { DataTexture, MeshLambertMaterial, NearestFilter, RGBAFormat, UnsignedByteType, type Material, type SkinnedMesh, type WebGLProgramParametersWithUniforms } from "three";
import { INFLUENCES } from "./types";
import type { MeshKey, SkinData, Tolerances } from "./types";
import { COLORS_GLSL } from "./colors";
import { validateMeshesSteps } from "./validate";
import { extractSkin } from "./repair";
import { unsignedMax } from "./numeric";
import { type Topology, topologySteps, geometryArrays } from "./topology";
import { CHUNK, Cancelled, type Steps, drive } from "./progress";

export type VizMode = "boneWeight" | "distribution" | "dominant" | "heatmap" | "problems" | "seams";
const MODE_ID: Record<VizMode, number> = { boneWeight: 0, distribution: 1, dominant: 2, heatmap: 3, problems: 4, seams: 5 };

export interface VizOptions {
  mode: VizMode;
  /** Bone to inspect (by name; each mesh finds it in its own skeleton). */
  bone: string | null;
  /** Heatmap: weights below [0] are "low", above [1] "high". */
  range: [number, number];
  /** Draw problem vertices over any mode. */
  showProblems: boolean;
  /** Seams: weight-distribution difference (0–1) above which a vertex counts as a seam. */
  seamThreshold: number;
}

export const DEFAULT_VIZ: VizOptions = { mode: "boneWeight", bone: null, range: [0.25, 0.75], showProblems: false, seamThreshold: 0.5 };

/** Texture width: data for vertex v is at (v % W, v / W). */
export const DATA_WIDTH = 2048;

// ---------- per-vertex data (CPU, in steps) ----------

/**
 * Seam strength per vertex: the largest difference between its weight
 * distribution and a neighbour's (half the L1 distance of bone → weight maps,
 * 0 = same, 1 = no bone in common), over edge neighbours and seam twins —
 * not across disconnected parts. 0–255.
 */
export function* seamStrengthSteps(data: SkinData, topo: Topology): Steps<Uint8Array> {
  const n = data.weight.length / INFLUENCES;
  // Read in the same slices as the rest (decoding the whole mesh up front was one long pause on large meshes).
  // Same values as decodeSkin: q / max for normalized integers.
  const max = data.weightLayout.normalized ? unsignedMax(data.weightLayout.kind) : 0;
  const src = data.weight;
  // Each vertex as at most 4 (bone, weight) pairs with every bone once (duplicates merged); bone −1 = empty.
  const B = new Float64Array(n * INFLUENCES);
  const X = new Float64Array(n * INFLUENCES);
  for (let v = 0; v < n; v++) {
    if (v % CHUNK === 0) yield { phase: "seams: weights", done: v, total: n, frac: v / n / 2 };
    const o = v * INFLUENCES;
    B[o] = B[o + 1] = B[o + 2] = B[o + 3] = -1;
    let m = 0;
    for (let k = 0; k < INFLUENCES; k++) {
      const w = max > 0 ? src[o + k] / max : src[o + k];
      if (!(w > 0)) continue; // zero, negative, NaN: no influence
      const b = data.index[o + k];
      let j = 0;
      while (j < m && B[o + j] !== b) j++;
      if (j === m) {
        B[o + m] = b;
        X[o + m] = 0;
        m++;
      }
      X[o + j] += w;
    }
  }
  /** Half the L1 distance between two vertices' bone → weight maps: 0 same, 1 nothing in common. */
  const dist = (a: number, b: number) => {
    const oa = a * INFLUENCES, ob = b * INFLUENCES;
    let s = 0;
    for (let i = 0; i < INFLUENCES && B[oa + i] >= 0; i++) {
      let wb = 0;
      for (let j = 0; j < INFLUENCES && B[ob + j] >= 0; j++) if (B[ob + j] === B[oa + i]) wb = X[ob + j];
      s += Math.abs(X[oa + i] - wb);
    }
    for (let j = 0; j < INFLUENCES && B[ob + j] >= 0; j++) {
      let onA = false;
      for (let i = 0; i < INFLUENCES && B[oa + i] >= 0; i++) if (B[oa + i] === B[ob + j]) onA = true;
      if (!onA) s += X[ob + j];
    }
    return Number.isFinite(s) ? Math.min(1, s / 2) : 1;
  };
  const out = new Uint8Array(n);
  for (let v = 0; v < n; v++) {
    if (v % (CHUNK / 4) === 0) yield { phase: "seams", done: v, total: n, frac: 0.5 + v / n / 2 };
    let m = 0;
    for (let e = topo.adjStart[v]; e < topo.adjStart[v + 1]; e++) m = Math.max(m, dist(v, topo.adj[e]));
    for (let e = topo.seamStart[v]; e < topo.seamStart[v + 1]; e++) m = Math.max(m, dist(v, topo.seam[e]));
    out[v] = Math.round(m * 255);
  }
  return out;
}

// ---------- the shader patch ----------

const VERTEX_HEAD = `
uniform int uWvMode;
uniform float uWvBone;
uniform vec2 uWvRange;
uniform bool uWvProblems;
uniform float uWvSeam;
uniform sampler2D uWvData;
uniform int uWvWidth;
varying vec3 vWvColor;
${COLORS_GLSL}
`;

const VERTEX_BODY = `
  {
    vec4 wvW = vec4(0.0);
    vec4 wvI = vec4(0.0);
    #ifdef USE_SKINNING
      wvW = skinWeight;
      wvI = skinIndex;
    #endif
    float wvBoneW = 0.0;
    float wvMax = -1.0;
    float wvMaxBone = -1.0;
    float wvCount = 0.0;
    for (int k = 0; k < 4; k++) {
      float w = wvW[k];
      if (abs(wvI[k] - uWvBone) < 0.5) wvBoneW += w;
      if (w > wvMax) { wvMax = w; wvMaxBone = wvI[k]; }
      if (w > 0.000001) wvCount += 1.0;
    }
    vec4 wvD = texelFetch(uWvData, ivec2(gl_VertexID % uWvWidth, gl_VertexID / uWvWidth), 0);
    int wvFlags = int(wvD.r * 255.0 + 0.5);
    float wvSeamV = wvD.g;
    vec3 c = vec3(0.6);
    if (uWvMode == 0) c = wvGradient(wvBoneW);
    else if (uWvMode == 1) {
      vec3 pal = wvCount < 1.5 ? vec3(0.25, 0.45, 0.95) : wvCount < 2.5 ? vec3(0.2, 0.8, 0.35) : wvCount < 3.5 ? vec3(0.98, 0.8, 0.15) : vec3(0.95, 0.25, 0.2);
      c = mix(pal * 0.45, pal, clamp(wvMax, 0.0, 1.0));
    } else if (uWvMode == 2) c = wvHue(wvMaxBone) * (0.4 + 0.6 * clamp(wvMax, 0.0, 1.0));
    else if (uWvMode == 3) {
      float t = clamp((wvBoneW - uWvRange.x) / max(uWvRange.y - uWvRange.x, 0.000001), 0.0, 1.0);
      c = wvBoneW < uWvRange.x ? vec3(0.15, 0.3, 0.85) : wvBoneW > uWvRange.y ? vec3(0.95, 0.25, 0.15) : mix(vec3(0.2, 0.75, 0.3), vec3(0.95, 0.85, 0.2), t);
    } else if (uWvMode == 4) c = vec3(0.55);
    else c = wvSeamV >= uWvSeam ? vec3(1.0, 0.35, 0.0) : vec3(0.35 + 0.35 * wvSeamV / max(uWvSeam, 0.001));
    if ((uWvProblems || uWvMode == 4) && wvFlags != 0) c = wvProblem(wvFlags);
    // Colours are display (sRGB) colours: to linear, so the renderer's output conversion shows them as meant.
    vWvColor = pow(clamp(c, 0.0, 1.0), vec3(2.2));
  }
`;

/**
 * A vertex whose weights add up to 0 (or NaN / Infinity) is skinned to the
 * origin or to nowhere: in the visualizer it stays at its rest position, so
 * its problem colour shows where the vertex is. (Display only.)
 */
const REST_IF_UNSKINNABLE = `
  #ifdef USE_SKINNING
  {
    float wvSum = skinWeight.x + skinWeight.y + skinWeight.z + skinWeight.w;
    if (isnan(wvSum) || isinf(wvSum) || wvSum < 0.000001) transformed = vec3(position);
  }
  #endif
`;

/** Patch a Lambert shader into the weight view (exported for tests). */
export function patchShader(shader: WebGLProgramParametersWithUniforms, uniforms: Record<string, { value: unknown }>) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>\n${VERTEX_HEAD}`)
    .replace("#include <begin_vertex>", `#include <begin_vertex>\n${VERTEX_BODY}`)
    .replace("#include <skinnormal_vertex>", `#include <skinnormal_vertex>\n${REST_IF_UNSKINNABLE.replace("transformed = vec3(position)", "objectNormal = vec3(normal)")}`)
    .replace("#include <skinning_vertex>", `#include <skinning_vertex>\n${REST_IF_UNSKINNABLE}`);
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vWvColor;")
    .replace("vec4 diffuseColor = vec4( diffuse, opacity );", "vec4 diffuseColor = vec4( vWvColor, opacity );");
}

// ---------- the visualizer ----------

interface Entry {
  mesh: SkinnedMesh;
  key: MeshKey;
  original: Material | Material[];
  material: MeshLambertMaterial;
  texture: DataTexture;
  data: Uint8Array;
  uniforms: {
    uWvMode: { value: number };
    uWvBone: { value: number };
    uWvRange: { value: [number, number] };
    uWvProblems: { value: boolean };
    uWvSeam: { value: number };
    uWvData: { value: DataTexture };
    uWvWidth: { value: number };
  };
  flagsReady: boolean;
  seamsReady: boolean;
}

export class WeightVisualizer {
  private entries: Entry[] = [];
  private opts: VizOptions = { ...DEFAULT_VIZ };
  private shown = false;
  private disposed = false;
  private tol: Partial<Tolerances>;

  constructor(meshes: { mesh: SkinnedMesh; key: MeshKey }[], options: { tolerances?: Partial<Tolerances> } = {}) {
    this.tol = options.tolerances ?? {};
    this.setMeshesNow(meshes);
  }

  get options(): Readonly<VizOptions> {
    return this.opts;
  }

  /** All bone names of the meshes (for the bone picker), in skeleton order, without repeats. */
  boneNames(): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const e of this.entries)
      for (const b of e.mesh.skeleton?.bones ?? [])
        if (b && !seen.has(b.name)) {
          seen.add(b.name);
          out.push(b.name);
        }
    return out;
  }

  private setMeshesNow(meshes: { mesh: SkinnedMesh; key: MeshKey }[]) {
    for (const { mesh, key } of meshes) {
      const n = mesh.geometry.getAttribute("position")?.count ?? 0;
      const rows = Math.max(1, Math.ceil(n / DATA_WIDTH));
      const data = new Uint8Array(DATA_WIDTH * rows * 4);
      const texture = new DataTexture(data, DATA_WIDTH, rows, RGBAFormat, UnsignedByteType);
      texture.magFilter = texture.minFilter = NearestFilter;
      texture.generateMipmaps = false;
      texture.needsUpdate = true;
      const uniforms: Entry["uniforms"] = {
        uWvMode: { value: 0 },
        uWvBone: { value: -1 },
        uWvRange: { value: [0.25, 0.75] },
        uWvProblems: { value: false },
        uWvSeam: { value: 0.5 },
        uWvData: { value: texture },
        uWvWidth: { value: DATA_WIDTH },
      };
      const src = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const material = new MeshLambertMaterial({ side: src?.side ?? 0 });
      material.name = "weight-visualizer";
      material.onBeforeCompile = (shader) => patchShader(shader, uniforms);
      material.customProgramCacheKey = () => "weight-visualizer-v1";
      this.entries.push({ mesh, key, original: mesh.material, material, texture, data, uniforms, flagsReady: false, seamsReady: false });
    }
  }

  /** Switch to other meshes (e.g. another model selected): the old ones get their materials back. */
  async setMeshes(meshes: { mesh: SkinnedMesh; key: MeshKey }[]) {
    const wasShown = this.shown;
    this.releaseAll();
    this.setMeshesNow(meshes);
    if (wasShown) await this.show();
  }

  /** Put the visualization materials on the meshes (the originals are kept). */
  async show() {
    if (this.disposed) throw new Error("visualizer disposed");
    await this.prepare();
    for (const e of this.entries) {
      e.mesh.material = Array.isArray(e.original) ? e.original.map(() => e.material) : e.material;
    }
    this.shown = true;
    this.pushUniforms();
  }

  /** Put the original materials back (the visualizer can be shown again). */
  restore() {
    for (const e of this.entries) e.mesh.material = e.original;
    this.shown = false;
  }

  get isShown() {
    return this.shown;
  }

  /** Change mode / bone / range / overlay / seam threshold. Computes per-vertex data the first time a mode needs it. */
  async setOptions(o: Partial<VizOptions>) {
    if (this.disposed) throw new Error("visualizer disposed");
    this.opts = { ...this.opts, ...o, range: o.range ? [Math.min(o.range[0], o.range[1]), Math.max(o.range[0], o.range[1])] : this.opts.range };
    await this.prepare();
    this.pushUniforms();
  }

  private pushUniforms() {
    for (const e of this.entries) {
      const u = e.uniforms;
      u.uWvMode.value = MODE_ID[this.opts.mode];
      u.uWvBone.value = this.opts.bone ? (e.mesh.skeleton?.bones ?? []).findIndex((b) => b?.name === this.opts.bone) : -1;
      u.uWvRange.value = [...this.opts.range];
      u.uWvProblems.value = this.opts.showProblems;
      u.uWvSeam.value = this.opts.seamThreshold;
    }
  }

  /** Bone index used for a mesh (−1 if that mesh has no such bone). For tests / UI. */
  boneIndexFor(mesh: SkinnedMesh) {
    return this.entries.find((e) => e.mesh === mesh)?.uniforms.uWvBone.value ?? -1;
  }

  /** Compute what the current mode needs (once per mesh), in 8 ms slices. Stops quietly if disposed meanwhile. */
  private async prepare() {
    try {
      await this.prepareData();
    } catch (e) {
      if (!(e instanceof Cancelled)) throw e;
    }
  }

  private async prepareData() {
    const needFlags = this.opts.mode === "problems" || this.opts.showProblems;
    const needSeams = this.opts.mode === "seams";
    for (const e of this.entries) {
      if (needFlags && !e.flagsReady) {
        const rep = await drive(validateMeshesSteps([{ mesh: e.mesh, key: e.key }], { tolerances: this.tol, maxIssues: 0 }), { isCancelled: () => this.disposed });
        if (this.disposed) return;
        const f = rep.vertexFlags[e.key.path];
        for (let v = 0; v < f.length; v++) e.data[v * 4] = f[v];
        e.flagsReady = true;
        e.texture.needsUpdate = true;
      }
      if (needSeams && !e.seamsReady) {
        const { positions, index } = geometryArrays(e.mesh.geometry);
        const topo = await drive(topologySteps(positions, index), { isCancelled: () => this.disposed });
        const skin = extractSkin(e.mesh, e.key);
        const s = await drive(seamStrengthSteps(skin, topo), { isCancelled: () => this.disposed });
        if (this.disposed) return;
        for (let v = 0; v < s.length; v++) e.data[v * 4 + 1] = s[v];
        e.seamsReady = true;
        e.texture.needsUpdate = true;
      }
    }
  }

  /**
   * The weights changed (a repair, undo or paint): per-vertex data is
   * recomputed the next time a mode needs it (the GPU part follows by itself).
   */
  async invalidate() {
    for (const e of this.entries) e.flagsReady = e.seamsReady = false;
    for (const e of this.entries) e.data.fill(0);
    // Hidden: recomputed when shown again (show() prepares), not after every repair.
    if (this.shown) await this.prepare();
    for (const e of this.entries) e.texture.needsUpdate = true;
  }

  private releaseAll() {
    for (const e of this.entries) {
      e.mesh.material = e.original;
      e.material.dispose();
      e.texture.dispose();
    }
    this.entries = [];
    this.shown = false;
  }

  /** Restore the original materials and free everything the visualizer created. */
  dispose() {
    if (this.disposed) return;
    this.releaseAll();
    this.disposed = true;
  }
}
