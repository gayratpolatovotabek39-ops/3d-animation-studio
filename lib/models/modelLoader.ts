import { AnimationClip, AnimationMixer, Box3, PropertyBinding, Vector3, type KeyframeTrack, type Object3D } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { captureRig, retargetClip, type RigData } from "@/lib/animation/retarget";
import { rigWheels } from "@/lib/models/vehicleRig";
import { applyWeightOverride, overrideCacheKey, overrideRecipe, setOverrideStatus } from "@/lib/animation/weights/override";
import { applyAutoRigAsync, estimateJoints, hasOwnSkeleton, paintKey, rigKey, type RigJoints } from "@/lib/animation/autoRig";
import { applyBoneChains, chainsKey, type ChainRig } from "@/lib/animation/boneChains";
import { applyBoneMoves, boneMovesKey } from "@/lib/animation/boneMoves";
import { rigidifyHeldItems } from "@/lib/animation/rigidParts";
import { applyFingerBones, NO_FINGERS, type FingerRig } from "@/lib/animation/fingers";
import { findLookRig, type LookRig } from "@/lib/animation/lookAt";
import { findFaceRig, type FaceRig } from "@/lib/face/faceRig";
import type { ClipInfo, ModelAsset, ModelFormat, ModelSource } from "@/types/scene";
import { findInvalidBoneIndices, installSafeSkinning, nameUnnamedBones } from "@/lib/models/skinSafety";
import { nameUnnamedFbxModels } from "@/lib/models/fbxNames";

// A skin that points at bones that do not exist must not crash sizing, culling or picking
// (the bad influences stay in the data, for Weight Repair to find and fix).
installSafeSkinning();

/**
 * Loading user-imported models. Imported files are held in memory as object
 * URLs (no base64 copy, so big files stay cheap) and are embedded into the
 * project only when it is saved; parsed results are cached per asset so every
 * instance shares them.
 */

export const MODEL_ACCEPT = ".glb,.gltf,.fbx";
export const MAX_MODEL_BYTES = 1024 * 1024 * 1024; // 1 GB

export interface ParsedSource {
  scene: Object3D;
  animations: AnimationClip[];
}

export interface LoadedModel {
  scene: Object3D;
  /** Clips by the unique names listed in ModelAsset.clips. */
  clips: Map<string, AnimationClip>;
  /** The model's skeleton, for retargeting Motion library clips onto it. */
  rig: RigData;
  /** Extra bone chains (wings, tails) drawn by the user, for the motion driver. */
  chains: ChainRig[];
  /** Finger bones of each hand (the model's own or added), for the finger pose controls. */
  fingers: FingerRig;
  /** Head, neck, chest and eye bones for the look-at system (null: no head bone). */
  look: LookRig | null;
  /** 🙂 Morph targets and facial bones the face system can drive (null: vehicles, or detection failed). */
  face: FaceRig | null;
}

/** FBX files often carry an extra empty "Take 001": skip clips with no motion. */
export const usableClips = (clips: AnimationClip[]) => clips.filter((c) => c.tracks.length > 0 && c.duration > 0);

export function formatFromName(fileName: string): ModelFormat | null {
  const ext = fileName.toLowerCase().split(".").pop();
  if (ext === "glb" || ext === "gltf") return "gltf";
  if (ext === "fbx") return "fbx";
  return null;
}

export async function parseSource(source: ModelSource): Promise<ParsedSource> {
  const buffer = await (await fetch(source.src)).arrayBuffer();
  return parseBuffer(buffer, source);
}

