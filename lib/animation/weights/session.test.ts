import { describe, expect, it } from "vitest";
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, SkinnedMesh, type Object3D } from "three";
import { WeightRepairSession, DEFAULT_PARAMS, type RepairKind } from "./session";
import { WeightJobRunner, inProcessWorker, type WorkerLike } from "./runner";
import { gridMesh, modelOf, skinSnapshot } from "./fixtures";
import { overrideRecipe, applyWeightOverride } from "./override";
import { collectSkinnedMeshes } from "./validate";
import { applyAutoRig, estimateJoints } from "@/lib/animation/autoRig";
import type { WeightOverrideRef } from "./types";

const OWN = overrideRecipe({ autoRigged: false });

/** Own-skeleton grid centered on x = 0 with zero, NaN and unnormalized vertices; bones Hips / arm.L / arm.R. */
function native(name = "Body") {
  const cols = 10, rows = 4, n = cols * rows;
  const w = new Float32Array(n * 4);
  const idx = new Uint16Array(n * 4);
  for (let v = 0; v < n; v++) {
    idx.set([v % cols >= 5 ? 1 : 2, 0, 0, 0], v * 4);
    w.set([0.7, 0.2, 0, 0], v * 4);
    if (v % 9 === 0) w.set([0, 0, 0, 0], v * 4);
    if (v % 13 === 0) w[v * 4] = NaN;
  }
  const mesh = gridMesh({ cols, rows, bones: 3, weights: w, index: idx, name });
  mesh.geometry.translate(-(cols - 1) / 2, 0, 0);
  mesh.skeleton.bones.forEach((b, i) => (b.name = ["Hips", "arm.L", "arm.R"][i]));
  return mesh;
}

const runner = () => new WeightJobRunner({ createWorker: inProcessWorker });
const make = (root: Object3D, weightOverride?: WeightOverrideRef, recipe = OWN) => WeightRepairSession.create(root, { recipe, weightOverride, runner: runner() });

/** In tests the saved data is read from this map (no blob: fetch in Node). */
const blobs = new Map<string, ArrayBuffer>();
async function saveOf(s: WeightRepairSession) {
  const ref = await s.buildSave();
  if (ref) {
    const r = await fetch(ref.src).catch(() => null);
    if (r) blobs.set(ref.src, await r.arrayBuffer());
  }
  return ref;
}

