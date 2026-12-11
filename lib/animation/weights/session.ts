/**
 * Weight repair session: what the Rig Studio "Tuzatish" (Weight Repair) tab
 * drives. It only connects the parts made before:
 *
 *   validate.ts   — the report (in slices)
 *   runner.ts     — repairs in a background worker (progress, cancel, checked results)
 *   history.ts    — one undo step per finished repair, Restore Original (seeded with the base skin)
 *   visualize.ts  — the read-only views
 *   override.ts   — saved repairs (weightOverride)
 *
 * It works on the *base* model (auto-rig + paint, or the own skeleton + moved
 * joints — no bone chains / finger bones / held items, which are rebuilt from
 * their own settings), as the saved repairs are applied at that point.
 *
 * Plain class, kept outside Zustand (it holds three.js objects). The UI reads
 * `state` (a new object on every change) through `subscribe`.
 */
import type { Object3D, SkinnedMesh } from "three";
import type { MeshKey, SkinData, ValidationReport, WeightOverrideRef } from "./types";
import { collectSkinnedMeshes, validateMeshesSteps } from "./validate";
import { extractSkin } from "./repair";
import { HistoryConflict, WeightHistory } from "./history";
import { WeightJobRunner, runRepairJob } from "./runner";
import type { JobOp, JobProgress } from "./jobs";
import { DEFAULT_VIZ, WeightVisualizer, type VizOptions } from "./visualize";
import { type OverrideStatus, applyWeightOverride, buildOverride, overrideBlobUrl } from "./override";
import { drive } from "./progress";

export type RepairKind = "normalize" | "limit" | "removeInvalid" | "zero" | "smooth" | "mirror";

export const REPAIR_LABELS: Record<RepairKind, string> = {
  normalize: "Normalize",
  limit: "Limit influences",
  removeInvalid: "Remove invalid",
  zero: "Zero weight repair",
  smooth: "Smooth",
  mirror: "Mirror",
};

export interface RepairParams {
  limit: number;
  smoothStrength: number;
  smoothIterations: number;
  mirrorAxis: "x" | "y" | "z";
  mirrorDirection: "+to-" | "-to+";
  mirrorCenter: number;
  /** Explicit mirror bone pairs (either direction). */
  boneMap: Record<string, string>;
}

export const DEFAULT_PARAMS: RepairParams = {
  limit: 4,
  smoothStrength: 0.5,
  smoothIterations: 3,
  mirrorAxis: "x",
  mirrorDirection: "+to-",
  mirrorCenter: 0,
  boneMap: {},
};

/**
 * - none: no saved repairs, nothing changed;
 * - saved: what is on screen is what the asset holds;
 * - unsaved: repairs since the last save;
 * - stale-recipe: saved repairs made on other auto-rig joints / paint / version or moved joints (not applied);
 * - stale-base: saved repairs made on other base weights, geometry and skeleton match (not applied; can be applied anyway);
 * - invalid: saved repairs that cannot be applied (missing mesh, changed geometry, damaged data…).
 */
export type Persistence = "none" | "saved" | "unsaved" | "stale-recipe" | "stale-base" | "invalid";

export interface SessionMesh {
  path: string;
  name: string;
  vertices: number;
  selected: boolean;
  /** Its geometry is shared with an earlier mesh: repaired through that one (never twice). */
  sharedWith: string | null;
}

export interface SessionState {
  meshes: SessionMesh[];
  boneNames: string[];
  report: ValidationReport | null;
  validating: boolean;
  /** A running repair: its label and latest progress. */
  job: { label: string; progress: JobProgress | null } | null;
  /** The saved repairs are being built: repairs, undo and redo wait (the save must match what is recorded as saved). */
  saving: boolean;
  /** Last finished operation, for the user. */
  last: { label: string; changed: number; unrepaired: number; reasons: string[] } | null;
  error: string | null;
  persistence: Persistence;
  persistenceReason: string | null;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
  /** preparing: the visualizer is computing per-vertex data (seams, problems) — can take seconds on large meshes. */
  viz: VizOptions & { shown: boolean; preparing: boolean; /** 0–100 while preparing, when known. */ progress: number | null };
}