/** Parse model bytes (GLB / glTF / FBX). Warns about skins that refer to missing bones. */
export async function parseBuffer(buffer: ArrayBuffer, source: Pick<ModelSource, "format" | "name">): Promise<ParsedSource> {
  let out: ParsedSource;
  if (source.format === "fbx") {
    // Unnamed bones: named in the file first, or their animation tracks would drive the whole model.
    let group: ReturnType<FBXLoader["parse"]> | null = null;
    try {
      const named = nameUnnamedFbxModels(buffer);
      if (named.renamed) {
        group = new FBXLoader().parse(named.buffer, "");
        console.warn(`${source.name}: ${named.renamed} FBX models (bones) had no name; named Bone_<id> / Node_<id> so their animation binds to them.`);
      }
    } catch (e) {
      console.warn(`${source.name}: could not name unnamed FBX models (${e instanceof Error ? e.message : String(e)}); loading as is.`);
      group = null;
    }
    group ??= new FBXLoader().parse(buffer, "");
    out = { scene: group, animations: group.animations };
  } else {
    // Meshopt: compressed meshes (the bundled people models use it).
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer, "");
    out = { scene: gltf.scene, animations: gltf.animations };
  }
  const named = nameUnnamedBones(out.scene, out.animations);
  if (named) console.warn(`${source.name}: ${named} bones had no name; named Bone_0, Bone_1… (stable for this file).`);
  for (const r of findInvalidBoneIndices(out.scene))
    console.warn(`${source.name}: ${r.vertices} vertices of "${r.mesh}" are weighted to bones that do not exist (skeleton has ${r.boneCount}). Fix them in Rig Studio → Weight Repair → Remove Invalid.`);
  return out;
}

/**
 * Unique, readable clip names. Mixamo names every clip "mixamo.com", so
 * those take the file name instead ("Walking", "Running"…).
 */
function nameClips(parsed: ParsedSource[], sources: ModelSource[]) {
  const used = new Set<string>();
  const out: { info: ClipInfo; clip: AnimationClip }[] = [];
  parsed.forEach((p, si) =>
    usableClips(p.animations).forEach((clip, ci, all) => {
      const fileBase = sources[si].name.replace(/\.[^.]+$/, "");
      let name = !clip.name || /mixamo\.com|^take ?\d*$|^animation/i.test(clip.name) ? fileBase : clip.name;
      if (all.length > 1 && name === fileBase) name = `${fileBase} ${ci + 1}`;
      let unique = name;
      for (let n = 2; used.has(unique); n++) unique = `${name} (${n})`;
      used.add(unique);
      out.push({ info: { name: unique, duration: clip.duration, source: si }, clip });
    }),
  );
  return out;
}

const cache = new Map<string, Promise<LoadedModel>>();

/**
 * A file just read to measure a new library model, kept for the load that
 * follows right after, so the same GLB isn't downloaded and parsed twice.
 */
const handoff = new Map<string, ParsedSource>();
const parseOnce = (source: ModelSource) => {
  const ready = handoff.get(source.src);
  if (!ready) return parseSource(source);
  handoff.delete(source.src);
  return Promise.resolve(ready);
};

