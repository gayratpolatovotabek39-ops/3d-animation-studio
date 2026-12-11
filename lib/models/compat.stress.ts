/**
 * Compatibility run on genuine model files (not part of npm test):
 *
 *   MODELS_DIR=/path/a,/path/b npm run stress -- compat
 *
 * For every .glb / .gltf / .fbx under the folders (public/models by default) it
 * imports the file the way the app does (parseBuffer: GLTFLoader / FBXLoader),
 * sizes it (Box3 — what crashed on bad bone indices), and on every skinned model
 * runs a real WeightRepairSession: validate, all six repairs (one undo step each
 * at most), undo all / redo all, Restore Original (byte-identical), all six
 * visualization modes, save + reload of the repairs (byte-identical), and
 * animation playback after the repair. Materials, textures, geometry and clips
 * must be unchanged by all of it.
 *
 * Uncompressed GLBs are also re-imported as two broken variants made from the
 * file's own bytes: every joint unnamed, and weighted influences on joints that
 * do not exist.
 *
 * COMPAT_OUT=file.json writes the results.
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, extname, basename } from "node:path";
import { describe, expect, it } from "vitest";
import { AnimationMixer, Box3, BufferAttribute, type Material, type Mesh, type Object3D, type SkinnedMesh, type Texture } from "three";
import { parseBuffer } from "./modelLoader";
import { findInvalidBoneIndices } from "./skinSafety";
import { DEFAULT_PARAMS, type RepairKind, WeightRepairSession } from "@/lib/animation/weights/session";
import { WeightJobRunner, inProcessWorker } from "@/lib/animation/weights/runner";
import { applyWeightOverride, overrideRecipe } from "@/lib/animation/weights/override";
import { applyAutoRigAsync, estimateJoints, hasOwnSkeleton } from "@/lib/animation/autoRig";
import type { VizMode } from "@/lib/animation/weights/visualize";

const DIRS = (process.env.MODELS_DIR ?? "public/models").split(",").filter(Boolean);
const KINDS: RepairKind[] = ["removeInvalid", "normalize", "limit", "zero", "smooth", "mirror"];
const MODES: VizMode[] = ["boneWeight", "distribution", "dominant", "heatmap", "problems", "seams"];
const RECIPE = "own:";

function files(dir: string): string[] {
  const out: string[] = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...files(p));
    else if ([".glb", ".gltf", ".fbx"].includes(extname(n).toLowerCase())) out.push(p);
  }
  return out.sort();
}

// ---------- GLB editing (variants made from the file's own bytes) ----------

function readGlb(buf: ArrayBuffer) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546c67) return null;
  const jsonLen = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen)));
  const binStart = 20 + jsonLen;
  const bin = binStart + 8 <= buf.byteLength ? new Uint8Array(buf.slice(binStart + 8, binStart + 8 + dv.getUint32(binStart, true))) : new Uint8Array(0);
  return { json, bin };
}

function writeGlb(json: unknown, bin: Uint8Array): ArrayBuffer {
  let j = new TextEncoder().encode(JSON.stringify(json));
  if (j.length % 4) {
    const p = new Uint8Array(j.length + 4 - (j.length % 4)).fill(0x20);
    p.set(j);
    j = p;
  }
  const binLen = bin.length + ((4 - (bin.length % 4)) % 4);
  const total = 12 + 8 + j.length + (bin.length ? 8 + binLen : 0);
  const out = new ArrayBuffer(total);
  const dv = new DataView(out);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, j.length, true);
  dv.setUint32(16, 0x4e4f534a, true);
  new Uint8Array(out, 20, j.length).set(j);
  if (bin.length) {
    dv.setUint32(20 + j.length, binLen, true);
    dv.setUint32(24 + j.length, 0x004e4942, true);
    new Uint8Array(out, 28 + j.length).set(bin);
  }
  return out;
}

type Gltf = { nodes?: { name?: string }[]; skins?: { joints: number[] }[]; meshes?: { primitives: { attributes: Record<string, number> }[] }[]; accessors?: { bufferView?: number; byteOffset?: number; componentType: number; count: number }[]; bufferViews?: { byteOffset?: number; byteStride?: number; extensions?: unknown }[]; extensionsUsed?: string[] };

/**
 * Node has no image decoder: embedded textures make GLTFLoader throw here (not in a browser).
 * For this run only, images are dropped from the JSON (materials keep their other settings);
 * textures are covered by the browser test.
 */
