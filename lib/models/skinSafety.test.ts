import { describe, expect, it } from "vitest";
import { Box3, BufferAttribute, Raycaster, type SkinnedMesh, Vector3 } from "three";
import { findInvalidBoneIndices, installSafeSkinning, threeApplyBoneTransform } from "./skinSafety";
import { parseBuffer } from "./modelLoader";
import { WeightRepairSession } from "@/lib/animation/weights/session";
import { WeightJobRunner, inProcessWorker } from "@/lib/animation/weights/runner";
import { WeightVisualizer } from "@/lib/animation/weights/visualize";
import { mirrorBoneMap } from "@/lib/animation/weights/mirror";
import { collectSkinnedMeshes } from "@/lib/animation/weights/validate";
import { AnimationMixer } from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";

/**
 * A real binary glTF (GLB): one skinned quad strip on 2 joints. `bad` vertices
 * get a weighted influence on joint 7 (the skin has 2 joints), as broken exporters write.
 */
function glb(o: { bad: number[]; vertices?: number; jointNames?: (string | undefined)[]; animate?: boolean }) {
  const n = o.vertices ?? 8;
  const pos = new Float32Array(n * 3);
  for (let v = 0; v < n; v++) pos.set([v % 2, Math.floor(v / 2), 0], v * 3);
  const joints = new Uint16Array(n * 4);
  const weights = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) {
    joints.set([0, 1, 0, 0], v * 4);
    weights.set([0.6, 0.4, 0, 0], v * 4);
    if (o.bad.includes(v)) {
      joints.set([0, 7, 0, 0], v * 4);
      weights.set([0.5, 0.5, 0, 0], v * 4);
    }
  }
  const tris: number[] = [];
  for (let r = 0; r + 1 < n / 2; r++) {
    const a = r * 2;
    tris.push(a, a + 1, a + 3, a, a + 3, a + 2);
  }
  const idx = new Uint16Array(tris.length + (tris.length % 2)); // 4-byte aligned
  idx.set(tris);
  // Optional clip: joint 2 (the second bone) turns 90° about z over 1 s.
  const times = new Float32Array([0, 1]);
  const rots = new Float32Array([0, 0, 0, 1, 0, 0, Math.SQRT1_2, Math.SQRT1_2]);
  const parts = [pos, joints, weights, idx, ...(o.animate ? [times, rots] : [])].map((a) => new Uint8Array(a.buffer));
  const offsets: number[] = [];
  let len = 0;
  for (const p of parts) {
    offsets.push(len);
    len += p.byteLength;
  }
  const bin = new Uint8Array(len);
  parts.forEach((p, i) => bin.set(p, offsets[i]));
  const names = o.jointNames ?? ["Hips", "Spine"];
  const json = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0, 1] }],
    nodes: [
      { name: "Body", mesh: 0, skin: 0 },
      { ...(names[0] !== undefined ? { name: names[0] } : {}), children: [2] },
      { ...(names[1] !== undefined ? { name: names[1] } : {}), translation: [0, 1, 0] },
    ],
    skins: [{ joints: [1, 2] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, JOINTS_0: 1, WEIGHTS_0: 2 }, indices: 3 }] }],
    buffers: [{ byteLength: len }],
    bufferViews: parts.map((p, i) => ({ buffer: 0, byteOffset: offsets[i], byteLength: p.byteLength })),
    accessors: [
      { bufferView: 0, componentType: 5126, count: n, type: "VEC3", min: [0, 0, 0], max: [1, n / 2 - 1, 0] },
      { bufferView: 1, componentType: 5123, count: n, type: "VEC4" },
      { bufferView: 2, componentType: 5126, count: n, type: "VEC4" },
      { bufferView: 3, componentType: 5123, count: tris.length, type: "SCALAR" },
      ...(o.animate
        ? [
            { bufferView: 4, componentType: 5126, count: 2, type: "SCALAR", min: [0], max: [1] },
            { bufferView: 5, componentType: 5126, count: 2, type: "VEC4" },
          ]
        : []),
    ],
    ...(o.animate ? { animations: [{ name: "Bend", samplers: [{ input: 4, output: 5 }], channels: [{ sampler: 0, target: { node: 2, path: "rotation" } }] }] } : {}),
  };
  let jsonBytes = new TextEncoder().encode(JSON.stringify(json));
  const pad = (4 - (jsonBytes.length % 4)) % 4;
  if (pad) {
    const j = new Uint8Array(jsonBytes.length + pad).fill(0x20);
    j.set(jsonBytes);
    jsonBytes = j;
  }
  const total = 12 + 8 + jsonBytes.length + 8 + bin.length;
  const out = new ArrayBuffer(total);
  const dv = new DataView(out);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jsonBytes.length, true);
  dv.setUint32(16, 0x4e4f534a, true);
  new Uint8Array(out, 20, jsonBytes.length).set(jsonBytes);
  dv.setUint32(20 + jsonBytes.length, bin.length, true);
  dv.setUint32(24 + jsonBytes.length, 0x004e4942, true);
  new Uint8Array(out, 28 + jsonBytes.length).set(bin);
  return out;
}

