import { addModelInstance } from "@/lib/editorActions";
import { useAssetStore } from "@/store/assetStore";
import { createUrlModelAsset } from "./modelLoader";

/**
 * Props in /public/models/props (GLB, textures shrunk to 1K WebP in Blender).
 * Sized by their longest horizontal side.
 */
export interface PropDef {
  id: string;
  name: string;
  group: "sky" | "objects";
  /** Longest horizontal side in metres. */
  length: number;
}

export const PROP_GROUPS: { id: PropDef["group"]; title: string }[] = [
  { id: "sky", title: "Sky" },
  { id: "objects", title: "Objects" },
];

export const PROPS: PropDef[] = [
  { id: "cloud", name: "Cloud", group: "sky", length: 8 },
  { id: "nuclear_bomb", name: "Nuclear bomb", group: "objects", length: 3 },
];

export const propThumb = (p: PropDef) => `models/props/${p.id}.png`;

/** Add a prop (loads its asset the first time). */
export async function addProp(p: PropDef) {
  const assetId = `prop:${p.id}`;
  const store = useAssetStore.getState();
  if (!store.models[assetId]) {
    store.putModel(await createUrlModelAsset(assetId, p.name, `models/props/${p.id}.glb`, { length: p.length }));
  }
  addModelInstance(assetId);
}
