import { AnimationClip, Box3, PropertyBinding, Vector3, type KeyframeTrack, type Object3D } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import type { ClipInfo, ModelAsset, ModelFormat, ModelSource } from "@/types/scene";
import { getBlob, putBlob } from "./blobStore";

/**
 * Loading user-imported models. Files are kept as Blobs in browser storage
 * (see blobStore) and bundled into saved project files; parsed results are
 * cached per file so every instance (and every added animation) shares them.
 */

export const MODEL_ACCEPT = ".glb,.gltf,.fbx";
export const MAX_MODEL_BYTES = 1024 * 1024 * 1024; // 1 GB

interface ParsedSource {
  scene: Object3D;
  animations: AnimationClip[];
}

export interface LoadedModel {
  scene: Object3D;
  /** Clips by the unique names listed in ModelAsset.clips. */
  clips: Map<string, AnimationClip>;
}

export function formatFromName(fileName: string): ModelFormat | null {
  const ext = fileName.toLowerCase().split(".").pop();
  if (ext === "glb" || ext === "gltf") return "gltf";
  if (ext === "fbx") return "fbx";
  return null;
}

const parsedCache = new Map<string, Promise<ParsedSource>>();

/** Parse each file only once: a 1 GB model must not be read again when an animation is added. */
function parseSource(source: ModelSource): Promise<ParsedSource> {
  const key = source.blobId ?? source.src;
  let p = parsedCache.get(key);
  if (!p) {
    p = parseSourceUncached(source);
    parsedCache.set(key, p);
    p.catch(() => parsedCache.delete(key)); // let a failed load be retried
  }
  return p;
}

async function parseSourceUncached(source: ModelSource): Promise<ParsedSource> {
  const buffer = source.blobId
    ? await (await getBlob(source.blobId)).arrayBuffer()
    : await (await fetch(source.src)).arrayBuffer();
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
    p.animations.forEach((clip, ci) => {
      const fileBase = sources[si].name.replace(/\.[^.]+$/, "");
      let name = !clip.name || /mixamo\.com|^take ?\d*$|^animation/i.test(clip.name) ? fileBase : clip.name;
      if (p.animations.length > 1 && name === fileBase) name = `${fileBase} ${ci + 1}`;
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
  const key = `${asset.id}:${asset.sources.length}`;
  let p = cache.get(key);
  if (!p) {
    p = Promise.all(asset.sources.map(parseSource)).then((parsed) => {
      const scene = parsed[0].scene;
      const clips = new Map<string, AnimationClip>();
      for (const { info, clip } of nameClips(parsed, asset.sources)) clips.set(info.name, retarget(clip, scene));
      return { scene, clips };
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

export const formatBytes = (n: number) =>
  n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(2)} GB` : n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${Math.ceil(n / 1024)} KB`;

async function fileToSource(file: File): Promise<ModelSource> {
  const format = formatFromName(file.name);
  if (!format) throw new Error("Use a .glb, .gltf (single file) or .fbx file.");
  if (file.size > MAX_MODEL_BYTES) throw new Error(`File is ${formatBytes(file.size)}; the limit is 1 GB.`);
  // Copied into browser storage, so the project still opens if the original file moves.
  const blobId = await putBlob(file);
  return { name: file.name, format, src: "", blobId, size: file.size };
}

/** Old projects kept files as data URLs; move them to blob storage (smaller autosaves). */
export async function moveInlineSourcesToBlobs(models: ModelAsset[]): Promise<ModelAsset[]> {
  return Promise.all(
    models.map(async (m) => {
      if (!m.sources.some((s) => s.src.startsWith("data:"))) return m;
      const sources = await Promise.all(
        m.sources.map(async (s) => {
          if (!s.src.startsWith("data:")) return s;
          const blob = await (await fetch(s.src)).blob();
          return { name: s.name, format: s.format, src: "", blobId: await putBlob(blob), size: blob.size };
        }),
      );
      return { ...m, sources };
    }),
  );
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

/**
 * Asset for a model shipped in /public. Its src is a URL (not embedded), so
 * saved projects stay small. Scaled so its height is `height` metres.
 */
export async function createUrlModelAsset(id: string, name: string, url: string, height: number): Promise<ModelAsset> {
  const source: ModelSource = { name: `${name}.glb`, format: "gltf", src: url };
  const parsed = await parseSource(source);
  const box = new Box3().setFromObject(parsed.scene);
  const size = box.getSize(new Vector3());
  const baseScale = size.y > 0 ? height / size.y : 1;
  return {
    id,
    name,
    sources: [source],
    clips: nameClips([parsed], [source]).map((c) => c.info),
    baseScale,
    groundOffset: Number.isFinite(box.min.y) ? -box.min.y * baseScale : 0,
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
