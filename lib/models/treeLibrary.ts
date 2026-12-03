import { addModelInstance } from "@/lib/editorActions";
import { useAssetStore } from "@/store/assetStore";
import { createUrlModelAsset } from "./modelLoader";

/**
 * Ready-made tree models in /public/models/trees (GLB, textures shrunk to 1K
 * and very dense meshes decimated in Blender so they stay light).
 */
export interface TreeModelDef {
  id: string;
  name: string;
  /** Height in metres when added. */
  height: number;
}

export const TREE_MODELS: TreeModelDef[] = [
  { id: "realistic", name: "Realistic", height: 7 },
  { id: "birch", name: "Birch", height: 8 },
  { id: "jungle", name: "Jungle", height: 9 },
  { id: "banana", name: "Banana", height: 4 },
  { id: "tree_a", name: "Tree", height: 7 },
  { id: "tree_b", name: "Tree 2", height: 6 },
  { id: "stylized", name: "Stylized", height: 6 },
  { id: "acacia", name: "Acacia", height: 7 },
];

export const treeThumb = (id: string) => `/models/trees/${id}.png`;

/** Add a tree to the scene (loads its asset the first time). */
export async function addTreeModel(def: TreeModelDef) {
  const assetId = `tree:${def.id}`;
  const store = useAssetStore.getState();
  if (!store.models[assetId]) {
    store.putModel(await createUrlModelAsset(assetId, `${def.name} Tree`, `/models/trees/${def.id}.glb`, def.height));
  }
  addModelInstance(assetId);
}
