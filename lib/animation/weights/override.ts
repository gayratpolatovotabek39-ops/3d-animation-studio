/**
 * Persistent weight repairs (ModelAsset.weightOverride).
 *
 * - Saving (`buildOverride`): the vertices whose skin differs from the base
 *   skin (the weights before any repair: auto-rig + paint, or the imported
 *   file's, after moved joints) are packed into a small binary file; their
 *   bones are stored by name. The JSON part (`WeightOverrideRef`) holds the
 *   identity of every mesh it belongs to.
 * - Loading (`applyWeightOverride`): right after the base skin is built and
 *   before finger bones, held items and bone chains, every mesh is matched and
 *   checked (recipe, positions, topology, skeleton, exact attribute layouts,
 *   bones, binary sizes, every stored vertex valid), all replacement data is
 *   prepared, and only then written — all meshes or none (commitRepairs).
 * - An override made on other base weights (auto-rig changed: AUTO_RIG_VERSION,
 *   joints, paint; or a changed file) is never applied by itself. When only the
 *   base weights differ and geometry and skeleton still match, the status says
 *   `canApplyAnyway`; `acceptCurrentBase` (an explicit user action) records the
 *   new base so later loads apply it.
 * - All long loops are steps (progress.ts): the async functions run them in
 *   8 ms slices, so a big model does not freeze the page while loading.
 */
import type { Object3D, SkinnedMesh } from "three";
import { INFLUENCES, DEFAULT_TOLERANCES } from "./types";
import type { AttrShape, MeshKey, OverrideMeshId, SkinArrayKind, SkinData, WeightOverrideRef } from "./types";
import { type RepairResult, commitRepairs, extractSkin, isValidVertex, skinViews } from "./repair";
import { maxIndexFor, readWeightsAt } from "./numeric";
import { collectSkinnedMeshes } from "./validate";
import { CHUNK, type Steps, drive } from "./progress";
import { AUTO_RIG_VERSION, paintKey, rigKey, type RigJoints, type RigPaintStroke } from "@/lib/animation/autoRig";
import { boneMovesKey } from "@/lib/animation/boneMoves";
import type { Vec3 } from "@/types/scene";

export const OVERRIDE_VERSION = 1;
const MAGIC = 0x52564f57; // "WOVR" little-endian

// ---------- recipe ----------

/** What the base weights were made from. An override applies only on the same recipe. */
export function overrideRecipe(o: { autoRigged: boolean; joints?: RigJoints | Record<string, Vec3> | null; paint?: RigPaintStroke[] | null; boneMoves?: Record<string, Vec3> | null }): string {
  return o.autoRigged
    ? `auto-rig:v${AUTO_RIG_VERSION}:${rigKey(o.joints as RigJoints | null | undefined)}:${paintKey(o.paint)}`
    : `own:${boneMovesKey(o.boneMoves ?? undefined)}`;
}

/** Short text for cache keys: changes whenever the override changes. */
export const overrideCacheKey = (ref: WeightOverrideRef | undefined | null) =>
  ref ? `${ref.src}|${ref.savedAt}|${ref.bytes}|${ref.meshes.map((m) => m.baseSkinHash).join(",")}` : "";

// ---------- hashing (64 bits, two lanes) ----------

class Hash64 {
  private a = 0x811c9dc5;
  private b = 0x9e3779b9;
  byte(x: number) {
    this.a = Math.imul(this.a ^ (x & 255), 0x01000193);
    this.b = Math.imul(this.b ^ (x & 255), 0x5bd1e995) ^ (this.b >>> 15);
  }
  int(x: number) {
    this.byte(x);
    this.byte(x >>> 8);
    this.byte(x >>> 16);
    this.byte(x >>> 24);
  }
  str(s: string) {
    this.int(s.length);
    for (let i = 0; i < s.length; i++) this.int(s.charCodeAt(i));
  }
  hex() {
    return (this.a >>> 0).toString(16).padStart(8, "0") + (this.b >>> 0).toString(16).padStart(8, "0");
  }
}

