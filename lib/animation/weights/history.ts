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
import { type RepairResult, type SkinViews, commitRepairs, compactArray, compactCopy, firstDifferentVertex, markUpdated, sameLayout, skinViews } from "./repair";
import { type AnyTyped, copyVertices, markDifferences, sameVertices, wordsOf } from "./numeric";
import { CHUNK, type Steps, drain, tick } from "./progress";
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

/**
 * FNV-1a style hash over both compact arrays as 32-bit words, two lanes (64
 * bits). Depends only on the stored values (an unaligned array is hashed from
 * an aligned copy). Lives only in memory, to notice outside changes; never saved.
 */
function fingerprintArrays(index: Arr, weight: Arr): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193 ^ 0x9e3779b9;
  for (const a0 of [index, weight]) {
    const w = wordsOf(a0) ?? wordsOf(a0.slice() as Arr)!; // a fresh copy starts at 0 and is 4 values per vertex: aligned
    for (let i = 0; i < w.length; i++) {
      h1 = Math.imul(h1 ^ w[i], 0x01000193);
      h2 = Math.imul(h2 ^ w[i], 0x5bd1e995) ^ (h2 >>> 15);
    }
  }
  return (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0");
}

/** The fingerprint of a mesh's skin as it is (a plain attribute is read in place). */
function fingerprint(v: SkinViews): string {
  return fingerprintArrays((compactArray(v.index) ?? compactCopy(v.index)) as Arr, (compactArray(v.weight) ?? compactCopy(v.weight)) as Arr);
}

