import { attachTo, defaultShowRange, loopOwnClip, setShowRange } from "@/lib/attach/attachActions";
import { bodySpots } from "@/lib/attach/registry";
import { addModelInstance } from "@/lib/editorActions";
import { useAssetStore } from "@/store/assetStore";
import { useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";
import { createUrlModelAsset } from "./modelLoader";

/**
 * Animated effect models in /public/models/effects (fire, smoke, explosions).
 * Their animation loops on the timeline. Added while a character is selected,
 * an effect attaches to it (right hand when it has one) and shows for 3 s from
 * the current frame — change where and when in the node editor.
 */
export interface EffectDef {
  id: string;
  name: string;
  group: "fire" | "smoke";
  /** Height in metres, or the longest horizontal side for wide effects. */
  size: number | { length: number };
  /** Preferred attach spot on a character (see BODY_SPOTS). */
  spot: string;
  /** Turn that puts the effect's front (where it travels to) on +Z. */
  forwardYaw?: number;
}

export const EFFECT_GROUPS: { id: EffectDef["group"]; title: string }[] = [
  { id: "fire", title: "Fire" },
  { id: "smoke", title: "Smoke & blasts" },
];

export const EFFECT_MODELS: EffectDef[] = [
  { id: "fireball", name: "Fireball", group: "fire", size: 0.6, spot: "handR" },
  { id: "flame", name: "Flame", group: "fire", size: 1.2, spot: "head" },
  { id: "flamethrower", name: "Flamethrower", group: "fire", size: { length: 3 }, spot: "handR" },
  // The plume trails toward +Z in the file: turn it so the trail is behind when it moves.
  { id: "smoke", name: "Smoke", group: "smoke", size: 2, spot: "hips", forwardYaw: Math.PI },
  { id: "explosion", name: "Explosion", group: "smoke", size: 4, spot: "hips" },
];

export const effectThumb = (e: EffectDef) => `models/effects/${e.id}.png`;

export async function addEffectModel(e: EffectDef) {
  const assetId = `effect:${e.id}`;
  const store = useAssetStore.getState();
  const old = store.models[assetId];
  if (!old || (old.forwardYaw ?? 0) !== (e.forwardYaw ?? 0)) {
    store.putModel(await createUrlModelAsset(assetId, e.name, `models/effects/${e.id}.glb`, e.size, { forwardYaw: e.forwardYaw }));
  }
  const holderId = useSelectionStore.getState().selectedId;
  const holder = holderId ? useSceneStore.getState().objects[holderId] : undefined;
  const id = addModelInstance(assetId);
  if (!id) return;
  // Light and fire shouldn't throw dark shadows.
  useSceneStore.getState().setModelShadows(id, { castShadow: false, receiveShadow: false });
  if (holder && (holder.type === "model" || holder.type === "mesh") && attachTo(id, holder.id, null)) {
    const spot = bodySpots(holder.id).find((s) => s.id === e.spot) ?? null;
    if (spot) attachTo(id, holder.id, spot.bone);
    setShowRange(id, defaultShowRange());
  } else {
    loopOwnClip(id);
  }
}