/** Hash the bytes of a typed array, in steps. */
function* hashBytes(h: Hash64, a: ArrayBufferView, phase: string): Steps<void> {
  const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  const step = CHUNK * 16;
  for (let i = 0; i < b.length; i++) {
    if (i % step === 0) yield { phase, done: i, total: b.length, frac: b.length ? i / b.length : 1 };
    h.byte(b[i]);
  }
}

// ---------- identity ----------

interface AttrLikeFull {
  count: number;
  itemSize: number;
  normalized: boolean;
  array?: ArrayLike<number>;
  isInterleavedBufferAttribute?: boolean;
  offset?: number;
  data?: { stride: number; array: ArrayLike<number> };
  getX(i: number): number;
  getY(i: number): number;
  getZ(i: number): number;
}

function shapeOf(mesh: SkinnedMesh, name: "skinIndex" | "skinWeight"): AttrShape | null {
  const v = skinViews(mesh);
  if (typeof v === "string") return null;
  const view = name === "skinIndex" ? v.index : v.weight;
  const a = mesh.geometry.getAttribute(name) as unknown as AttrLikeFull;
  return { ...view.layout, interleaved: a.isInterleavedBufferAttribute ? { stride: view.stride, offset: view.offset } : null };
}

const shapeEq = (a: AttrShape | null, b: AttrShape) =>
  !!a && a.kind === b.kind && a.normalized === b.normalized && a.itemSize === b.itemSize && (a.interleaved?.stride ?? -1) === (b.interleaved?.stride ?? -1) && (a.interleaved?.offset ?? -1) === (b.interleaved?.offset ?? -1);

type Identity = Omit<OverrideMeshId, "bones" | "deltaVertices">;

/** A mesh's identity (hashes of its positions, topology, skeleton and current skin), in steps. */
export function* meshIdentitySteps(mesh: SkinnedMesh, key: MeshKey): Steps<Identity> {
  const geo = mesh.geometry;
  const pos = geo.getAttribute("position") as unknown as AttrLikeFull | undefined;
  if (!pos) throw new Error(`${key.path}: no position attribute`);
  const n = pos.count;
  // Positions, rounded to 1e-6 of the bounding-box diagonal.
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let v = 0; v < n; v++) {
    if (v % CHUNK === 0) yield { phase: "identity: bounds", done: v, total: n, frac: 0 };
    const p = [pos.getX(v), pos.getY(v), pos.getZ(v)];
    for (let k = 0; k < 3; k++) {
      if (p[k] < lo[k]) lo[k] = p[k];
      if (p[k] > hi[k]) hi[k] = p[k];
    }
  }
  const diag = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  const q = Number.isFinite(diag) && diag > 0 ? diag * 1e-6 : 1e-9;
  const hp = new Hash64();
  hp.int(n);
  for (let v = 0; v < n; v++) {
    if (v % CHUNK === 0) yield { phase: "identity: positions", done: v, total: n, frac: 0.25 };
    hp.int(Math.round(pos.getX(v) / q) | 0);
    hp.int(Math.round(pos.getY(v) / q) | 0);
    hp.int(Math.round(pos.getZ(v) / q) | 0);
  }
  // Topology.
  const ht = new Hash64();
  const idx = geo.getIndex();
  if (idx) {
    ht.str("indexed");
    ht.int(idx.count);
    yield* hashBytes(ht, new Uint32Array(idx.array as ArrayLike<number>), "identity: topology"); // same values as Uint32Array.from, natively
  } else {
    ht.str("non-indexed");
    ht.int(n);
  }
  for (const g of geo.groups) {
    ht.int(g.start);
    ht.int(g.count);
    ht.int(g.materialIndex ?? 0);
  }
  // Skeleton.
  const hs = new Hash64();
  const bones = mesh.skeleton?.bones ?? [];
  hs.int(bones.length);
  bones.forEach((b, i) => {
    hs.str(b?.name ?? "");
    hs.int(b && b.parent ? bones.indexOf(b.parent as (typeof bones)[number]) : -1);
    const inv = mesh.skeleton.boneInverses[i]?.elements ?? [];
    for (const e of inv) hs.int(Math.round(e * 1e5) | 0);
  });
  for (const e of mesh.bindMatrix.elements) hs.int(Math.round(e * 1e5) | 0);
  // Current skin (the base, when called before the override).
  const v = skinViews(mesh);
  if (typeof v === "string") throw new Error(`${key.path}: ${v}`);
  const data = extractSkin(mesh, key);
  const hk = new Hash64();
  yield* hashBytes(hk, data.index, "identity: skin");
  yield* hashBytes(hk, data.weight, "identity: skin");
  return {
    path: key.path,
    name: key.name,
    order: key.order,
    vertexCount: n,
    positionHash: hp.hex(),
    topologyHash: ht.hex(),
    skeletonHash: hs.hex(),
    baseSkinHash: hk.hex(),
    index: shapeOf(mesh, "skinIndex")!,
    weight: shapeOf(mesh, "skinWeight")!,
  };
}

