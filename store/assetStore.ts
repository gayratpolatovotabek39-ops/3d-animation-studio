import { create } from "zustand";
import { PBR_TEXTURES } from "@/lib/materials/pbrLibrary";
import type { ModelAsset, MotionAsset, TextureAsset } from "@/types/scene";

/** Procedural textures that ship with the editor (generated on the client). */
export const BUILTIN_TEXTURES: TextureAsset[] = [
  { id: "builtin:checker", name: "Checker", kind: "builtin" },
  { id: "builtin:uvgrid", name: "UV Grid", kind: "builtin" },
  { id: "builtin:bricks", name: "Bricks", kind: "builtin" },
  { id: "builtin:wood", name: "Wood", kind: "builtin" },
  { id: "builtin:noise", name: "Noise", kind: "builtin" },
  { id: "builtin:carbon", name: "Carbon Fiber", kind: "builtin" },
  { id: "builtin:techpanel", name: "Tech Panel", kind: "builtin" },
  ...PBR_TEXTURES,
];

interface AssetState {
  textures: Record<string, TextureAsset>;
  models: Record<string, ModelAsset>;
  /** Motion library: animations any humanoid character can play. */
  motions: Record<string, MotionAsset>;
  addImageTexture: (name: string, src: string) => string;
  /** Add or replace a model asset. */
  putModel: (asset: ModelAsset) => void;
  removeModel: (id: string) => void;
  putMotions: (motions: MotionAsset[]) => void;
  removeMotion: (id: string) => void;
  /**
   * Replace user assets (project open / new); built-in textures stay.
   * Motions are a personal library: the project's ones are added to it.
   */
  loadAssets: (textures: TextureAsset[], models: ModelAsset[], motions?: MotionAsset[]) => void;
}

export const useAssetStore = create<AssetState>()((set) => ({
  textures: Object.fromEntries(BUILTIN_TEXTURES.map((t) => [t.id, t])),
  models: {},
  motions: {},

  loadAssets: (textures, models, motions = []) =>
    set((s) => ({
      textures: Object.fromEntries([...BUILTIN_TEXTURES, ...textures].map((t) => [t.id, t])),
      models: Object.fromEntries(models.map((m) => [m.id, m])),
      motions: { ...s.motions, ...Object.fromEntries(motions.map((m) => [m.id, m])) },
    })),

  putMotions: (list) => set((s) => ({ motions: { ...s.motions, ...Object.fromEntries(list.map((m) => [m.id, m])) } })),
  removeMotion: (id) =>
    set((s) => {
      const motions = { ...s.motions };
      delete motions[id];
      return { motions };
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
