import { AnimationClip, AnimationMixer, Box3, PropertyBinding, Vector3, type KeyframeTrack, type Object3D } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { captureRig, retargetClip, type RigData } from "@/lib/animation/retarget";
import { rigWheels } from "@/lib/models/vehicleRig";
import { applyAutoRig, estimateJoints, hasOwnSkeleton, rigKey, type RigJoints } from "@/lib/animation/autoRig";
import type { ClipInfo, ModelAsset, ModelFormat, ModelSource } from "@/types/scene";

/**
 * Loading user-imported models. Files are kept as data URLs inside the
 * project; parsed results are cached per asset so every instance shares them.
 */

export const MODEL_ACCEPT = ".glb,.gltf,.fbx";
export const MAX_MODEL_BYTES = 80 * 1024 * 1024;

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
  if (source.format === "fbx") {
    const group = new FBXLoader().parse(buffer, "");
    return { scene: group, animations: group.animations };
  }
  // Meshopt: compressed meshes (the bundled people models use it).
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer, "");
  return { scene: gltf.scene, animations: gltf.animations };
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

/** Parse (once) the model and all its animation files. Use with React `use()`. */
export function loadModelAsset(asset: ModelAsset): Promise<LoadedModel> {
  const joints = asset.autoRig as RigJoints | undefined;
  const key = `${asset.id}:${asset.sources.length}:${rigKey(joints)}:${asset.vehicle ?? ""}`;
  let p = cache.get(key);
  if (!p) {
    p = Promise.all(asset.sources.map(parseSource)).then((parsed) => {
      const scene = parsed[0].scene;
      // A static model with program-made bones: skin it before reading the rig.
      if (joints) applyAutoRig(scene, joints);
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
      return { scene, clips, rig };
    });
    cache.set(key, p);
  }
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

export function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Could not read the file."));
    r.readAsDataURL(file);
  });
}

async function fileToSource(file: File): Promise<ModelSource> {
  const format = formatFromName(file.name);
  if (!format) throw new Error("Use a .glb, .gltf (single file) or .fbx file.");
  if (file.size > MAX_MODEL_BYTES) throw new Error("File is larger than 80 MB.");
  return { name: file.name, format, src: await readDataUrl(file) };
}

/** Read and analyse a model file: size it sensibly and list its animations. */
export async function createModelAsset(file: File): Promise<ModelAsset> {
  const source = await fileToSource(file);
  const parsed = await parseSource(source);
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
  const source = await fileToSource(file);
  const sources = [...asset.sources, source];
  const parsed = await Promise.all(sources.map(parseSource));
  const clips = nameClips(parsed, sources).map((c) => c.info);
  if (clips.length === asset.clips.length) throw new Error("That file has no animations.");
  return { ...asset, sources, clips };
}