/** Hash of a skin copy (what baseSkinHash holds). */
function* skinHashSteps(d: SkinData): Steps<string> {
  const h = new Hash64();
  yield* hashBytes(h, d.index, "base skin");
  yield* hashBytes(h, d.weight, "base skin");
  return h.hex();
}

// ---------- binary format ----------

const KIND_CODE: Partial<Record<SkinArrayKind, number>> = { f32: 1, u16: 2, u8: 3 };
const KIND_OF = ["", "f32", "u16", "u8"] as const;
const BYTES: Record<string, number> = { f32: 4, u16: 2, u8: 1 };
const pad4 = (x: number) => (x + 3) & ~3;

interface PackedMesh {
  verts: Uint32Array;
  /** Per stored vertex, 4 positions in the mesh's `bones` list. */
  slots: Uint16Array;
  /** Per stored vertex, 4 weights in the attribute's own type. */
  weights: Float32Array | Uint16Array | Uint8Array;
  kind: "f32" | "u16" | "u8";
  boneCount: number;
}

/**
 * File: header [magic, version, meshCount, 0] (u32), then per mesh
 * [vertices, weightKind, bones, 0] (u32) + vertex ids (u32) + slots (u16,
 * padded to 4) + weights (own type, padded to 4).
 */
export function packOverride(meshes: PackedMesh[]): ArrayBuffer {
  let size = 16;
  for (const m of meshes) size += 16 + m.verts.length * 4 + pad4(m.slots.length * 2) + pad4(m.weights.length * BYTES[m.kind]);
  const buf = new ArrayBuffer(size);
  const dv = new DataView(buf);
  dv.setUint32(0, MAGIC, true);
  dv.setUint32(4, OVERRIDE_VERSION, true);
  dv.setUint32(8, meshes.length, true);
  let o = 16;
  for (const m of meshes) {
    dv.setUint32(o, m.verts.length, true);
    dv.setUint32(o + 4, KIND_CODE[m.kind]!, true);
    dv.setUint32(o + 8, m.boneCount, true);
    o += 16;
    new Uint32Array(buf, o, m.verts.length).set(m.verts);
    o += m.verts.length * 4;
    new Uint16Array(buf, o, m.slots.length).set(m.slots);
    o += pad4(m.slots.length * 2);
    const W = m.kind === "f32" ? Float32Array : m.kind === "u16" ? Uint16Array : Uint8Array;
    new W(buf, o, m.weights.length).set(m.weights as never);
    o += pad4(m.weights.length * BYTES[m.kind]);
  }
  return buf;
}

