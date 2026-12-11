/**
 * Weight history: Undo / Redo / Restore Original for weight repairs.
 *
 * Kept in this module (plain class instances), never in Zustand: it holds
 * references to the meshes and typed arrays it restores.
 *
 * Memory:
 * - A step stores only the vertices it changed: their indices and their old
 *   and new skinIndex / skinWeight values, in the attribute's own type.
 * - The original skin of each mesh is copied once, the first time a step
 *   touches it, and kept for Restore Original (never evicted by the limits).
 * - `maxSteps` / `maxBytes` limit the steps; the oldest are dropped first.
 *
 * Safety:
 * - Identity: the mesh must still have the same geometry, attribute objects
 *   and arrays (or interleaved buffers) as when the history first saw it.
 * - External changes: after every history write the mesh's skin is
 *   fingerprinted. If it differs later (painted, re-rigged, edited elsewhere)
 *   apply / undo / redo / restore refuse with a HistoryConflict and change
 *   nothing; `acceptExternalChanges()` clears the steps (originals stay).
 * - Every write goes to all meshes of a step or to none (rolled back), and the
 *   history only moves when the write succeeded.
 */
import type { BufferAttribute, BufferGeometry, SkinnedMesh } from "three";
import { INFLUENCES } from "./types";
import type { MeshKey, SkinData } from "./types";
import { type RepairResult, type SkinViews, commitRepairs, compactCopy, markUpdated, sameLayout, skinViews } from "./repair";
import type { View } from "./validate";

export interface HistoryOptions {
  /** Most steps kept (undo + redo). Default 50. */
  maxSteps?: number;
  /** Most bytes the steps may hold (originals not counted). Default 256 MB. */
  maxBytes?: number;
}

export class HistoryConflict extends Error {
  constructor(
    message: string,
    /** Paths of the meshes that changed outside the history. */
    readonly meshes: string[],
  ) {
    super(message);
    this.name = "HistoryConflict";
  }
}

type Arr = SkinData["index"] | SkinData["weight"];

interface MeshDelta {
  mesh: SkinnedMesh;
  key: MeshKey;
  verts: Uint32Array;
  beforeI: Arr;
  beforeW: Arr;
  afterI: Arr;
  afterW: Arr;
}

export interface HistoryStep {
  id: number;
  label: string;
  time: number;
  meshes: MeshDelta[];
  bytes: number;
}

interface Track {
  key: MeshKey;
  geometry: BufferGeometry;
  attrs: [unknown, unknown];
  arrays: [unknown, unknown];
  original: SkinData;
  hash: string;
}

export interface HistoryInfo {
  undo: { id: number; label: string; time: number; vertices: number }[];
  redo: { id: number; label: string; time: number; vertices: number }[];
  bytes: number;
  originalBytes: number;
  meshes: number;
}

// ---------- helpers ----------

const arrBytes = (a: ArrayBufferView) => a.byteLength;

/** FNV-1a over the bytes of both compact arrays, two lanes (64 bits). */
function fingerprint(v: SkinViews): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193 ^ 0x9e3779b9;
  for (const a of [compactCopy(v.index), compactCopy(v.weight)]) {
    const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    for (let i = 0; i < b.length; i++) {
      h1 = Math.imul(h1 ^ b[i], 0x01000193);
      h2 = Math.imul(h2 ^ b[i], 0x5bd1e995) ^ (h2 >>> 15);
    }
  }
  return (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0");
}

function rawAttrs(mesh: SkinnedMesh): [unknown, unknown, unknown, unknown] {
  const g = mesh.geometry;
  const at = (name: string) => g.getAttribute(name) as BufferAttribute & { isInterleavedBufferAttribute?: boolean; data?: { array: unknown } };
  const i = at("skinIndex");
  const w = at("skinWeight");
  const arr = (a: typeof i) => (a ? (a.isInterleavedBufferAttribute ? a.data?.array : a.array) : undefined);
  return [i, w, arr(i), arr(w)];
}

/** Write compact values for `verts` into a view. */
function scatter(view: View, verts: Uint32Array, vals: ArrayLike<number>) {
  for (let i = 0; i < verts.length; i++) for (let k = 0; k < INFLUENCES; k++) view.array[verts[i] * view.stride + view.offset + k] = vals[i * INFLUENCES + k];
}

function equalAt(view: View, verts: Uint32Array, vals: ArrayLike<number>) {
  for (let i = 0; i < verts.length; i++)
    for (let k = 0; k < INFLUENCES; k++) if (!Object.is(view.array[verts[i] * view.stride + view.offset + k], vals[i * INFLUENCES + k])) return false;
  return true;
}

