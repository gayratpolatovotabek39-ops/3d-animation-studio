import { addModelInstance } from "@/lib/editorActions";
import { useAssetStore } from "@/store/assetStore";
import { useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";
import type { ModelObject, SceneObject } from "@/types/scene";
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

export const treeThumb = (id: string) => `models/trees/${id}.png`;

export async function ensureTreeAsset(def: TreeModelDef) {
  const assetId = `tree:${def.id}`;
  const store = useAssetStore.getState();
  if (!store.models[assetId]) {
    store.putModel(await createUrlModelAsset(assetId, `${def.name} Tree`, `models/trees/${def.id}.glb`, def.height));
  }
  return assetId;
}

/** Add a tree to the scene (loads its asset the first time). */
export async function addTreeModel(def: TreeModelDef) {
  addModelInstance(await ensureTreeAsset(def));
}

/** Trees that the Tree Presets can swap: procedural pine/oak meshes and bundled tree models. */
export function isTree(obj: SceneObject) {
  return (
    (obj.type === "mesh" && (obj.geometry === "pine" || obj.geometry === "oak")) ||
    (obj.type === "model" && obj.modelId.startsWith("tree:"))
  );
}

/**
 * Replace a tree with another tree model, keeping its place, turn and size
 * (and its animation path). The new object takes the old one's id, so
 * keyframes on the timeline keep working.
 */
export async function swapTree(objectId: string, def: TreeModelDef) {
  const modelId = await ensureTreeAsset(def);
  const scene = useSceneStore.getState();
  const old = scene.objects[objectId];
  if (!old) return;
  const next: ModelObject = {
    id: old.id,
    name: old.name,
    type: "model",
    modelId,
    position: old.position,
    rotation: old.rotation,
    scale: old.scale,
    visible: old.visible,
    path: old.path,
    castShadow: true,
    receiveShadow: true,
    strips: [],
  };
  scene.replaceObject(next);
  useSelectionStore.getState().select(next.id);
}