/** Read and check a binary override against its JSON part. Throws a readable reason. */
export function unpackOverride(buf: ArrayBuffer, ref: WeightOverrideRef): PackedMesh[] {
  if (buf.byteLength < 16) throw new Error("override data is too short");
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== MAGIC) throw new Error("override data has the wrong format");
  if (dv.getUint32(4, true) !== OVERRIDE_VERSION) throw new Error(`override data version ${dv.getUint32(4, true)} is not supported`);
  const count = dv.getUint32(8, true);
  if (count !== ref.meshes.length) throw new Error(`override data has ${count} meshes, its description ${ref.meshes.length}`);
  const out: PackedMesh[] = [];
  let o = 16;
  for (let i = 0; i < count; i++) {
    const id = ref.meshes[i];
    if (o + 16 > buf.byteLength) throw new Error("override data is cut short");
    const n = dv.getUint32(o, true);
    const kind = KIND_OF[dv.getUint32(o + 4, true)];
    const boneCount = dv.getUint32(o + 8, true);
    o += 16;
    if (!kind) throw new Error(`${id.path}: unknown weight type in override data`);
    if (kind !== id.weight.kind) throw new Error(`${id.path}: override weights are ${kind}, the description says ${id.weight.kind}`);
    if (n !== id.deltaVertices) throw new Error(`${id.path}: ${n} stored vertices, the description says ${id.deltaVertices}`);
    if (boneCount !== id.bones.length) throw new Error(`${id.path}: bone list size differs`);
    const need = n * 4 + pad4(n * 4 * 2) + pad4(n * 4 * BYTES[kind]);
    if (o + need > buf.byteLength) throw new Error(`${id.path}: override data is cut short`);
    const verts = new Uint32Array(buf, o, n);
    o += n * 4;
    const slots = new Uint16Array(buf, o, n * 4);
    o += pad4(n * 4 * 2);
    const W = kind === "f32" ? Float32Array : kind === "u16" ? Uint16Array : Uint8Array;
    const weights = new W(buf, o, n * 4);
    o += pad4(n * 4 * BYTES[kind]);
    for (let j = 0; j < n; j++) if (verts[j] >= id.vertexCount || (j && verts[j] <= verts[j - 1])) throw new Error(`${id.path}: stored vertex ids are out of range or out of order`);
    for (let j = 0; j < slots.length; j++) if (slots[j] >= boneCount) throw new Error(`${id.path}: a stored bone is outside the bone list`);
    out.push({ verts, slots, weights, kind, boneCount });
  }
  if (o !== buf.byteLength) throw new Error("override data has extra bytes");
  return out;
}

// ---------- building (saving) ----------

/**
 * Build an override from meshes whose skin was repaired. `base` is each mesh's
 * skin before any repair (copied when the session started). Only vertices that
 * differ are stored. Returns null when nothing differs (no override needed).
 */