describe("session: repairs, history, persistence", () => {
  it("opens with a report; nothing saved → 'none'", async () => {
    const s = await make(modelOf(native()));
    expect(s.state.report!.errorCount).toBeGreaterThan(0);
    expect(s.state.persistence).toBe("none");
    expect(s.state.meshes).toEqual([{ path: "Armature/Body", name: "Body", vertices: 40, selected: true, sharedWith: null }]);
    s.dispose();
  });

  it("every operation is exactly one undo step; the report and state follow; undo / redo work", async () => {
    const s = await make(modelOf(native()));
    const order: RepairKind[] = ["removeInvalid", "normalize", "zero", "limit", "smooth", "mirror"];
    for (const k of order) {
      const before = s.history.info().undo.length;
      await s.run(k, { ...DEFAULT_PARAMS, limit: 1 });
      expect(s.state.error, k).toBeNull();
      expect(s.history.info().undo.length, k).toBe(before + 1);
      expect(s.state.persistence).toBe("unsaved");
    }
    expect(s.state.report!.errorCount).toBe(0);
    expect(s.state.undoLabel).toBe("Mirror");
    await s.undo();
    expect(s.state.redoLabel).toBe("Mirror");
    await s.redo();
    expect(s.state.canRedo).toBe(false);
    s.dispose();
  });

  it("a cancelled repair adds no step and changes nothing", { timeout: 60000 }, async () => {
    const big = gridMesh({ cols: 300, rows: 300, bones: 3 });
    const root = modelOf(big);
    const s = await make(root);
    const snap = skinSnapshot(root);
    const p = s.run("smooth", { ...DEFAULT_PARAMS, smoothIterations: 20 });
    await new Promise((r) => setTimeout(r, 30));
    s.cancel();
    await p;
    expect(s.history.canUndo()).toBe(false);
    expect(s.state.last?.label).toMatch(/cancelled/);
    expect(skinSnapshot(root)).toEqual(snap);
    s.dispose();
  });

  it("a failed repair (worker error) adds no step and shows the error", async () => {
    let w: WorkerLike | null = null;
    const r = new WeightJobRunner({
      createWorker: () => {
        const inner = inProcessWorker();
        w = { ...inner, postMessage: () => queueMicrotask(() => w!.onerror?.({ message: "boom" })), terminate: () => inner.terminate(), onmessage: null, onerror: null };
        return w;
      },
    });
    const s = await WeightRepairSession.create(modelOf(native()), { recipe: OWN, runner: r });
    await s.run("normalize");
    expect(s.history.canUndo()).toBe(false);
    expect(s.state.error).toMatch(/failed: worker error: boom/);
    s.dispose();
  });

  it("Restore Original goes back to the base skin, also when the model was loaded with saved repairs", async () => {
    const a = modelOf(native());
    const sa = await make(a);
    const base = skinSnapshot(a);
    await sa.run("removeInvalid");
    await sa.run("normalize");
    const ref = (await saveOf(sa))!;
    sa.markSaved(ref);
    expect(sa.state.persistence).toBe("saved");
    // Reload: a fresh base model + the saved repairs.
    const b = modelOf(native());
    const sb = await WeightRepairSession.create(b, { recipe: OWN, weightOverride: ref, runner: runner() });
    expect(sb.overrideStatus.state).toBe("applied");
    expect(sb.state.persistence).toBe("saved");
    expect(skinSnapshot(b).map((x) => x.bytes)).toEqual(skinSnapshot(a).map((x) => x.bytes));
    await sb.restoreOriginal();
    expect(skinSnapshot(b).map((x) => x.bytes)).toEqual(base.map((x) => x.bytes));
    expect(sb.state.persistence).toBe("unsaved");
    // Saving the original state removes the saved repairs.
    expect(await sb.buildSave()).toBeUndefined();
    sa.dispose();
    sb.dispose();
  });

  it("stale and invalid saved repairs are reported, not applied", async () => {
    const a = modelOf(native());
    const sa = await make(a);
    await sa.run("removeInvalid");
    const ref = (await saveOf(sa))!;
    // Other recipe (e.g. moved joints): stale-recipe.
    const s1 = await WeightRepairSession.create(modelOf(native()), { recipe: overrideRecipe({ autoRigged: false, boneMoves: { Hips: [0, 0.1, 0] } }), weightOverride: ref, runner: runner() });
    expect(s1.state.persistence).toBe("stale-recipe");
    // Same recipe, other base weights: stale-base (apply anyway possible).
    const changed = native();
    (changed.geometry.attributes.skinWeight.array as Float32Array)[4] = 0.75;
    const s2 = await make(modelOf(changed), ref);
    expect(s2.state.persistence).toBe("stale-base");
    expect(s2.overrideStatus).toMatchObject({ canApplyAnyway: true });
    // Geometry changed: invalid.
    const moved = native();
    (moved.geometry.attributes.position.array as Float32Array)[0] += 0.3;
    const s3 = await make(modelOf(moved), ref);
    expect(s3.state.persistence).toBe("invalid");
    expect(s3.state.persistenceReason).toMatch(/no mesh with this geometry/);
    for (const s of [sa, s1, s2, s3]) s.dispose();
  });

  it("meshes sharing one geometry: repaired once, through the first", async () => {
    const a = native("A");
    const b = new SkinnedMesh(a.geometry, new MeshBasicMaterial());
    b.name = "B";
    b.add(a.skeleton.bones[0].clone());
    b.bind(a.skeleton, a.bindMatrix);
    const root = modelOf(a, b);
    const s = await make(root);
    expect(s.state.meshes.map((m) => [m.name, m.selected, m.sharedWith])).toEqual([
      ["A", true, null],
      ["B", false, "Armature/A"],
    ]);
    s.setSelected("Armature/B", true); // refused: shared
    expect(s.state.meshes[1].selected).toBe(false);
    await s.run("removeInvalid");
    expect(s.state.error).toBeNull();
    expect(s.history.info().undo[0].vertices).toBeGreaterThan(0);
    // One step, only A's vertices (B shares the geometry: not written a second time).
    expect(s.history.info().undo).toHaveLength(1);
    expect(s.history.info().undo[0].vertices).toBe(s.state.last!.changed);
    expect(s.state.last!.changed).toBeLessThanOrEqual(40);
    s.dispose();
  });

  it("visualization stays read-only and follows the repairs", async () => {
    const root = modelOf(native());
    const s = await make(root);
    const snap = skinSnapshot(root);
    await s.showViz(true);
    for (const mode of ["boneWeight", "distribution", "dominant", "heatmap", "problems", "seams"] as const) await s.setViz({ mode, bone: "arm.L", showProblems: true });
    expect(skinSnapshot(root)).toEqual(snap);
    expect(s.state.viz.shown).toBe(true);
    await s.run("removeInvalid");
    expect(s.history.canUndo()).toBe(true);
    await s.showViz(false);
    expect(s.state.viz.shown).toBe(false);
    s.dispose();
  });
});

describe("session on an auto-rigged model", () => {
  it("repair → save → fresh auto-rig + saved repairs = the repaired bytes", async () => {
    const build = () => {
      const root = new Group();
      const m = new Mesh(new BoxGeometry(0.5, 1.8, 0.3, 4, 18, 3), new MeshBasicMaterial());
      m.position.y = 0.9;
      m.name = "Statue";
      root.add(m);
      const joints = estimateJoints(root);
      applyAutoRig(root, joints);
      return { root, recipe: overrideRecipe({ autoRigged: true, joints }) };
    };
    const a = build();
    const sa = await WeightRepairSession.create(a.root, { recipe: a.recipe, runner: runner() });
    await sa.run("smooth", { ...DEFAULT_PARAMS, smoothIterations: 3 });
    expect(sa.history.canUndo()).toBe(true);
    const ref = (await saveOf(sa))!;
    const b = build();
    const st = await applyWeightOverride(b.root, ref, b.recipe, async (src) => blobs.get(src)!);
    expect(st).toMatchObject({ state: "applied" });
    expect(skinSnapshot(b.root).map((x) => x.bytes)).toEqual(skinSnapshot(a.root).map((x) => x.bytes));
    expect(collectSkinnedMeshes(b.root)).toHaveLength(1);
    sa.dispose();
  });
});