/** Parse (once) the model and all its animation files. Use with React `use()`. */
export function loadModelAsset(asset: ModelAsset): Promise<LoadedModel> {
  const joints = asset.autoRig as RigJoints | undefined;
  const key = `${asset.id}:${asset.sources.length}:${rigKey(joints)}:${paintKey(asset.autoRigPaint)}:${asset.vehicle ?? ""}:${chainsKey(asset.boneChains)}:${boneMovesKey(asset.boneMoves)}:${asset.fingerBones === false ? 0 : 1}:${overrideCacheKey(asset.weightOverride)}`;
  let p = cache.get(key);
  if (!p) {
    p = Promise.all(asset.sources.map(parseOnce)).then(async (parsed) => {
      const scene = parsed[0].scene;
      // A static model with program-made bones: skin it before reading the rig.
      // Done in steps with pauses: a big statue would otherwise freeze the editor.
      const autoRigged = joints ? await applyAutoRigAsync(scene, joints, asset.autoRigPaint) : false;
      // Joints of the model's own skeleton moved in the bone studio.
      try {
        applyBoneMoves(scene, asset.boneMoves);
      } catch (e) {
        console.warn("Moved joints failed", e);
      }
      // Saved weight repairs, on top of the base weights (before held items, fingers and chains,
      // which build on them). Applied once here, to the cached model: scene copies share its geometry.
      if (asset.weightOverride) {
        const recipe = overrideRecipe({ autoRigged, joints, paint: asset.autoRigPaint, boneMoves: asset.boneMoves });
        const status = await applyWeightOverride(scene, asset.weightOverride, recipe);
        if (status.state === "skipped") console.warn(`Saved weight repairs of "${asset.name}" not applied: ${status.reason}`);
        setOverrideStatus(asset.id, status);
      } else setOverrideStatus(asset.id, { state: "none" });
      // A sword or spear in the hand moves as one solid piece instead of bending with the arm.
      try {
        rigidifyHeldItems(scene);
      } catch (e) {
        console.warn("Held item check failed", e);
      }
      // Hands without fingers get finger bones (not cars, trees…: they have no hand bones).
      let fingers: FingerRig = NO_FINGERS;
      if (!asset.vehicle)
        try {
          fingers = applyFingerBones(scene, asset.fingerBones !== false);
        } catch (e) {
          console.warn("Finger bones failed", e);
        }
      // 👀 Head / neck / eyes for looking at things.
      let look: LookRig | null = null;
      if (!asset.vehicle)
        try {
          look = findLookRig(scene);
        } catch (e) {
          console.warn("Look bones failed", e);
        }
      // 🙂 Face: blendshapes / facial bones (read-only detection).
      let face: FaceRig | null = null;
      if (!asset.vehicle)
        try {
          face = findFaceRig(scene);
        } catch (e) {
          console.warn("Face detection failed", e);
        }
      // Wings, tails… drawn by the user get their own bones.
      let chains: ChainRig[] = [];
      try {
        chains = applyBoneChains(scene, asset.boneChains);
      } catch (e) {
        console.warn("Bone chains failed", e);
      }
      // Cars and bikes: wheels become separate parts that spin and steer.
      if (asset.vehicle) {
        try {
          rigWheels(scene, asset.vehicle);
        } catch (e) {
          console.warn("Wheel setup failed", e);
        }
      }
      const rig = captureRig(scene);
      const clips = new Map<string, AnimationClip>();
      for (const { info, clip } of nameClips(parsed, asset.sources)) {
        // Same skeleton (bone names match): use the clip as it is. Made for
        // another skeleton (Mixamo FBX on a low-poly person): retarget it by
        // body part; non-humanoids keep whatever tracks match by name.
        const byName = retarget(clip, scene);
        const sameRig = info.source === 0 || byName.tracks.length >= clip.tracks.length * 0.9;
        const other = sameRig ? null : retargetClip(clip, captureRig(parsed[info.source].scene), rig);
        clips.set(info.name, other ?? byName);
      }
      return { scene, clips, rig, chains, fingers, look, face };
    });
    cache.set(key, p);
  } else for (const s of asset.sources) handoff.delete(s.src); // already loaded: nothing to hand over
  return p;
}

const simplify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Point the clip's tracks at bones that exist in this model. Animation files
 * from another export (e.g. Mixamo FBX on a GLB character) name bones slightly
 * differently ("mixamorig:Hips" vs "mixamorigHips"), so match loosely.
 */
function retarget(clip: AnimationClip, root: Object3D): AnimationClip {
  const byName = new Map<string, string>();
  root.traverse((o) => o.name && byName.set(simplify(o.name), o.name));
  let changed = false;
  const tracks = clip.tracks.flatMap((track) => {
    const parsed = PropertyBinding.parseTrackName(track.name);
    if (root.getObjectByName(parsed.nodeName)) return [track];
    const match = byName.get(simplify(parsed.nodeName));
    if (!match) return []; // bone missing in this model: drop the track
    changed = true;
    const t = track.clone();
    t.name = `${match}.${parsed.propertyName}`;
    return [t];
  });
  return changed || tracks.length !== clip.tracks.length ? new AnimationClip(clip.name, clip.duration, tracks) : clip;
}