export function* buildOverrideSteps(
  entries: { mesh: SkinnedMesh; key: MeshKey; base: SkinData }[],
  recipe: string,
  ops: string[],
): Steps<{ ref: Omit<WeightOverrideRef, "src">; data: ArrayBuffer } | null> {
  const ids: OverrideMeshId[] = [];
  const packed: PackedMesh[] = [];
  for (const { mesh, key, base } of entries) {
    const cur = extractSkin(mesh, key);
    if (cur.weight.length !== base.weight.length || cur.weight.constructor !== base.weight.constructor || cur.index.constructor !== base.index.constructor)
      throw new Error(`${key.path}: the mesh no longer matches its base skin`);
    const n = cur.weight.length / INFLUENCES;
    const verts: number[] = [];
    for (let v = 0; v < n; v++) {
      if (v % CHUNK === 0) yield { phase: "override: compare", done: v, total: n, frac: 0 };
      for (let k = 0; k < INFLUENCES; k++) {
        const o = v * INFLUENCES + k;
        if (!Object.is(cur.weight[o], base.weight[o]) || !Object.is(cur.index[o], base.index[o])) {
          verts.push(v);
          break;
        }
      }
    }
    if (!verts.length) continue;
    const names = mesh.skeleton.bones.map((b) => b.name);
    const list: string[] = [];
    const pos = new Map<string, number>();
    const slots = new Uint16Array(verts.length * INFLUENCES);
    const weights = new (cur.weight.constructor as new (k: number) => PackedMesh["weights"])(verts.length * INFLUENCES);
    for (let i = 0; i < verts.length; i++)
      for (let k = 0; k < INFLUENCES; k++) {
        if (k === 0 && i % CHUNK === 0) yield { phase: "override: pack", done: i, total: verts.length, frac: 0.5 };
        const o = verts[i] * INFLUENCES + k;
        const nm = names[cur.index[o]];
        if (nm === undefined) throw new Error(`${key.path}: vertex ${verts[i]} uses a bone that does not exist`);
        if (!pos.has(nm)) {
          pos.set(nm, list.length);
          list.push(nm);
        }
        slots[i * INFLUENCES + k] = pos.get(nm)!;
        weights[i * INFLUENCES + k] = cur.weight[o];
      }
    if (list.length > 65535) throw new Error(`${key.path}: too many bones`);
    if (new Set(names).size !== names.length && list.some((nm) => names.indexOf(nm) !== names.lastIndexOf(nm)))
      throw new Error(`${key.path}: the repaired vertices use bones whose names are not unique`);
    // Identity of the mesh as it is (positions, topology, skeleton), with the BASE skin's hash.
    const id = yield* meshIdentitySteps(mesh, key);
    const baseSkinHash = yield* skinHashSteps(base);
    ids.push({ ...id, baseSkinHash, bones: list, deltaVertices: verts.length });
    packed.push({ verts: new Uint32Array(verts), slots, weights, kind: cur.weightLayout.kind as PackedMesh["kind"], boneCount: list.length });
  }
  if (!ids.length) return null;
  const data = packOverride(packed);
  return { ref: { version: OVERRIDE_VERSION, bytes: data.byteLength, savedAt: new Date().toISOString(), ops: [...ops], recipe, meshes: ids }, data };
}

// ---------- applying (loading) ----------

export type OverrideStatus =
  | { state: "none" }
  | { state: "applied"; meshes: number; vertices: number }
  | {
      state: "skipped";
      reason: string;
      /** "recipe": made on other auto-rig joints / paint / version or other moved joints; "base": same geometry and skeleton, other base weights. */
      stale: "recipe" | "base" | null;
      /** Only for stale "base": geometry and skeleton matched, so the user may apply it anyway. */
      canApplyAnyway: boolean;
      /** Base skin hashes as they are now, per mesh path (for acceptCurrentBase). */
      currentBase?: Record<string, string>;
    };

const skipped = (reason: string, stale: "recipe" | "base" | null = null, currentBase?: Record<string, string>): OverrideStatus => ({
  state: "skipped",
  reason,
  stale,
  canApplyAnyway: stale === "base",
  currentBase,
});

/**
 * Check and apply an override to the meshes under `root` (all or none).
 * Never throws: a problem is a "skipped" status and leaves the model as it was.
 */