const skinned = (root: { traverse(f: (o: unknown) => void): void }) => {
  let m: SkinnedMesh | null = null;
  root.traverse((o) => {
    if ((o as SkinnedMesh).isSkinnedMesh) m = o as SkinnedMesh;
  });
  return m! as SkinnedMesh;
};

describe("skins with bone indices that point at no bone", () => {
  it("three.js's own method throws on such a GLB (what crashed the import)", async () => {
    const { scene } = await parseBuffer(glb({ bad: [3] }), { format: "gltf", name: "bad.glb" });
    scene.updateMatrixWorld(true);
    const m = skinned(scene);
    expect(() => threeApplyBoneTransform.call(m, 3, new Vector3())).toThrow(TypeError);
    expect(() => m.applyBoneTransform(3, new Vector3())).not.toThrow(); // installed by the loader
  });

  it("import sizing (Box3.setFromObject), precise boxes, bounding sphere and raycasting work", async () => {
    installSafeSkinning();
    const { scene } = await parseBuffer(glb({ bad: [3, 5] }), { format: "gltf", name: "bad.glb" });
    scene.updateMatrixWorld(true);
    const box = new Box3().setFromObject(scene);
    expect(Number.isFinite(box.min.y) && Number.isFinite(box.max.y)).toBe(true);
    expect(new Box3().setFromObject(scene, true).isEmpty()).toBe(false);
    const m = skinned(scene);
    m.computeBoundingSphere();
    expect(Number.isFinite(m.boundingSphere!.radius)).toBe(true);
    const ray = new Raycaster(new Vector3(0.5, 1, 5), new Vector3(0, 0, -1));
    expect(() => ray.intersectObject(scene, true)).not.toThrow();
  });

  it("the skin data is not changed: the invalid influences are kept and reported", async () => {
    const { scene } = await parseBuffer(glb({ bad: [3, 5] }), { format: "gltf", name: "bad.glb" });
    const m = skinned(scene);
    const si = m.geometry.getAttribute("skinIndex") as BufferAttribute;
    expect(si.getComponent(3, 1)).toBe(7);
    expect(findInvalidBoneIndices(scene)).toEqual([{ mesh: "Body", vertices: 2, boneCount: 2 }]);
  });

  it("valid skins give exactly three.js's result", async () => {
    const { scene } = await parseBuffer(glb({ bad: [] }), { format: "gltf", name: "ok.glb" });
    const m = skinned(scene);
    m.skeleton.bones[1].rotation.z = 0.7;
    scene.updateMatrixWorld(true);
    // three's formula, written out: Σ w · (bindInv · bone · boneInv · bind · p)
    for (let v = 0; v < 8; v++) {
      const got = m.getVertexPosition(v, new Vector3());
      const p = new Vector3().fromBufferAttribute(m.geometry.getAttribute("position") as BufferAttribute, v).applyMatrix4(m.bindMatrix);
      const want = new Vector3();
      const si = m.geometry.getAttribute("skinIndex") as BufferAttribute, sw = m.geometry.getAttribute("skinWeight") as BufferAttribute;
      for (let k = 0; k < 4; k++) {
        const w = sw.getComponent(v, k);
        if (!w) continue;
        const b = si.getComponent(v, k);
        const t = p.clone().applyMatrix4(m.skeleton.bones[b].matrixWorld.clone().multiply(m.skeleton.boneInverses[b]));
        want.addScaledVector(t, w);
      }
      want.applyMatrix4(m.bindMatrixInverse);
      expect(got.distanceTo(want)).toBeLessThan(1e-12);
    }
    expect(findInvalidBoneIndices(scene)).toEqual([]);
  });

  it("the imported model reaches Weight Repair: Remove Invalid fixes the vertices, one undo step", async () => {
    const { scene } = await parseBuffer(glb({ bad: [3, 5] }), { format: "gltf", name: "bad.glb" });
    const s = await WeightRepairSession.create(scene, { recipe: "own", runner: new WeightJobRunner({ createWorker: inProcessWorker }) });
    await s.validate();
    const before = s.state.report!;
    expect(before.byKind["bone-index-out-of-range" as never] ?? before.errorCount).toBeGreaterThan(0);
    expect(before.validVertices).toBe(6);
    await s.run("removeInvalid");
    expect(s.history.info().undo.length).toBe(1);
    expect(findInvalidBoneIndices(scene)).toEqual([]);
    await s.validate();
    expect(s.state.report!.validVertices).toBe(8);
    s.dispose();
  });
});