const inPlaceCache = new WeakMap<AnimationClip, AnimationClip>();

/** Copy of the clip with the root bone's horizontal movement removed. */
export function inPlaceClip(clip: AnimationClip): AnimationClip {
  let c = inPlaceCache.get(clip);
  if (c) return c;
  const positions = clip.tracks.filter((t) => t.name.endsWith(".position"));
  const root =
    positions.find((t) => /hips|pelvis|root/i.test(t.name)) ?? positions[0];
  const tracks = clip.tracks.map((t: KeyframeTrack) => {
    if (t !== root) return t;
    const copy = t.clone();
    const v = copy.values;
    for (let i = 0; i < v.length; i += 3) {
      v[i] = v[0]; // x
      v[i + 2] = v[2]; // z
    }
    return copy;
  });
  c = new AnimationClip(clip.name, clip.duration, tracks);
  inPlaceCache.set(clip, c);
  return c;
}

export interface LoopInfo {
  /** Root (hips) bone the clip moves, if any. */
  rootNode: string | null;
  /** How far the root travels in one loop (bone space), to keep going on every repeat. */
  delta: [number, number, number];
  /** The last pose differs from the first: blend over the loop seam. */
  needsSeam: boolean;
}

const loopCache = new WeakMap<AnimationClip, LoopInfo>();

/** What happens when this clip repeats: root travel per loop and whether its ends match. */
export function loopInfo(clip: AnimationClip): LoopInfo {
  let info = loopCache.get(clip);
  if (info) return info;
  const positions = clip.tracks.filter((t) => t.name.endsWith(".position"));
  const root = positions.find((t) => /hips|pelvis|root/i.test(t.name)) ?? positions[0];
  let delta: [number, number, number] = [0, 0, 0];
  if (root && root.values.length >= 6) {
    const v = root.values, n = v.length;
    delta = [v[n - 3] - v[0], 0, v[n - 1] - v[2]];
  }
  // Compare first and last rotation keys (angle between quaternions).
  let worst = 0;
  for (const t of clip.tracks) {
    if (!t.name.endsWith(".quaternion") || t.values.length < 8) continue;
    const v = t.values, n = v.length;
    const dot = Math.abs(v[0] * v[n - 4] + v[1] * v[n - 3] + v[2] * v[n - 2] + v[3] * v[n - 1]);
    worst = Math.max(worst, 2 * Math.acos(Math.min(1, dot)));
  }
  info = {
    rootNode: root ? PropertyBinding.parseTrackName(root.name).nodeName : null,
    delta,
    needsSeam: worst > 0.06, // ≈ 3.5°
  };
  loopCache.set(clip, info);
  return info;
}

const holdCache = new WeakMap<AnimationClip, AnimationClip>();

/** A second copy of a clip, so it can play at another time next to itself (loop seam blending). */
export function holdClip(clip: AnimationClip): AnimationClip {
  let c = holdCache.get(clip);
  if (!c) {
    c = clip.clone();
    holdCache.set(clip, c);
  }
  return c;
}

export function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Could not read the file."));
    r.readAsDataURL(file);
  });
}

function fileToSource(file: File): ModelSource {
  const format = formatFromName(file.name);
  if (!format) throw new Error("Use a .glb, .gltf (single file) or .fbx file.");
  if (file.size > MAX_MODEL_BYTES) {
    throw new Error(`File is ${(file.size / 1024 ** 3).toFixed(2)} GB; the limit is 1 GB.`);
  }
  return { name: file.name, format, src: URL.createObjectURL(file) };
}

/** Parse a freshly imported source; frees its object URL again if that fails. */
async function parseImported(source: ModelSource): Promise<ParsedSource> {
  try {
    return await parseSource(source);
  } catch (err) {
    URL.revokeObjectURL(source.src);
    throw err;
  }
}

