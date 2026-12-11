import { describe, expect, it } from "vitest";
import { applyBoneChains } from "./boneChains";
import { gridMesh, modelOf } from "./weights/fixtures";
import type { BoneChain } from "@/types/scene";

/**
 * A skin influence on a bone past the skeleton (a broken file) must not land on a bone
 * that applyBoneChains appends: indices first.. become the new chain bones.
 */
describe("bone chains and out-of-range bone indices", () => {
  it("an index equal to the old bone count is not given to the new chain bone", () => {
    const cols = 10, rows = 6, n = cols * rows;
    const w = new Float32Array(n * 4), idx = new Uint16Array(n * 4);
    for (let v = 0; v < n; v++) {
      idx.set([0, 1, 0, 0], v * 4);
      w.set([0.7, 0.3, 0, 0], v * 4);
    }
    const bad = [3, 17, 42];
    for (const v of bad) idx[v * 4] = 3; // the skeleton has 3 bones (0..2): 3 is past it
    const mesh = gridMesh({ cols, rows, bones: 3, weights: w, index: idx, name: "Body" });
    const root = modelOf(mesh);
    const chain: BoneChain = { id: "t", name: "Tail", points: [[4.5, 2.5, 0], [4.5, 2.5, -2], [4.5, 2.5, -4]], parent: null, radius: 0.5, kind: "tail", amplitude: 20, speed: 1, inertia: 1, matchMotion: false };
    const rigs = applyBoneChains(root, [chain]);
    expect(rigs.length).toBe(1);
    expect(mesh.skeleton.bones.length).toBeGreaterThan(3); // chain bones were added (index 3 is now a real bone)
    const si = mesh.geometry.getAttribute("skinIndex"), sw = mesh.geometry.getAttribute("skinWeight");
    // The broken vertices are far from the chain (radius 0.5): nothing may be weighted to its bones.
    for (const v of bad) {
      const infl = [0, 1, 2, 3].map((k) => [si.getComponent(v, k), sw.getComponent(v, k)]).filter(([, x]) => x > 0);
      expect(infl.filter(([b]) => b >= 3), `vertex ${v}`).toEqual([]);
      expect(infl.reduce((a, [, x]) => a + x, 0)).toBeCloseTo(1, 5);
    }
  });
});