export class WeightRepairSession {
  readonly root: Object3D;
  readonly recipe: string;
  readonly history = new WeightHistory();
  readonly runner: WeightJobRunner;
  readonly visualizer: WeightVisualizer;
  private items: { mesh: SkinnedMesh; key: MeshKey }[];
  private bases = new Map<SkinnedMesh, SkinData>();
  private selected = new Set<SkinnedMesh>();
  private sharedWith = new Map<SkinnedMesh, string>();
  private ref: WeightOverrideRef | undefined;
  private loadStatus: OverrideStatus;
  /** Id of the history's top step when the screen matched the saved state (null = at load). */
  private savedTop: number | null = null;
  private savedOnce = false;
  private abort: AbortController | null = null;
  private listeners = new Set<() => void>();
  private disposed = false;
  state: SessionState;

  private constructor(root: Object3D, recipe: string, ref: WeightOverrideRef | undefined, status: OverrideStatus, bases: Map<SkinnedMesh, SkinData>, runner: WeightJobRunner) {
    this.root = root;
    this.recipe = recipe;
    this.ref = ref;
    this.loadStatus = status;
    this.bases = bases;
    this.runner = runner;
    this.items = collectSkinnedMeshes(root);
    // Meshes sharing one geometry: only the first is repaired (the others show the same data).
    const byGeo = new Map<unknown, string>();
    for (const it of this.items) {
      const first = byGeo.get(it.mesh.geometry);
      if (first) this.sharedWith.set(it.mesh, first);
      else {
        byGeo.set(it.mesh.geometry, it.key.path);
        this.selected.add(it.mesh);
      }
    }
    this.visualizer = new WeightVisualizer(this.items, {
      seamRunner: runner,
      onProgress: (p) => {
        const now = performance.now();
        if (p !== null && p < 100 && now - this.vizProgressAt < 80) return;
        this.vizProgressAt = now;
        this.vizProgress = p === null ? null : Math.round(p);
        this.update({});
      },
    });
    this.state = this.snapshot({ report: null, validating: false, job: null, last: null, error: null });
  }

  /**
   * Build a session on a base-stage model: copy every mesh's base skin, then
   * apply the saved repairs (if any) on top, seed the history's originals with
   * the base skin, and run the first validation.
   */
  static async create(root: Object3D, o: { recipe: string; weightOverride?: WeightOverrideRef; runner?: WeightJobRunner }): Promise<WeightRepairSession> {
    const items = collectSkinnedMeshes(root);
    const bases = new Map<SkinnedMesh, SkinData>();
    for (const { mesh, key } of items) {
      try {
        bases.set(mesh, extractSkin(mesh, key));
      } catch {
        /* a mesh that can't be read: the report says why; it can't be repaired */
      }
    }
    let status: OverrideStatus = { state: "none" };
    if (o.weightOverride) status = await applyWeightOverride(root, o.weightOverride, o.recipe);
    const s = new WeightRepairSession(root, o.recipe, o.weightOverride, status, bases, o.runner ?? new WeightJobRunner());
    for (const [mesh, base] of bases) s.history.seedOriginal(mesh, base);
    s.history.subscribe(() => s.update({}));
    await s.validate();
    return s;
  }

  // ---------- state ----------

  private snapshot(p: Partial<SessionState>): SessionState {
    const prev = this.state;
    const info = this.history.info();
    const top = info.undo.at(-1)?.id ?? null;
    const dirty = top !== this.savedTop;
    let persistence: Persistence;
    let reason: string | null = null;
    if (this.savedOnce) persistence = dirty ? "unsaved" : this.ref ? "saved" : "none";
    else if (this.loadStatus.state === "applied") persistence = dirty ? "unsaved" : "saved";
    else if (this.loadStatus.state === "skipped") {
      reason = this.loadStatus.reason;
      persistence = dirty ? "unsaved" : this.loadStatus.stale === "recipe" ? "stale-recipe" : this.loadStatus.stale === "base" ? "stale-base" : "invalid";
    } else persistence = dirty ? "unsaved" : "none";
    return {
      meshes: this.items.map(({ mesh, key }) => ({
        path: key.path,
        name: key.name,
        vertices: key.vertexCount,
        selected: this.selected.has(mesh),
        sharedWith: this.sharedWith.get(mesh) ?? null,
      })),
      boneNames: this.visualizer.boneNames(),
      report: prev?.report ?? null,
      validating: prev?.validating ?? false,
      job: prev?.job ?? null,
      saving: this.savingNow,
      last: prev?.last ?? null,
      error: prev?.error ?? null,
      ...p,
      persistence,
      persistenceReason: reason,
      canUndo: this.history.canUndo(),
      canRedo: this.history.canRedo(),
      undoLabel: info.undo.at(-1)?.label ?? null,
      redoLabel: info.redo[0]?.label ?? null,
      viz: { ...this.visualizer.options, shown: this.visualizer.isShown, preparing: this.vizPreparing > 0, progress: this.vizProgress },
    };
  }

