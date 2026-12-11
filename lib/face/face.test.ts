import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Bone, BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, Quaternion, type Object3D } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import type { FaceKey, FaceSettings } from "@/types/scene";
import { CHANNEL_COUNT, channelIndex } from "./channels";
import { BUILTIN_EXPRESSIONS, allExpressions, expressionVector } from "./expressions";
import { DEFAULT_FACE, blinkAt, faceAt, mixAt } from "./evaluate";
import { applyFace, bindFace, describeFace, findFaceRig, matchMorph, parseName, resetFace } from "./faceRig";

const ch = (n: string) => channelIndex(n);
const face = (p: Partial<FaceSettings>): FaceSettings => ({ ...DEFAULT_FACE, blink: { ...DEFAULT_FACE.blink, enabled: false }, ...p });

/** A mesh with the given morph target names. */
function morphMesh(names: string[]): Mesh {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  g.morphAttributes.position = names.map(() => new Float32BufferAttribute([0, 0, 0, 0, 0.1, 0, 0, 0, 0], 3));
  const m = new Mesh(g, new MeshBasicMaterial());
  m.updateMorphTargets();
  names.forEach((n, i) => (m.morphTargetDictionary![n] = i));
  for (const k of Object.keys(m.morphTargetDictionary!)) if (!names.includes(k)) delete m.morphTargetDictionary![k];
  return m;
}

/** Same GLB without textures (Node has no image decoding; the face doesn't need them). */
function withoutTextures(buf: Buffer): ArrayBuffer {
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
  delete json.textures;
  delete json.images;
  delete json.samplers;
  const strip = (o: Record<string, unknown> | undefined) => {
    if (o) for (const k of Object.keys(o)) if (/Texture$/.test(k)) delete o[k];
  };
  for (const m of json.materials ?? []) {
    strip(m);
    strip(m.pbrMetallicRoughness);
  }
  const drop = ["KHR_texture_basisu", "KHR_texture_transform"];
  json.extensionsUsed = (json.extensionsUsed ?? []).filter((e: string) => !drop.includes(e));
  json.extensionsRequired = (json.extensionsRequired ?? []).filter((e: string) => !drop.includes(e));
  let text = Buffer.from(JSON.stringify(json));
  const pad = (4 - (text.length % 4)) % 4;
  text = Buffer.concat([text, Buffer.alloc(pad, 0x20)]);
  const rest = buf.subarray(20 + jsonLen);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(20 + text.length + rest.length, 8);
  head.writeUInt32LE(text.length, 12);
  head.writeUInt32LE(0x4e4f534a, 16);
  const out = Buffer.concat([head, text, rest]);
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength);
}

async function loadGlb(path: string): Promise<Object3D> {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(withoutTextures(readFileSync(path)), "");
  return gltf.scene;
}

describe("morph name matching", () => {
  it("splits words and sides", () => {
    expect(parseName("mouthSmile_L")).toEqual({ base: "mouthsmile", side: "l" });
    expect(parseName("blendShape1.eyeBlinkLeft")).toEqual({ base: "eyeblink", side: "l" });
    expect(parseName("Eye_Blink_R")).toEqual({ base: "eyeblink", side: "r" });
  });
  it("maps ARKit, Character Creator, VRM-like and plain names", () => {
    expect(matchMorph("eyeBlinkLeft").channels).toEqual([ch("eyeBlinkLeft")]);
    expect(matchMorph("Mouth_Smile_R").channels).toEqual([ch("mouthSmileRight")]);
    expect(matchMorph("Brow_Raise_Inner_L").channels).toEqual([ch("browInnerUp")]);
    expect(matchMorph("Fcl_EYE_Close_L").channels).toEqual([ch("eyeBlinkLeft")]);
    expect(matchMorph("Blink").channels).toEqual([ch("eyeBlinkLeft"), ch("eyeBlinkRight")]);
    expect(matchMorph("jawOpen").channels).toEqual([ch("jawOpen")]);
    expect(matchMorph("Angry").expressions).toEqual(["angry"]);
    expect(matchMorph("Surprised").expressions).toEqual(["surprise"]);
    expect(matchMorph("Belly_Fat").channels).toEqual([]);
  });
});