// ---------- the history ----------

export class WeightHistory {
  private past: HistoryStep[] = [];
  private future: HistoryStep[] = [];
  private tracks = new Map<SkinnedMesh, Track>();
  private nextId = 1;
  private listeners = new Set<() => void>();
  maxSteps: number;
  maxBytes: number;
  /** Set when the last step was too big to keep (it was applied, but the history was cleared). */
  lastStepDropped = false;

  constructor(options: HistoryOptions = {}) {
    this.maxSteps = Math.max(1, Math.floor(options.maxSteps ?? 50));
    this.maxBytes = Math.max(0, options.maxBytes ?? 256 * 1024 * 1024);
  }

  // ----- checks -----

  /** Views of a tracked mesh after the identity check, or a reason. */
  private checkIdentity(mesh: SkinnedMesh, t: Track): SkinViews | string {
    if (mesh.geometry !== t.geometry) return "its geometry was replaced";
    const [i, w, ia, wa] = rawAttrs(mesh);
    if (i !== t.attrs[0] || w !== t.attrs[1]) return "its skin attributes were replaced";
    if (ia !== t.arrays[0] || wa !== t.arrays[1]) return "its skin arrays were replaced";
    const v = skinViews(mesh);
    if (typeof v === "string") return v;
    if (!sameLayout(v.index.layout, t.original.indexLayout) || !sameLayout(v.weight.layout, t.original.weightLayout)) return "its attribute layout changed";
    if (v.weight.count * INFLUENCES !== t.original.weight.length) return "its vertex count changed";
    return v;
  }

  /** Every mesh must be unchanged since the history last wrote it. Throws a HistoryConflict. */
  private checkMeshes(meshes: SkinnedMesh[], what: string): Map<SkinnedMesh, SkinViews> {
    const views = new Map<SkinnedMesh, SkinViews>();
    const bad: string[] = [];
    const reasons: string[] = [];
    for (const mesh of meshes) {
      const t = this.tracks.get(mesh);
      if (!t) {
        const v = skinViews(mesh);
        if (typeof v === "string") throw new Error(`${what}: ${mesh.name}: ${v}`);
        views.set(mesh, v);
        continue;
      }
      const v = this.checkIdentity(mesh, t);
      if (typeof v === "string") {
        bad.push(t.key.path);
        reasons.push(`${t.key.path}: ${v}`);
        continue;
      }
      if (fingerprint(v) !== t.hash) {
        bad.push(t.key.path);
        reasons.push(`${t.key.path}: its weights were changed outside the weight history`);
        continue;
      }
      views.set(mesh, v);
    }
    if (bad.length) throw new HistoryConflict(`${what} refused — ${reasons.join("; ")}`, bad);
    return views;
  }

  /** Write a step's values to all its meshes, or to none (rolled back). */
  private writeStep(step: HistoryStep, views: Map<SkinnedMesh, SkinViews>, dir: "undo" | "redo") {
    // The meshes must hold what the other side of the step left.
    for (const d of step.meshes) {
      const v = views.get(d.mesh)!;
      const [ei, ew] = dir === "undo" ? [d.afterI, d.afterW] : [d.beforeI, d.beforeW];
      if (!equalAt(v.index, d.verts, ei) || !equalAt(v.weight, d.verts, ew))
        throw new HistoryConflict(`${dir} refused — ${d.key.path}: its weights are not what this step left`, [d.key.path]);
    }
    const done: MeshDelta[] = [];
    try {
      for (const d of step.meshes) {
        const v = views.get(d.mesh)!;
        done.push(d);
        scatter(v.index, d.verts, dir === "undo" ? d.beforeI : d.afterI);
        scatter(v.weight, d.verts, dir === "undo" ? d.beforeW : d.afterW);
        markUpdated(d.mesh);
      }
    } catch (e) {
      for (const d of done) {
        const v = views.get(d.mesh)!;
        scatter(v.index, d.verts, dir === "undo" ? d.afterI : d.beforeI);
        scatter(v.weight, d.verts, dir === "undo" ? d.afterW : d.beforeW);
        try {
          markUpdated(d.mesh);
        } catch {
          /* values are back */
        }
      }
      throw e;
    }
  }

  private rehash(meshes: Iterable<SkinnedMesh>) {
    for (const m of meshes) {
      const t = this.tracks.get(m);
      const v = skinViews(m);
      if (t && typeof v !== "string") t.hash = fingerprint(v);
    }
  }