function withoutImages(buf: ArrayBuffer): ArrayBuffer {
  const g = readGlb(buf);
  if (!g) return buf;
  const json = g.json as Gltf & { images?: unknown[]; textures?: unknown[]; materials?: Record<string, unknown>[] };
  if (!json.images?.length) return buf;
  delete json.images;
  delete json.textures;
  const strip = (o: unknown): unknown => {
    if (Array.isArray(o)) return o.map(strip);
    if (o && typeof o === "object") return Object.fromEntries(Object.entries(o).filter(([k]) => !/Texture$/.test(k)).map(([k, v]) => [k, strip(v)]));
    return o;
  };
  json.materials = strip(json.materials) as Record<string, unknown>[];
  return writeGlb(json, g.bin);
}

/** Every skin joint loses its name. */
function unnamedVariant(buf: ArrayBuffer): ArrayBuffer | null {
  const g = readGlb(buf);
  if (!g) return null;
  const json = g.json as Gltf;
  if (!json.skins?.length) return null;
  for (const s of json.skins) for (const j of s.joints) delete json.nodes![j].name;
  return writeGlb(json, g.bin);
}

/** Every 50th vertex of every skinned primitive: its first (weighted) joint points past the skeleton. */
function badIndexVariant(buf: ArrayBuffer): ArrayBuffer | null {
  const g = readGlb(buf);
  if (!g) return null;
  const json = g.json as Gltf;
  if (!json.skins?.length || json.extensionsUsed?.some((e) => /meshopt|draco/i.test(e))) return null;
  const dv = new DataView(g.bin.buffer);
  let changed = 0;
  for (const m of json.meshes ?? [])
    for (const p of m.primitives) {
      const ai = p.attributes.JOINTS_0;
      if (ai === undefined) continue;
      const a = json.accessors![ai];
      if (a.bufferView === undefined) continue;
      const bv = json.bufferViews![a.bufferView];
      const size = a.componentType === 5121 ? 1 : 2;
      const stride = bv.byteStride ?? size * 4;
      const base = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
      const bad = size === 1 ? 250 : 60000;
      for (let v = 0; v < a.count; v += 50) {
        const at = base + v * stride;
        if (size === 1) dv.setUint8(at, bad);
        else dv.setUint16(at, bad, true);
        changed++;
      }
    }
  return changed ? writeGlb(json, g.bin) : null;
}

// ---------- checks ----------

function skinBytes(root: Object3D): string {
  const parts: number[] = [];
  root.traverse((o) => {
    const m = o as SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    for (const n of ["skinIndex", "skinWeight"]) {
      const a = m.geometry.getAttribute(n) as BufferAttribute & { data?: { array: ArrayBufferView } };
      const arr = (a.data?.array ?? a.array) as ArrayBufferView;
      const b = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
      let h = 2166136261;
      for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 16777619);
      parts.push(h >>> 0);
    }
  });
  return parts.join(",");
}

/** Materials, textures, geometry positions and clips: what must survive weight repair untouched. */
function assets(root: Object3D, clips: { name: string; tracks: unknown[]; duration: number }[]) {
  const mats = new Set<string>();
  const tex = new Set<string>();
  let posHash = 2166136261;
  root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    for (const mat of ([] as Material[]).concat(m.material as Material)) {
      mats.add(mat.uuid);
      for (const v of Object.values(mat)) if ((v as Texture)?.isTexture) tex.add((v as Texture).uuid);
    }
    const p = m.geometry.getAttribute("position");
    for (let i = 0; i < p.count; i += Math.max(1, Math.floor(p.count / 500))) posHash = Math.imul(posHash ^ Math.round(p.getX(i) * 1e6) ^ Math.round(p.getY(i) * 1e6), 16777619);
  });
  return JSON.stringify({ mats: [...mats].sort(), tex: [...tex].sort(), posHash: posHash >>> 0, clips: clips.map((c) => [c.name, c.tracks.length, c.duration]) });
}