describe("expression presets", () => {
  it("has the nine required presets with valid channels", () => {
    expect(BUILTIN_EXPRESSIONS.map((e) => e.id)).toEqual(["neutral", "happy", "sad", "angry", "fear", "surprise", "disgust", "laughing", "crying"]);
    for (const e of BUILTIN_EXPRESSIONS)
      for (const [k, v] of Object.entries(e.values)) {
        expect(channelIndex(k), `${e.id}.${k}`).toBeGreaterThanOrEqual(0);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
  });
  it("edited copies override built-ins; custom ones are added", () => {
    const all = allExpressions([{ id: "happy", name: "Mine", values: { jawOpen: 1 } }, { id: "x", name: "X", values: {} }]);
    expect(all.find((e) => e.id === "happy")!.name).toBe("Mine");
    expect(all.at(-1)!.id).toBe("x");
    expect(all.length).toBe(10);
  });
});

describe("evaluation", () => {
  const keys: FaceKey[] = [
    { id: "a", frame: 0, mix: { happy: 1 } },
    { id: "b", frame: 20, mix: { angry: 1 } },
  ];
  it("holds outside keys and blends between them", () => {
    expect(mixAt(keys, -5)).toEqual({ happy: 1 });
    expect(mixAt(keys, 50)).toEqual({ angry: 1 });
    const mid = mixAt(keys, 10);
    expect(mid.happy).toBeCloseTo(0.5);
    expect(mid.angry).toBeCloseTo(0.5);
  });
  it("morph values interpolate smoothly and stay in 0–1", () => {
    let prev = -1;
    for (let f = 0; f <= 20; f++) {
      const v = faceAt(face({ keys }), f, 24).channels[ch("mouthSmileLeft")];
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
      if (prev >= 0) expect(v).toBeLessThanOrEqual(prev + 1e-6); // smile fades out monotonically
      prev = v;
    }
  });
  it("blends several expressions and scales by intensity and strength", () => {
    const one = faceAt(face({ keys: [{ id: "k", frame: 0, mix: { happy: 0.5 } }] }), 0, 24).channels;
    const happy = expressionVector(BUILTIN_EXPRESSIONS[1]);
    expect(one[ch("mouthSmileLeft")]).toBeCloseTo(happy[ch("mouthSmileLeft")] * 0.5);
    const both = faceAt(face({ keys: [{ id: "k", frame: 0, mix: { happy: 1, surprise: 1 } }], strength: 0.5 }), 0, 24).channels;
    expect(both[ch("mouthSmileLeft")]).toBeGreaterThan(0);
    expect(both[ch("eyeWideLeft")]).toBeGreaterThan(0);
    for (const v of both) expect(v).toBeLessThanOrEqual(1);
  });
  it("reuses the output buffer", () => {
    const out = new Float32Array(CHANNEL_COUNT);
    expect(faceAt(face({}), 0, 24, 0, out).channels).toBe(out);
  });
});

describe("automatic blinking", () => {
  const b = { enabled: true, perMinute: 15, duration: 0.2 };
  it("is deterministic, closes fully and blinks about the right number of times", () => {
    let blinks = 0, peak = 0, was = false;
    for (let t = 0; t < 60; t += 1 / 120) {
      const v = blinkAt(b, t, 3);
      expect(v).toBe(blinkAt(b, t, 3));
      peak = Math.max(peak, v);
      if (v > 0.5 && !was) blinks++;
      was = v > 0.5;
    }
    expect(peak).toBeGreaterThan(0.95);
    expect(blinks).toBeGreaterThanOrEqual(13);
    expect(blinks).toBeLessThanOrEqual(16);
  });
  it("is off when disabled and does not override a closed expression", () => {
    expect(blinkAt({ ...b, enabled: false }, 1)).toBe(0);
    const closed = { id: "c", name: "c", values: { eyeBlinkLeft: 1 } };
    const f = faceAt({ ...DEFAULT_FACE, library: [closed], keys: [{ id: "k", frame: 0, mix: { c: 1 } }] }, 0, 24);
    expect(f.channels[ch("eyeBlinkLeft")]).toBe(1);
  });
});

describe("face rig on a model", () => {
  it("drives ARKit morphs on several meshes and resets them", () => {
    const head = morphMesh(["jawOpen", "mouthSmileLeft", "mouthSmileRight", "eyeBlinkLeft"]);
    const teeth = morphMesh(["jawOpen"]);
    const scene = new Group().add(head, teeth);
    const rig = findFaceRig(scene);
    expect(rig.morphs.length).toBe(5);
    expect(describeFace(rig).level).toBe("partial");
    const copy = scene.clone();
    const binding = bindFace(copy, rig);
    applyFace(binding, faceAt(face({ keys: [{ id: "k", frame: 0, mix: { laughing: 1 } }] }), 0, 24));
    const [h, t] = copy.children as Mesh[];
    expect(h.morphTargetInfluences![0]).toBeGreaterThan(0.4); // jaw
    expect(h.morphTargetInfluences![1]).toBe(1); // smile
    expect(t.morphTargetInfluences![0]).toBe(h.morphTargetInfluences![0]); // teeth follow the jaw
    // The file's own scene is never touched.
    expect(head.morphTargetInfluences!.every((v) => v === 0)).toBe(true);
    resetFace(binding);
    expect(h.morphTargetInfluences!.every((v) => v === 0)).toBe(true);
  });

  it("opens a jaw bone and closes eyelid bones, then restores rest", () => {
    const root = new Group();
    const head = new Bone();
    head.name = "Head";
    const jaw = new Bone();
    jaw.name = "Jaw";
    const jawEnd = new Bone();
    jawEnd.name = "Jaw_end";
    jawEnd.position.set(0, 0, 0.1);
    const lid = new Bone();
    lid.name = "UpperLid.L";
    const lidEnd = new Bone();
    lidEnd.name = "UpperLid_end.L";
    lidEnd.position.set(0, 0, 0.02);
    jaw.add(jawEnd);
    lid.add(lidEnd);
    head.add(jaw, lid);
    root.add(head);
    const rig = findFaceRig(root);
    expect(rig.bones.map((b) => b.kind).sort()).toEqual(["jaw", "lidL"]);
    expect(describeFace(rig).level).toBe("bones");
    const copy = cloneSkinned(root);
    const binding = bindFace(copy, rig);
    const cJaw = copy.getObjectByName("Jaw")!, cEnd = copy.getObjectByName("Jaw_end")!;
    const f = faceAt(face({ keys: [{ id: "k", frame: 0, mix: { surprise: 1 } }] }), 0, 24);
    applyFace(binding, f);
    copy.updateMatrixWorld(true);
    expect(cEnd.getWorldPosition(cEnd.position.clone()).y).toBeLessThan(-0.01); // jaw tip went down
    resetFace(binding);
    expect(cJaw.quaternion.equals(new Quaternion())).toBe(true);
  });

  it("reports a character without a facial rig clearly", () => {
    const r = describeFace(findFaceRig(new Group().add(new Bone())));
    expect(r.level).toBe("none");
    expect(r.lines.some((l) => l.includes("yuz rigi yo'q"))).toBe(true);
  });
});

describe("real character files", () => {
  const dir = fileURLToPath(new URL("./__fixtures__/", import.meta.url));

  it("RobotExpressive.glb: finds the Angry / Surprised / Sad morphs and drives them by expression", async () => {
    const scene = await loadGlb(`${dir}RobotExpressive.glb`);
    const rig = findFaceRig(scene);
    expect(rig.skeletonBones).toBeGreaterThan(20);
    expect([...new Set(rig.morphs.flatMap((m) => m.expressions))].sort()).toEqual(["angry", "sad", "surprise"]);
    expect(describeFace(rig).level).toBe("expressions");
    const copy = cloneSkinned(scene);
    const binding = bindFace(copy, rig);
    applyFace(binding, faceAt(face({ keys: [{ id: "k", frame: 0, mix: { angry: 0.7 } }] }), 0, 24));
    // The head is split into several meshes: every part shows the expression.
    rig.morphs.forEach((slot, i) => {
      const v = binding.meshes[i]!.morphTargetInfluences![slot.morph];
      expect(v).toBeCloseTo(slot.expressions[0] === "angry" ? 0.7 : 0);
    });
  });

  const facecap = `${dir}facecap.glb`;
  it.skipIf(!existsSync(facecap))("facecap.glb (ARKit 52): full face support", async () => {
    const rig = findFaceRig(await loadGlb(facecap));
    expect(rig.morphTotal).toBe(52);
    expect(describeFace(rig).level).toBe("full");
    expect(describeFace(rig).supportedCount).toBe(CHANNEL_COUNT);
  });
});