  private track(mesh: SkinnedMesh, original: SkinData) {
    if (this.tracks.has(mesh)) return;
    const [i, w, ia, wa] = rawAttrs(mesh);
    this.tracks.set(mesh, {
      key: original.key,
      geometry: mesh.geometry,
      attrs: [i, w],
      arrays: [ia, wa],
      original: { ...original, index: original.index.slice() as SkinData["index"], weight: original.weight.slice() as SkinData["weight"] },
      hash: "",
    });
  }

  private push(step: HistoryStep) {
    this.future = [];
    if (step.bytes > this.maxBytes) {
      // Too big to keep: older steps can't be undone past it either.
      this.past = [];
      this.lastStepDropped = true;
      return;
    }
    this.lastStepDropped = false;
    this.past.push(step);
    this.enforce();
  }

  private enforce() {
    while (this.past.length + this.future.length > this.maxSteps || this.bytes() > this.maxBytes) {
      if (this.past.length) this.past.shift();
      else if (this.future.length) this.future.pop(); // the furthest redo
      else break;
    }
  }

  private emit() {
    this.listeners.forEach((l) => l());
  }

  // ----- public API -----

  /**
   * Apply repair results as one step (label e.g. "Normalize"). Commits them
   * (all meshes or none) and records only the changed vertices. Returns the
   * step, or null when nothing changed. On any error nothing is recorded.
   */
  apply(label: string, items: { mesh: SkinnedMesh; result: RepairResult }[]): HistoryStep | null {
    const meshes = items.map((x) => x.mesh);
    if (new Set(meshes).size !== meshes.length) throw new Error("apply: a mesh appears twice in one step");
    this.checkMeshes(meshes, "apply");
    const live = items.filter((x) => x.result.changed.length);
    if (!live.length) return null;
    // Build the step first (pure), so nothing can fail between the write and the record.
    const deltas: MeshDelta[] = live.map(({ mesh, result }) => {
      const verts = result.changed;
      const pick = (a: Arr) => {
        const out = new (a.constructor as new (n: number) => Arr)(verts.length * INFLUENCES);
        for (let i = 0; i < verts.length; i++) for (let k = 0; k < INFLUENCES; k++) out[i * INFLUENCES + k] = a[verts[i] * INFLUENCES + k];
        return out;
      };
      return {
        mesh,
        key: result.key,
        verts: verts.slice(),
        beforeI: pick(result.before.index),
        beforeW: pick(result.before.weight),
        afterI: pick(result.after.index),
        afterW: pick(result.after.weight),
      };
    });
    const bytes = deltas.reduce((a, d) => a + arrBytes(d.verts) + arrBytes(d.beforeI) * 2 + arrBytes(d.beforeW) * 2, 0);
    const step: HistoryStep = { id: this.nextId, label, time: Date.now(), meshes: deltas, bytes };
    commitRepairs(live); // throws without writing anything if it can't
    this.nextId++;
    for (const { mesh, result } of live) this.track(mesh, result.before);
    this.push(step);
    this.rehash(meshes);
    this.emit();
    return step;
  }

  undo(): HistoryStep | null {
    const step = this.past[this.past.length - 1];
    if (!step) return null;
    const views = this.checkMeshes(step.meshes.map((d) => d.mesh), "undo");
    this.writeStep(step, views, "undo");
    this.past.pop();
    this.future.push(step);
    this.rehash(step.meshes.map((d) => d.mesh));
    this.emit();
    return step;
  }

  redo(): HistoryStep | null {
    const step = this.future[this.future.length - 1];
    if (!step) return null;
    const views = this.checkMeshes(step.meshes.map((d) => d.mesh), "redo");
    this.writeStep(step, views, "redo");
    this.future.pop();
    this.past.push(step);
    this.rehash(step.meshes.map((d) => d.mesh));
    this.emit();
    return step;
  }