/** Indices of the marked entries, ascending. */
export function verticesOf(mark: Uint8Array): Uint32Array {
  let c = 0;
  for (let i = 0; i < mark.length; i++) c += mark[i];
  const out = new Uint32Array(c);
  for (let i = 0, j = 0; i < mark.length; i++) if (mark[i]) out[j++] = i;
  return out;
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
function scatter(view: View, verts: Uint32Array, vals: Arr) {
  const live = compactArray(view);
  if (live) return copyVertices(live, verts, vals, null, verts.length);
  for (let i = 0; i < verts.length; i++) for (let k = 0; k < INFLUENCES; k++) view.array[verts[i] * view.stride + view.offset + k] = vals[i * INFLUENCES + k];
}

function equalAt(view: View, verts: Uint32Array, vals: Arr) {
  const live = compactArray(view);
  if (live) return sameVertices(live, verts, vals, null, verts.length);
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
    return drain(this.applySteps(label, items));
  }

  /**
   * apply() in slices, for large meshes: the step is built in slices (pure:
   * nothing is written), then checked, written and recorded at once. The check
   * at the end sees any change made meanwhile (nothing is written then). If the
   * caller stops driving it before the end, nothing happens.
   */
  *applySteps(label: string, items: { mesh: SkinnedMesh; result: RepairResult }[], o: { acceptCurrent?: boolean } = {}): Steps<HistoryStep | null> {
    const meshes = items.map((x) => x.mesh);
    if (new Set(meshes).size !== meshes.length) throw new Error("apply: a mesh appears twice in one step");
    if (!o.acceptCurrent) this.checkMeshes(meshes, "apply");
    const live = items.filter((x) => x.result.changed.length);
    if (!live.length) return null;
    // Build the step first (pure), so nothing can fail between the write and the record.
    const SLICE = CHUNK * 8;
    const deltas: MeshDelta[] = [];
    for (const { mesh, result } of live) {
      const verts = result.changed;
      const picks: Arr[] = [];
      for (const a of [result.before.index, result.before.weight, result.after.index, result.after.weight] as Arr[]) {
        const out = new (a.constructor as new (n: number) => Arr)(verts.length * INFLUENCES);
        for (let i0 = 0; i0 < verts.length; i0 += SLICE) {
          yield tick("history: record", 0, 1, i0, verts.length);
          const part = verts.subarray(i0, i0 + SLICE);
          copyVertices(out.subarray(i0 * INFLUENCES) as Arr, null, a, part, part.length);
        }
        picks.push(out);
      }
      deltas.push({ mesh, key: result.key, verts: verts.slice(), beforeI: picks[0], beforeW: picks[1], afterI: picks[2], afterW: picks[3] });
    }
    // Fingerprints of the skins before and after (pure, so computed here, not in the write below).
    const hashBefore = new Map<SkinnedMesh, string>();
    const hashAfter = new Map<SkinnedMesh, string>();
    for (const { mesh, result } of live) {
      yield tick("history: record", 0, 1, 1, 1);
      hashBefore.set(mesh, fingerprintArrays(result.before.index, result.before.weight));
      yield tick("history: record", 0, 1, 1, 1);
      hashAfter.set(mesh, fingerprintArrays(result.after.index, result.after.weight));
    }
    yield tick("history: write", 0, 1, 1, 1);
    // From here on, all at once: check (again), write, record.
    let old: string[] | null = null;
    if (o.acceptCurrent) {
      // Restore Original with force: accept outside changes first; the old fingerprints come back on failure.
      old = meshes.map((m) => this.tracks.get(m)?.hash ?? "");
      for (const m of meshes) {
        const t = this.tracks.get(m);
        if (!t) continue;
        const v = this.checkIdentity(m, t);
        if (typeof v === "string") {
          meshes.forEach((mm, i) => this.tracks.get(mm) && (this.tracks.get(mm)!.hash = old![i]));
          throw new HistoryConflict(`restore refused — ${t.key.path}: ${v}`, [t.key.path]);
        }
        t.hash = fingerprint(v);
      }
    }
    try {
      // Unchanged meshes: the usual check. Changed ones: the same guarantee, cheaper — the job's starting
      // copy has the fingerprint the history expects, and commitRepairs below checks the mesh still equals it.
      this.checkMeshes(meshes.filter((m) => !hashBefore.has(m)), "apply");
      const bad: string[] = [];
      const reasons: string[] = [];
      let notPrepared: string | null = null;
      for (const { mesh, result } of live) {
        const t = this.tracks.get(mesh);
        const v = t ? this.checkIdentity(mesh, t) : skinViews(mesh);
        if (typeof v === "string") {
          if (!t) throw new Error(`apply: ${mesh.name}: ${v}`);
          bad.push(t.key.path);
          reasons.push(`${t.key.path}: ${v}`);
          continue;
        }
        // Does the mesh still hold the job's starting copy?
        const at = Math.min(firstDifferentVertex(v.weight, result.before.weight as AnyTyped), firstDifferentVertex(v.index, result.before.index as AnyTyped));
        // As before: changed outside the history → conflict; else (the history moved on since the job started) → not prepared for it.
        const outside = t && (at === Infinity ? hashBefore.get(mesh) !== t.hash : hashBefore.get(mesh) === t.hash || fingerprint(v) !== t.hash);
        if (outside) {
          bad.push(t.key.path);
          reasons.push(`${t.key.path}: its weights were changed outside the weight history`);
        } else if (at !== Infinity) notPrepared ??= `${result.key.path}: weights changed since the repair was prepared (vertex ${at})`;
      }
      if (bad.length) throw new HistoryConflict(`apply refused — ${reasons.join("; ")}`, bad);
      if (notPrepared) throw new Error(notPrepared);
      const bytes = deltas.reduce((a, d) => a + arrBytes(d.verts) + arrBytes(d.beforeI) * 2 + arrBytes(d.beforeW) * 2, 0);
      const step: HistoryStep = { id: this.nextId, label, time: Date.now(), meshes: deltas, bytes };
      commitRepairs(live, { valuesChecked: true }); // (values checked just above) throws without writing anything if it can't
      this.nextId++;
      for (const { mesh, result } of live) this.track(mesh, result.before);
      this.push(step);
      // The changed meshes now hold exactly the results' values; the others were not written.
      for (const { mesh } of live) this.tracks.get(mesh)!.hash = hashAfter.get(mesh)!;
      this.emit();
      return step;
    } catch (e) {
      if (old) meshes.forEach((m, i) => this.tracks.get(m) && (this.tracks.get(m)!.hash = old![i]));
      throw e;
    }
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
    return drain(this.restoreOriginalSteps(options));
  }

  /** restoreOriginal() in slices (see applySteps). */
  *restoreOriginalSteps(options: { force?: boolean } = {}): Steps<HistoryStep | null> {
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
    const items: { mesh: SkinnedMesh; result: RepairResult }[] = [];
    const SLICE = CHUNK * 32;
    for (const mesh of meshes) {
      const t = this.tracks.get(mesh)!;
      const v = views.get(mesh)!;
      yield tick("restore: compare", 0, 1, 0, 1);
      const now: SkinData = { ...t.original, index: compactCopy(v.index) as SkinData["index"], weight: compactCopy(v.weight) as SkinData["weight"] };
      const n = now.weight.length / INFLUENCES;
      const mark = new Uint8Array(n);
      for (const [a, b] of [[now.weight, t.original.weight], [now.index, t.original.index]] as [Arr, Arr][])
        for (let e = 0; e < a.length; e += SLICE) {
          yield tick("restore: compare", 0, 1, e, a.length);
          markDifferences(a.subarray(e, e + SLICE), b.subarray(e, e + SLICE), INFLUENCES, mark.subarray(e / INFLUENCES));
        }
      const changed = verticesOf(mark);
      items.push({ mesh, result: { key: t.key, before: now, after: t.original, changed, unrepaired: [], stepCounts: {} } });
    }
    return yield* this.applySteps("Restore original", items, { acceptCurrent: !!options.force });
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