/** Read and analyse a model file: size it sensibly and list its animations. */
export async function createModelAsset(file: File): Promise<ModelAsset> {
  const source = fileToSource(file);
  const parsed = await parseImported(source);
  const box = new Box3().setFromObject(parsed.scene);
  const size = box.getSize(new Vector3());
  // Models exported in centimetres (Mixamo FBX etc.) come in ~100× too big.
  const baseScale = size.y > 50 ? 0.01 : 1;
  return {
    id: `model-${crypto.randomUUID().slice(0, 8)}`,
    name: file.name.replace(/\.[^.]+$/, ""),
    sources: [source],
    clips: nameClips([parsed], [source]).map((c) => c.info),
    baseScale,
    groundOffset: Number.isFinite(box.min.y) ? -box.min.y * baseScale : 0,
  };
}

/** Parse the model file alone (no rig, no cache): for estimating where bones go. */
export async function loadBareModel(asset: ModelAsset): Promise<Object3D> {
  return (await parseSource(asset.sources[0])).scene;
}

/**
 * Asset for a model shipped in /public. Its src is a URL (not embedded), so
 * saved projects stay small. Scaled so its height is `size` metres, or its
 * longest horizontal side is `size.length` metres (vehicles).
 */
export async function createUrlModelAsset(
  id: string,
  name: string,
  url: string,
  size: number | { length: number },
  options: {
    autoRig?: boolean;
    forwardYaw?: number;
    /** Size and show the model in its first clip's first frame (broken bind pose). */
    restFromClip?: boolean;
    vehicle?: "car" | "bike";
  } = {},
): Promise<ModelAsset> {
  const source: ModelSource = { name: `${name}.glb`, format: "gltf", src: url };
  const parsed = await parseSource(source);
  const clips = nameClips([parsed], [source]);
  const rest = options.restFromClip ? clips[0] : undefined;
  if (rest) {
    const mixer = new AnimationMixer(parsed.scene);
    mixer.clipAction(rest.clip).play();
    mixer.update(0);
    parsed.scene.updateMatrixWorld(true);
  }
  // An untouched parse can be reused by the load (a posed one can't: the
  // loader needs the bind pose).
  if (!rest) handoff.set(url, parsed);
  // Skinned models are measured as posed (precise box follows the bones).
  const box = new Box3().setFromObject(parsed.scene, !!rest);
  const dims = box.getSize(new Vector3());
  const measured = typeof size === "number" ? dims.y : Math.max(dims.x, dims.z);
  const wanted = typeof size === "number" ? size : size.length;
  const baseScale = measured > 0 ? wanted / measured : 1;
  return {
    id,
    name,
    sources: [source],
    clips: clips.map((c) => c.info),
    baseScale,
    groundOffset: Number.isFinite(box.min.y) ? -box.min.y * baseScale : 0,
    ...(options.forwardYaw ? { forwardYaw: options.forwardYaw } : {}),
    ...(rest ? { restClip: rest.info.name } : {}),
    ...(options.vehicle ? { vehicle: options.vehicle } : {}),
    ...(options.autoRig && !hasOwnSkeleton(parsed.scene) ? { autoRig: estimateJoints(parsed.scene) } : {}),
  };
}

/** Add an animation-only file (e.g. a Mixamo "without skin" FBX) to a model. */
export async function withAnimationFile(asset: ModelAsset, file: File): Promise<ModelAsset> {
  const source = fileToSource(file);
  try {
    const sources = [...asset.sources, source];
    const parsed = await Promise.all(sources.map(parseSource));
    const clips = nameClips(parsed, sources).map((c) => c.info);
    if (clips.length === asset.clips.length) throw new Error("That file has no animations.");
    return { ...asset, sources, clips };
  } catch (err) {
    URL.revokeObjectURL(source.src);
    throw err;
  }
}
