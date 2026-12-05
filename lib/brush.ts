import { isEnvAsset, ENV_ASSET_LABELS, type EnvAssetType } from "@/lib/assets/environment";
import { addModelInstance, newId, uniqueName } from "@/lib/editorActions";
import { createDefaultMaterial } from "@/lib/materials/presets";
import { ensureTreeAsset, TREE_MODELS } from "@/lib/models/treeLibrary";
import { useSceneStore } from "@/store/sceneStore";
import type { Vec3 } from "@/types/scene";

/** What the brush can paint. */
export const BRUSH_KINDS: { id: string; label: string }[] = [
  { id: "grass", label: "O't" },
  { id: "flowers", label: "Gullar" },
  { id: "bush", label: "Buta" },
  { id: "rock", label: "Tosh" },
  { id: "pine", label: "Qarag'ay" },
  { id: "oak", label: "Eman" },
  ...TREE_MODELS.map((t) => ({ id: `tree:${t.id}`, label: `${t.name} daraxt` })),
];

/** Random points in a circle, kept a little apart so they don't pile up. */
function spread(center: Vec3, count: number, radius: number): [number, number][] {
  const out: [number, number][] = [];
  const minGap = radius / Math.sqrt(Math.max(1, count)) * 0.5;
  for (let tries = 0; out.length < count && tries < count * 30; tries++) {
    const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * radius;
    const p: [number, number] = [center[0] + Math.cos(a) * d, center[2] + Math.sin(a) * d];
    if (out.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) > minGap)) out.push(p);
  }
  return out;
}

/** Paint one dab of the brush at a ground point. */
export async function paintAt(kind: string, center: Vec3, count: number, radius: number, jitter: number) {
  const points = spread(center, count, radius);
  const size = () => 1 + (Math.random() * 2 - 1) * jitter;
  const scene = useSceneStore.getState();
  if (isEnvAsset(kind)) {
    const type = kind as EnvAssetType;
    for (const [x, z] of points) {
      const s = size();
      scene.addObject({
        id: newId(),
        name: uniqueName(ENV_ASSET_LABELS[type]),
        type: "mesh",
        geometry: type,
        position: [+x.toFixed(2), 0, +z.toFixed(2)],
        rotation: [0, Math.random() * Math.PI * 2, 0],
        scale: [s, s, s],
        // White, so the shapes' own vertex colours show.
        material: { ...createDefaultMaterial(), color: "#ffffff", roughness: 0.9, metalness: 0 },
        visible: true,
        castShadow: true,
        receiveShadow: type !== "grass" && type !== "flowers",
      });
    }
    return;
  }
  const def = TREE_MODELS.find((t) => `tree:${t.id}` === kind);
  if (!def) return;
  const assetId = await ensureTreeAsset(def);
  for (const [x, z] of points) {
    const id = addModelInstance(assetId);
    if (!id) continue;
    const s = size();
    useSceneStore.getState().updateTransform(id, {
      position: [+x.toFixed(2), 0, +z.toFixed(2)],
      rotation: [0, Math.random() * Math.PI * 2, 0],
      scale: [s, s, s],
    });
  }
}