interface Result {
  file: string;
  variant: string;
  ok: boolean;
  skinnedMeshes: number;
  vertices: number;
  bones: number;
  clips: number;
  invalidBeforeRepair: number;
  steps: Record<string, number>;
  ms: number;
  notes: string[];
  error?: string;
}

const results: Result[] = [];
const imagesDropped: string[] = [];

async function check(file: string, variant: string, buf: ArrayBuffer, autoRig = false): Promise<Result> {
  const t0 = performance.now();
  const r: Result = { file, variant, ok: false, skinnedMeshes: 0, vertices: 0, bones: 0, clips: 0, invalidBeforeRepair: 0, steps: {}, ms: 0, notes: [] };
  const format = extname(file).toLowerCase() === ".fbx" ? "fbx" : "gltf";
  const warn = console.warn;
  console.warn = (...a: unknown[]) => r.notes.push(a.map(String).join(" ").slice(0, 200));
  try {
    const parsed = await parseBuffer(buf, { format, name: basename(file) });
    const { scene, animations } = parsed;
    // Auto-rigged character: the app's own auto-rig on a static model (as Rig Studio does).
    let recipe = RECIPE;
    const prepare = async (root: Object3D) => {
      if (!autoRig) return;
      const joints = estimateJoints(root);
      if (!(await applyAutoRigAsync(root, joints))) throw new Error("auto-rig did not rig the model");
      recipe = overrideRecipe({ autoRigged: true, joints });
    };
    await prepare(scene);
    r.clips = animations.length;
    const box = new Box3().setFromObject(scene);
    if (!box.isEmpty() && !(Number.isFinite(box.min.y) && Number.isFinite(box.max.y))) throw new Error("import size is not finite");
    const meshes: SkinnedMesh[] = [];
    scene.traverse((o) => (o as SkinnedMesh).isSkinnedMesh && meshes.push(o as SkinnedMesh));
    r.skinnedMeshes = meshes.length;
    r.vertices = meshes.reduce((a, m) => a + m.geometry.getAttribute("position").count, 0);
    r.bones = new Set(meshes.flatMap((m) => m.skeleton.bones)).size;
    const names = [...new Set(meshes.flatMap((m) => m.skeleton.bones))].map((b) => b.name);
    if (names.some((n) => !n)) throw new Error("a bone has no name after import");
    if (new Set(names).size !== names.length) r.notes.push(`repeated bone names in the file: ${names.length - new Set(names).size}`);
    r.invalidBeforeRepair = findInvalidBoneIndices(scene).reduce((a, x) => a + x.vertices, 0);
    if (!meshes.length) {
      r.ok = true;
      return r;
    }
    const before = assets(scene, animations);
    const original = skinBytes(scene);

    const runner = new WeightJobRunner({ createWorker: () => inProcessWorker() });
    const s = await WeightRepairSession.create(scene, { recipe, runner });
    await s.validate();
    if (!s.state.report) throw new Error("no validation report");
    for (const k of KINDS) {
      const n0 = s.history.info().undo.length;
      await s.run(k, DEFAULT_PARAMS);
      if (s.state.error) throw new Error(`${k}: ${s.state.error}`);
      const added = s.history.info().undo.length - n0;
      if (added > 1) throw new Error(`${k} added ${added} history steps`);
      r.steps[k] = added;
    }
    if (variant === "bad-indices" && findInvalidBoneIndices(scene).length) throw new Error("invalid bone indices survived Remove Invalid");
    const repaired = skinBytes(scene);
    const steps = s.history.info().undo.length;
    for (let i = 0; i < steps; i++) await s.undo();
    if (skinBytes(scene) !== original) throw new Error("undo all did not give the original weights");
    for (let i = 0; i < steps; i++) await s.redo();
    if (skinBytes(scene) !== repaired) throw new Error("redo all did not give the repaired weights");
    await s.showViz(true);
    for (const mode of MODES) {
      await s.setViz({ mode });
      if (s.state.error) throw new Error(`viz ${mode}: ${s.state.error}`);
    }
    if (skinBytes(scene) !== repaired) throw new Error("visualization changed the weights");
    await s.showViz(false);

    const ref = steps ? await s.buildSave() : undefined;
    if (ref) {
      const again = await parseBuffer(buf, { format, name: basename(file) });
      await prepare(again.scene);
      const st = await applyWeightOverride(again.scene, ref, recipe);
      if (st.state !== "applied") throw new Error(`reload: saved repairs ${st.state}${"reason" in st ? `: ${st.reason}` : ""}`);
      if (skinBytes(again.scene) !== repaired) throw new Error("reload did not give the repaired weights");
    }

    if (animations.length) {
      const mixer = new AnimationMixer(scene);
      mixer.clipAction(animations[0]).play();
      for (const t of [0.1, 0.5, 1.0]) {
        mixer.setTime(Math.min(t, animations[0].duration * 0.99));
        scene.updateMatrixWorld(true);
        for (const m of meshes) {
          m.computeBoundingSphere();
          if (!Number.isFinite(m.boundingSphere!.radius)) throw new Error(`animation after repair: non-finite pose on ${m.name}`);
        }
      }
      mixer.stopAllAction();
    }

    await s.restoreOriginal();
    if (skinBytes(scene) !== original) throw new Error("Restore Original is not byte-identical");
    if (assets(scene, animations) !== before) throw new Error("materials, textures, geometry or clips changed");
    s.dispose();
    r.ok = true;
  } catch (e) {
    r.error = e instanceof Error ? e.message : String(e);
  } finally {
    console.warn = warn;
    r.ms = Math.round(performance.now() - t0);
  }
  return r;
}