  /**
   * Put every mesh the history has touched back to its exact original skin.
   * Recorded as a step (so it can be undone). Refuses when a mesh changed
   * outside the history, unless `force` (which overwrites those changes).
   */
  restoreOriginal(options: { force?: boolean } = {}): HistoryStep | null {
    const meshes = [...this.tracks.keys()];
    if (!meshes.length) return null;
    let views: Map<SkinnedMesh, SkinViews>;
    if (options.force) {
      views = new Map();
      for (const m of meshes) {
        const v = this.checkIdentity(m, this.tracks.get(m)!);
        if (typeof v === "string") throw new HistoryConflict(`restore refused — ${this.tracks.get(m)!.key.path}: ${v}`, [this.tracks.get(m)!.key.path]);
        views.set(m, v);
      }
    } else views = this.checkMeshes(meshes, "restore");

    // As repair results (current → original), so the commit and the step reuse the same path.
    const items = meshes.map((mesh) => {
      const t = this.tracks.get(mesh)!;
      const v = views.get(mesh)!;
      const now: SkinData = { ...t.original, index: compactCopy(v.index) as SkinData["index"], weight: compactCopy(v.weight) as SkinData["weight"] };
      const changed: number[] = [];
      const n = now.weight.length / INFLUENCES;
      for (let i = 0; i < n; i++)
        for (let k = 0; k < INFLUENCES; k++) {
          const o = i * INFLUENCES + k;
          if (!Object.is(now.weight[o], t.original.weight[o]) || !Object.is(now.index[o], t.original.index[o])) {
            changed.push(i);
            break;
          }
        }
      const result: RepairResult = { key: t.key, before: now, after: t.original, changed: Uint32Array.from(changed), unrepaired: [], stepCounts: {} };
      return { mesh, result };
    });
    if (!options.force) return this.apply("Restore original", items);
    // Accept the outside changes first; put the old fingerprints back if the restore fails.
    const old = meshes.map((m) => this.tracks.get(m)!.hash);
    meshes.forEach((m) => (this.tracks.get(m)!.hash = fingerprint(views.get(m)!)));
    try {
      return this.apply("Restore original", items);
    } catch (e) {
      meshes.forEach((m, i) => (this.tracks.get(m)!.hash = old[i]));
      throw e;
    }
  }

  /**
   * Set the skin Restore Original goes back to, before the first step touches
   * the mesh — e.g. the base skin (auto-rig / imported) when the mesh was
   * loaded with a saved override already applied. The mesh must match the
   * copy's layout and size. Throws if the mesh is already in the history.
   */
  seedOriginal(mesh: SkinnedMesh, original: SkinData) {
    if (this.tracks.has(mesh)) throw new Error(`${original.key.path}: already in the history`);
    const v = skinViews(mesh);
    if (typeof v === "string") throw new Error(`${original.key.path}: ${v}`);
    if (!sameLayout(v.index.layout, original.indexLayout) || !sameLayout(v.weight.layout, original.weightLayout) || v.weight.count * INFLUENCES !== original.weight.length)
      throw new Error(`${original.key.path}: the original does not match the mesh`);
    this.track(mesh, original);
    this.rehash([mesh]);
    this.emit();
  }

  /** Accept changes made outside the history: clears undo / redo (originals stay), re-reads fingerprints. */
  acceptExternalChanges() {
    this.past = [];
    this.future = [];
    for (const [m, t] of this.tracks) {
      const v = this.checkIdentity(m, t);
      if (typeof v === "string") this.tracks.delete(m); // replaced geometry: its original no longer applies
      else t.hash = fingerprint(v);
    }
    this.emit();
  }

  /** Forget a mesh entirely (e.g. the model was removed). Steps that touch it are dropped. */
  forget(mesh: SkinnedMesh) {
    this.tracks.delete(mesh);
    const keep = (s: HistoryStep) => !s.meshes.some((d) => d.mesh === mesh);
    // Dropping a middle step would break the chain: drop everything up to the last step touching it.
    const lastPast = this.past.map(keep).lastIndexOf(false);
    if (lastPast >= 0) this.past = this.past.slice(lastPast + 1);
    if (this.future.some((s) => !keep(s))) this.future = [];
    this.emit();
  }

  clear() {
    this.past = [];
    this.future = [];
    this.tracks.clear();
    this.lastStepDropped = false;
    this.emit();
  }

  setLimits(options: HistoryOptions) {
    if (options.maxSteps !== undefined) this.maxSteps = Math.max(1, Math.floor(options.maxSteps));
    if (options.maxBytes !== undefined) this.maxBytes = Math.max(0, options.maxBytes);
    this.enforce();
    this.emit();
  }

  canUndo = () => this.past.length > 0;
  canRedo = () => this.future.length > 0;
  bytes = () => [...this.past, ...this.future].reduce((a, s) => a + s.bytes, 0);

  info(): HistoryInfo {
    const brief = (s: HistoryStep) => ({ id: s.id, label: s.label, time: s.time, vertices: s.meshes.reduce((a, d) => a + d.verts.length, 0) });
    return {
      undo: this.past.map(brief),
      redo: this.future.map(brief).reverse(),
      bytes: this.bytes(),
      originalBytes: [...this.tracks.values()].reduce((a, t) => a + arrBytes(t.original.index) + arrBytes(t.original.weight), 0),
      meshes: this.tracks.size,
    };
  }

  /** For UI: called after every change of the history. */
  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }
}
