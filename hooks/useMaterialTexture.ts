"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { Texture } from "three";
import {
  getBaseTexture,
  getTextureReadyVersion,
  isTextureReady,
  subscribeTextureReady,
} from "@/lib/textures/textureCache";
import { useAssetStore } from "@/store/assetStore";
import type { TextureRef } from "@/types/scene";

/**
 * Resolves a material's texture reference to a THREE.Texture with that
 * material's tiling. Clones share the underlying image, so they are cheap.
 * Returns null until the image has loaded.
 */
export function useMaterialTexture(ref: TextureRef | null): Texture | null {
  const asset = useAssetStore((s) => (ref ? s.textures[ref.textureId] : undefined));
  const readyVersion = useSyncExternalStore(subscribeTextureReady, getTextureReadyVersion, () => 0);
  const base = useMemo(() => (asset ? getBaseTexture(asset) : null), [asset]);
  const repeatU = ref?.repeat[0] ?? 1;
  const repeatV = ref?.repeat[1] ?? 1;

  const texture = useMemo(() => {
    void readyVersion; // re-run when an async image finishes loading
    if (!base || !isTextureReady(base)) return null;
    const t = base.clone();
    t.repeat.set(repeatU, repeatV);
    t.needsUpdate = true;
    return t;
  }, [base, repeatU, repeatV, readyVersion]);

  useEffect(() => () => texture?.dispose(), [texture]);

  return texture;
}