describe("genuine model files", () => {
  const list = DIRS.flatMap(files);
  it(`${list.length} files`, { timeout: 60 * 60_000 }, async () => {
    for (const file of list) {
      const raw = readFileSync(file);
      let buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer;
      if (extname(file).toLowerCase() === ".glb") {
        const lean = withoutImages(buf);
        if (lean !== buf) imagesDropped.push(basename(file));
        buf = lean;
      }
      results.push(await check(file, "as is", buf));
      // Static characters (monsters, people without a skeleton): auto-rig them.
      if (/monsters|people/.test(file) || process.env.COMPAT_AUTORIG === "all") {
        const probe = await parseBuffer(buf, { format: extname(file).toLowerCase() === ".fbx" ? "fbx" : "gltf", name: basename(file) });
        if (!hasOwnSkeleton(probe.scene)) results.push(await check(file, "auto-rigged", buf, true));
      }
      if (extname(file).toLowerCase() === ".glb") {
        const un = unnamedVariant(buf);
        if (un) results.push(await check(file, "unnamed bones", un));
        const bad = badIndexVariant(buf);
        if (bad) results.push(await check(file, "bad-indices", bad));
      }
    }
    const rows = results.map((x) => `${x.ok ? "ok  " : "FAIL"} ${basename(x.file).padEnd(28)} ${x.variant.padEnd(14)} skinned ${String(x.skinnedMeshes).padStart(2)}  verts ${String(x.vertices).padStart(7)}  bones ${String(x.bones).padStart(3)}  clips ${String(x.clips).padStart(2)}  invalid ${String(x.invalidBeforeRepair).padStart(5)}  ${String(x.ms).padStart(6)} ms ${x.error ?? ""}`);
    process.stdout.write("\n" + rows.join("\n") + "\n");
    if (imagesDropped.length) process.stdout.write(`embedded images dropped for Node (no image decoder): ${imagesDropped.length} files\n`);
    if (process.env.COMPAT_OUT) writeFileSync(process.env.COMPAT_OUT, JSON.stringify({ imagesDropped, results }, null, 1));
    expect(results.filter((x) => !x.ok).map((x) => `${x.file} [${x.variant}]: ${x.error}`)).toEqual([]);
  });
});