export function* applyOverrideSteps(root: Object3D, ref: WeightOverrideRef, data: ArrayBuffer, recipe: string): Steps<OverrideStatus> {
  try {
    if (!ref || ref.version !== OVERRIDE_VERSION) return skipped(`override version ${ref?.version} is not supported (kept, not applied)`);
    if (ref.recipe !== recipe) return skipped("the base weights are made differently now (auto-rig version, joints, paint or moved joints changed)", "recipe");
    const packed = unpackOverride(data, ref);

    // Match meshes: by path, else by a unique identical geometry.
    const all = collectSkinnedMeshes(root);
    const ids = new Map<SkinnedMesh, Identity>();
    const idOf = function* (m: { mesh: SkinnedMesh; key: MeshKey }): Steps<Identity> {
      const have = ids.get(m.mesh);
      if (have) return have;
      const id = yield* meshIdentitySteps(m.mesh, m.key);
      ids.set(m.mesh, id);
      return id;
    };
    const used = new Set<SkinnedMesh>();
    const matched: { mesh: SkinnedMesh; key: MeshKey; id: Identity; want: OverrideMeshId; p: PackedMesh }[] = [];
    const geomOk = (id: Identity, want: OverrideMeshId) => id.vertexCount === want.vertexCount && id.positionHash === want.positionHash && id.topologyHash === want.topologyHash;
    for (let i = 0; i < ref.meshes.length; i++) {
      const want = ref.meshes[i];
      let hit = all.find((m) => m.key.path === want.path && !used.has(m.mesh));
      if (hit && !geomOk(yield* idOf(hit), want)) hit = undefined;
      if (!hit) {
        const cands: typeof all = [];
        for (const m of all) if (!used.has(m.mesh) && geomOk(yield* idOf(m), want)) cands.push(m);
        if (cands.length > 1) return skipped(`${want.path}: ${cands.length} meshes have the same geometry; cannot tell which one the repairs belong to`);
        if (!cands.length) return skipped(`${want.path}: no mesh with this geometry (missing, or its vertices / topology changed)`);
        hit = cands[0];
      }
      const id = yield* idOf(hit);
      if (id.skeletonHash !== want.skeletonHash) return skipped(`${want.path}: the skeleton changed (bones, parents or bind pose)`);
      if (!shapeEq(id.index, want.index) || !shapeEq(id.weight, want.weight)) return skipped(`${want.path}: skinIndex / skinWeight types or layout changed`);
      used.add(hit.mesh);
      matched.push({ ...hit, id, want, p: packed[i] });
    }

    // Base weights the override was made on.
    const differs = matched.filter((m) => m.id.baseSkinHash !== m.want.baseSkinHash);
    if (differs.length) {
      const currentBase: Record<string, string> = {};
      for (const m of matched) currentBase[m.want.path] = m.id.baseSkinHash;
      return skipped(`the base weights of ${differs.map((m) => m.want.path).join(", ")} changed; apply anyway only if you confirm`, "base", currentBase);
    }

    // Prepare every mesh before writing any.
    const items: { mesh: SkinnedMesh; result: RepairResult }[] = [];
    let vertices = 0;
    for (const m of matched) {
      const names = m.mesh.skeleton.bones.map((b) => b.name);
      const map = m.want.bones.map((nm) => {
        const first = names.indexOf(nm);
        if (first < 0) throw new SkipError(`${m.want.path}: bone "${nm}" is missing`);
        if (names.lastIndexOf(nm) !== first) throw new SkipError(`${m.want.path}: bone name "${nm}" is not unique`);
        return first;
      });
      const before = extractSkin(m.mesh, m.key);
      const maxIdx = maxIndexFor(before.indexLayout.kind);
      if (map.some((b) => b > maxIdx)) throw new SkipError(`${m.want.path}: a bone index does not fit the skinIndex type`);
      const after: SkinData = { ...before, index: before.index.slice() as SkinData["index"], weight: before.weight.slice() as SkinData["weight"] };
      const w = new Float64Array(INFLUENCES);
      const ix = new Float64Array(INFLUENCES);
      const { verts, slots, weights } = m.p;
      for (let j = 0; j < verts.length; j++) {
        if (j % CHUNK === 0) yield { phase: "override: prepare", done: j, total: verts.length, frac: 0.9 };
        const o = verts[j] * INFLUENCES;
        for (let k = 0; k < INFLUENCES; k++) {
          after.index[o + k] = map[slots[j * INFLUENCES + k]];
          after.weight[o + k] = weights[j * INFLUENCES + k];
        }
        readWeightsAt(after.weight, after.weightLayout, o, w);
        for (let k = 0; k < INFLUENCES; k++) ix[k] = after.index[o + k];
        if (!isValidVertex(ix, w, 0, before.boneCount, DEFAULT_TOLERANCES)) throw new SkipError(`${m.want.path}: stored vertex ${verts[j]} is not valid`);
      }
      const changed: number[] = [];
      for (let j = 0; j < verts.length; j++) {
        if (j % (CHUNK * 4) === 0) yield { phase: "override: prepare", done: j, total: verts.length, frac: 0.95 };
        const o = verts[j] * INFLUENCES;
        for (let k = 0; k < INFLUENCES; k++)
          if (!Object.is(after.index[o + k], before.index[o + k]) || !Object.is(after.weight[o + k], before.weight[o + k])) {
            changed.push(verts[j]);
            break;
          }
      }
      vertices += changed.length;
      items.push({ mesh: m.mesh, result: { key: m.key, before, after, changed: new Uint32Array(changed), unrepaired: [], stepCounts: {} } });
    }
    yield { phase: "override: write", done: 0, total: 1, frac: 1 };
    commitRepairs(items.filter((x) => x.result.changed.length)); // all meshes or none
    return { state: "applied", meshes: matched.length, vertices };
  } catch (e) {
    return skipped(e instanceof Error ? e.message : String(e));
  }
}

