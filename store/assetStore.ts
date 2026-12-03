import { create } from "zustand";
import { PBR_TEXTURES } from "@/lib/materials/pbrLibrary";
import type { ModelAsset, TextureAsset } from "@/types/scene";

/** Procedural textures that ship with the editor (generated on the client). */
export const BUILTIN_TEXTURES: TextureAsset[] = [
  { id: "builtin:checker", name: "Checker", kind: "builtin" },
  { id: "builtin:uvgrid", name: "UV Grid", kind: "builtin" },
  { id: "builtin:bricks", name: "Bricks", kind: "builtin" },
  { id: "builtin:wood", name: "Wood", kind: "builtin" },
  { id: "builtin:noise", name: "Noise", kind: "builtin" },
  ...PBR_TEXTURES,
];

interface AssetState {
  textures: Record<string, TextureAsset>;
  models: Record<string, ModelAsset>;
  addImageTexture: (name: string, src: string) => string;
  /** Add or replace a model asset. */
  putModel: (asset: ModelAsset) => void;
  removeModel: (id: string) => void;
  /** Replace user assets (project open / new); built-in textures stay. */
  loadAssets: (textures: TextureAsset[], models: ModelAsset[]) => void;
}

export const useAssetStore = create<AssetState>()((set) => ({
  textures: Object.fromEntries(BUILTIN_TEXTURES.map((t) => [t.id, t])),
  models: {},

  loadAssets: (textures, models) =>
    set({
      textures: Object.fromEntries([...BUILTIN_TEXTURES, ...textures].map((t) => [t.id, t])),
      models: Object.fromEntries(models.map((m) => [m.id, m])),
    }),

  putModel: (asset) => set((s) => ({ models: { ...s.models, [asset.id]: asset } })),
  removeModel: (id) =>
    set((s) => {
      const models = { ...s.models };
      delete models[id];
      return { models };
    }),

  addImageTexture: (name, src) => {
    const id = `tex-${crypto.randomUUID().slice(0, 8)}`;
    set((s) => ({ textures: { ...s.textures, [id]: { id, name, kind: "image", src } } }));
    return id;
  },
}));
