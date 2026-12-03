import { CanvasTexture, NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture, TextureLoader } from "three";
import { invalidate } from "@react-three/fiber";
import type { TextureAsset } from "@/types/scene";
import { generateBuiltinTexture } from "./procedural";

/**
 * One base THREE.Texture per asset, shared by every material that uses it.
 * Materials take cheap clones (which share the GPU image) to set their own tiling.
 */
const cache = new Map<string, Texture>();
const loader = new TextureLoader();

// Bumped whenever an async image finishes loading, so hooks can re-derive clones.
let readyVersion = 0;
const listeners = new Set<() => void>();

export function subscribeTextureReady(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function getTextureReadyVersion() {
  return readyVersion;
}

function notifyReady() {
  readyVersion++;
  listeners.forEach((cb) => cb());
  invalidate(); // the viewport renders on demand
}

function configure(tex: Texture) {
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** True once the texture has image data (procedural ones are ready immediately). */
export function isTextureReady(tex: Texture) {
  return tex.image != null;
}

export function getBaseTexture(asset: TextureAsset): Texture | null {
  const cached = cache.get(asset.id);
  if (cached) return cached;

  let tex: Texture | null = null;
  if (asset.kind === "builtin") {
    const canvas = generateBuiltinTexture(asset.id);
    if (canvas) tex = new CanvasTexture(canvas);
  } else if (asset.src) {
    tex = loader.load(asset.src, notifyReady);
  }

  if (!tex) return null;
  configure(tex);
  // Normal / roughness values must reach the shader unconverted.
  if (asset.data) tex.colorSpace = NoColorSpace;
  cache.set(asset.id, tex);
  return tex;
}