class SkipError extends Error {}

/**
 * Fetch the binary data of an override and apply it (in 8 ms slices).
 * Never throws; returns the status.
 */
export async function applyWeightOverride(root: Object3D, ref: WeightOverrideRef, recipe: string, load: (src: string) => Promise<ArrayBuffer> = fetchBytes): Promise<OverrideStatus> {
  let data: ArrayBuffer;
  try {
    data = await load(ref.src);
  } catch (e) {
    return skipped(`override data could not be read: ${e instanceof Error ? e.message : String(e)}`);
  }
  return drive(applyOverrideSteps(root, ref, data, recipe), { isCancelled: () => false });
}

async function fetchBytes(src: string): Promise<ArrayBuffer> {
  const r = await fetch(src);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.arrayBuffer();
}

/** Build an override in 8 ms slices (see buildOverrideSteps). */
export function buildOverride(entries: { mesh: SkinnedMesh; key: MeshKey; base: SkinData }[], recipe: string, ops: string[]) {
  return drive(buildOverrideSteps(entries, recipe, ops), { isCancelled: () => false });
}

/**
 * The user confirmed "apply anyway" for an override whose base weights
 * changed (geometry and skeleton still match): a new ref that records the
 * current base hashes, so it applies on this and later loads.
 */
export function acceptCurrentBase(ref: WeightOverrideRef, status: OverrideStatus): WeightOverrideRef {
  if (status.state !== "skipped" || !status.canApplyAnyway || !status.currentBase) throw new Error("this override cannot be applied anyway");
  return { ...ref, meshes: ref.meshes.map((m) => ({ ...m, baseSkinHash: status.currentBase![m.path] ?? m.baseSkinHash })) };
}

// ---------- status per asset (for the UI) ----------

const statuses = new Map<string, OverrideStatus>();
const listeners = new Set<() => void>();

export function setOverrideStatus(assetId: string, s: OverrideStatus) {
  statuses.set(assetId, s);
  listeners.forEach((l) => l());
}
const NONE: OverrideStatus = { state: "none" };
/** Same object until the status changes (safe for useSyncExternalStore). */
export const getOverrideStatus = (assetId: string): OverrideStatus => statuses.get(assetId) ?? NONE;
export function subscribeOverrideStatus(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Rebuild a blob: URL for override bytes (used when saving a new override). */
export const overrideBlobUrl = (data: ArrayBuffer) => URL.createObjectURL(new Blob([data], { type: "application/octet-stream" }));