describe("bones without names", () => {
  it("both loaders give \"\"; the import names them Bone_0, Bone_1… uniquely and stably", async () => {
    const a = await parseBuffer(glb({ bad: [], jointNames: [undefined, undefined] }), { format: "gltf", name: "anon.glb" });
    const b = await parseBuffer(glb({ bad: [], jointNames: [undefined, undefined] }), { format: "gltf", name: "anon.glb" });
    const names = skinned(a.scene).skeleton.bones.map((x) => x.name);
    expect(names).toEqual(["Bone_0", "Bone_1"]);
    expect(skinned(b.scene).skeleton.bones.map((x) => x.name)).toEqual(names); // same file → same names (saved data keyed by name keeps matching)
    expect(skinned(a.scene).skeleton.bones.every((x) => x.userData.generatedName === true && x.userData.originalName === "")).toBe(true);
  });

  it("named bones are untouched; a generated name never takes an existing one", async () => {
    const { scene } = await parseBuffer(glb({ bad: [], jointNames: ["Bone_0", undefined] }), { format: "gltf", name: "mixed.glb" });
    expect(skinned(scene).skeleton.bones.map((x) => x.name)).toEqual(["Bone_0", "Bone_1"]);
    expect(skinned(scene).skeleton.bones[0].userData.generatedName).toBeUndefined();
  });

  it("the file's own clip still moves the renamed bone, also on a copy of the scene", async () => {
    const { scene, animations } = await parseBuffer(glb({ bad: [], jointNames: [undefined, undefined], animate: true }), { format: "gltf", name: "anon.glb" });
    expect(animations[0].tracks[0].name).toBe("Bone_1.quaternion");
    for (const root of [scene, cloneSkinned(scene)]) {
      const mixer = new AnimationMixer(root);
      mixer.clipAction(animations[0]).play();
      mixer.setTime(0.5); // halfway: 45° about z
      expect(skinned(root).skeleton.bones[1].quaternion.z).toBeCloseTo(Math.sin(Math.PI / 8), 5);
    }
  });

  it("weight repair, visualizer bone list and mirror pairs see distinct bones", async () => {
    const { scene } = await parseBuffer(glb({ bad: [3], jointNames: [undefined, undefined] }), { format: "gltf", name: "anon.glb" });
    const items = collectSkinnedMeshes(scene);
    const viz = new WeightVisualizer(items);
    expect(viz.boneNames()).toEqual(["Bone_0", "Bone_1"]);
    viz.dispose();
    const map = mirrorBoneMap(["Bone_0", "Bone_1"]);
    expect(map.ambiguous).toEqual([]);
    const s = await WeightRepairSession.create(scene, { recipe: "own", runner: new WeightJobRunner({ createWorker: inProcessWorker }) });
    await s.run("removeInvalid");
    expect(s.history.info().undo.length).toBe(1);
    await s.run("normalize"); // nothing left to change: no step
    expect(s.history.info().undo.length).toBe(1);
    await s.validate();
    expect(s.state.report!.validVertices).toBe(s.state.report!.totalVertices);
    s.dispose();
  });
});
