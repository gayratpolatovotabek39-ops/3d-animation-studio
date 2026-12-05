import { useAssetStore } from "@/store/assetStore";
import type { ModelAsset } from "@/types/scene";
import { EFFECT_MODELS } from "./effectLibrary";
import { createUrlModelAsset } from "./modelLoader";
import { MONSTERS } from "./monsterLibrary";
import { VEHICLES } from "./vehicleLibrary";

/**
 * Library models saved in a project keep the settings they were added with.
 * When the library learns something new about a model (which way its front
 * faces, that it has wheels, a broken rest pose), bring saved copies up to
 * date, so existing scenes get the fixes too.
 */
export async function upgradeLibraryAssets() {
  const { models, putModel } = useAssetStore.getState();
  for (const a of Object.values(models)) {
    const [kind, id] = a.id.split(":");
    try {
      let next: ModelAsset | null = null;
      if (kind === "vehicle") {
        const v = VEHICLES.find((x) => x.id === id);
        const wheels = v?.group === "cars" ? "car" : v?.group === "bikes" ? "bike" : undefined;
        if (v && (a.vehicle !== wheels || (a.forwardYaw ?? 0) !== (v.forwardYaw ?? 0)))
          next = await createUrlModelAsset(a.id, a.name, `models/vehicles/${v.id}.glb`, { length: v.length }, {
            forwardYaw: v.forwardYaw,
            vehicle: wheels,
          });
      } else if (kind === "monster") {
        const m = MONSTERS.find((x) => x.id === id);
        if (m?.restFromClip && !a.restClip) {
          next = await createUrlModelAsset(a.id, a.name, `models/monsters/${m.id}.glb`, m.height, { restFromClip: true });
          if ("autoRig" in a) next = { ...next, autoRig: a.autoRig };
        }
      } else if (kind === "effect") {
        const e = EFFECT_MODELS.find((x) => x.id === id);
        if (e && (a.forwardYaw ?? 0) !== (e.forwardYaw ?? 0))
          next = await createUrlModelAsset(a.id, a.name, `models/effects/${e.id}.glb`, e.size, { forwardYaw: e.forwardYaw });
      }
      // Keep animation files the user added to it.
      if (next) putModel({ ...next, sources: [next.sources[0], ...a.sources.slice(1)], clips: a.sources.length > 1 ? a.clips : next.clips });
    } catch (err) {
      console.warn("Could not update", a.id, err);
    }
  }
}