  private update(p: Partial<SessionState>) {
    if (this.disposed) return;
    this.state = this.snapshot(p);
    this.listeners.forEach((l) => l());
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  /** What the saved repairs said on load (for "apply anyway"). */
  get overrideStatus() {
    return this.loadStatus;
  }

  // ---------- meshes ----------

  setSelected(path: string, on: boolean) {
    const it = this.items.find((x) => x.key.path === path);
    if (!it || this.sharedWith.has(it.mesh)) return;
    if (on) this.selected.add(it.mesh);
    else this.selected.delete(it.mesh);
    this.update({});
  }

  private targets() {
    return this.items.filter((x) => this.selected.has(x.mesh) && this.bases.has(x.mesh));
  }

  // ---------- validation ----------

  async validate() {
    if (this.disposed) return;
    this.update({ validating: true });
    try {
      const report = await drive(validateMeshesSteps(this.items), { isCancelled: () => this.disposed });
      this.update({ report, validating: false });
    } catch (e) {
      if (!this.disposed) this.update({ validating: false, error: `Validation failed: ${e instanceof Error ? e.message : String(e)}` });
    }
  }

  /** After the weights changed: refresh the report and the per-vertex view data. */
  private async refresh() {
    await this.vizTask(() => this.visualizer.invalidate());
    await this.validate();
  }

  /** Visualizer work that may take a while: shown as "preparing" while it runs. */
  private vizPreparing = 0;
  private vizProgress: number | null = null;
  private vizProgressAt = 0;
  private async vizTask(f: () => Promise<void>) {
    this.vizPreparing++;
    this.update({});
    try {
      await f();
    } catch (e) {
      // Read-only work: a failure leaves the weights untouched; say what happened.
      if (!this.disposed) this.update({ error: `View failed: ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      this.vizPreparing--;
      if (!this.vizPreparing) this.vizProgress = null;
      if (!this.disposed) this.update({});
    }
  }
  /** Stop preparing the view (e.g. seams on a large mesh); the previous view stays. */
  cancelViz() {
    this.visualizer.cancelPrepare();
  }

  // ---------- repairs ----------

  private opFor(kind: RepairKind, p: RepairParams): JobOp {
    switch (kind) {
      case "normalize":
        return { kind: "repair", steps: ["normalize"] };
      case "limit":
        return { kind: "repair", steps: ["limit"], options: { limit: p.limit } };
      case "removeInvalid":
        return { kind: "repair", steps: ["removeInvalid"] };
      case "zero":
        // With Remove Invalid in the same job: a vertex left with no valid influence (NaN, negative, bad
        // indices) is then repaired from its neighbours too — run alone, zero repair only sees all-zero ones.
        return { kind: "repair", steps: ["removeInvalid", "zeroFromNeighbours"] };
      case "smooth":
        return { kind: "smooth", options: { strength: p.smoothStrength, iterations: p.smoothIterations } };
      case "mirror":
        return { kind: "mirror", options: { axis: p.mirrorAxis, direction: p.mirrorDirection, center: p.mirrorCenter, boneMap: p.boneMap } };
    }
  }

  /** Run a repair on the selected meshes in the background; one undo step when it finishes. */
  async run(kind: RepairKind, params: RepairParams = DEFAULT_PARAMS) {
    if (this.disposed || this.state.job || this.historyBusy || this.savingNow) return;
    const items = this.targets();
    if (!items.length) return this.update({ error: "No mesh selected." });
    const label = kind === "limit" ? `${REPAIR_LABELS.limit} (${params.limit})` : REPAIR_LABELS[kind];
    this.abort = new AbortController();
    this.update({ job: { label, progress: null }, error: null });
    let lastPost = 0;
    const res = await runRepairJob(this.history, this.runner, label, items, this.opFor(kind, params), {
      signal: this.abort.signal,
      onProgress: (progress) => {
        const now = performance.now();
        if (now - lastPost < 80 && progress.percent < 100) return;
        lastPost = now;
        this.update({ job: { label, progress } });
      },
    });
    this.abort = null;
    if (this.disposed) return;
    if (res.status === "done") {
      const changed = res.results.reduce((a, r) => a + r.result.changed.length, 0);
      const unrepaired = res.results.reduce((a, r) => a + (r.result.unrepairedCount ?? r.result.unrepaired.length), 0);
      const reasons = [...new Set(res.results.flatMap((r) => r.result.unrepairedReasons ?? r.result.unrepaired.map((u) => u.reason)))].slice(0, 5);
      this.update({ job: null, last: { label, changed, unrepaired, reasons } });
      if (res.step) await this.refresh();
    } else if (res.status === "cancelled") this.update({ job: null, last: { label: `${label} — cancelled`, changed: 0, unrepaired: 0, reasons: [] } });
    else this.update({ job: null, error: `${label} failed: ${res.message}` });
  }

  cancel() {
    this.abort?.abort();
  }

  // ---------- history ----------

  private async historyOp(name: string, f: () => unknown) {
    if (this.state.job || this.historyBusy || this.savingNow) return;
    // Busy only while the history writes (a sliced restore): the refresh after it only reads, like saving.
    this.historyBusy = true;
    try {
      await f();
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      this.update({ error: e instanceof HistoryConflict ? `${name} refused: ${m}` : `${name} failed: ${m}` });
      return;
    } finally {
      this.historyBusy = false;
    }
    this.update({ error: null });
    await this.refresh();
  }
  /** An undo / redo / restore is writing (restore runs in slices on large meshes). */
  private historyBusy = false;
  /** buildSave() is reading the weights. */
  private savingNow = false;
  undo = () => this.historyOp("Undo", () => this.history.undo());
  redo = () => this.historyOp("Redo", () => this.history.redo());
  restoreOriginal = () => this.historyOp("Restore original", () => drive(this.history.restoreOriginalSteps(), { isCancelled: () => false }));

  // ---------- visualization ----------

  async setViz(o: Partial<VizOptions>) {
    await this.vizTask(() => this.visualizer.setOptions(o));
  }
  async showViz(on: boolean) {
    if (on) await this.vizTask(() => this.visualizer.show());
    else this.visualizer.restore();
    this.update({});
  }

  // ---------- saving ----------

  /**
   * Build the saved repairs from the current weights against the base skin.
   * Returns the new `weightOverride` (undefined = no repairs: remove the field).
   * The caller writes it into the asset (useAssetStore.putModel).
   */
  async buildSave(): Promise<WeightOverrideRef | undefined> {
    if (this.state.job || this.historyBusy) throw new Error("a repair is running");
    if (this.savingNow) throw new Error("already saving");
    // Nothing may change the weights until this returns: the caller then records this state as saved.
    this.savingNow = true;
    this.update({});
    try {
      const ops = this.history.info().undo.map((s) => s.label);
      const entries = this.items.filter((x) => this.bases.has(x.mesh) && !this.sharedWith.has(x.mesh)).map((x) => ({ ...x, base: this.bases.get(x.mesh)! }));
      const built = await buildOverride(entries, this.recipe, ops.length ? ops : (this.ref?.ops ?? []));
      return built ? { ...built.ref, src: overrideBlobUrl(built.data) } : undefined;
    } finally {
      this.savingNow = false;
      this.update({});
    }
  }

  /** The asset now holds `ref` (after the caller saved it). */
  markSaved(ref: WeightOverrideRef | undefined) {
    this.ref = ref;
    this.savedOnce = true;
    this.savedTop = this.history.info().undo.at(-1)?.id ?? null;
    this.update({});
  }

  dispose() {
    if (this.disposed) return;
    this.abort?.abort();
    this.visualizer.dispose();
    this.runner.dispose();
    this.disposed = true;
    this.listeners.clear();
  }
}

export { DEFAULT_VIZ };
