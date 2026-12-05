import { addModelInstance } from "@/lib/editorActions";
import { useAssetStore } from "@/store/assetStore";
import { createUrlModelAsset } from "./modelLoader";

/**
 * Fantasy warriors and beasts in /public/models/monsters (GLB). The originals
 * have 1–2.4 million triangles; they were decimated to ~90k in Blender and
 * their textures shrunk to 1K WebP. Most are posed statues (no skeleton);
 * Fire Dragon is rigged and has its own animation. Warriors get program-made
 * bones (auto-rig) when added, so Motion library clips move them.
 */
export interface MonsterDef {
  id: string;
  name: string;
  group: "warriors" | "beasts";
  /** Height in metres when added. */
  height: number;
  /** The bind pose is broken (twisted wings, tilted body): rest in the first frame of its own clip. */
  restFromClip?: boolean;
}

export const MONSTER_GROUPS: { id: MonsterDef["group"]; title: string }[] = [
  { id: "warriors", title: "Warriors" },
  { id: "beasts", title: "Beasts & dragons" },
];

export const MONSTERS: MonsterDef[] = [
  { id: "aetherion", name: "Aetherion", group: "warriors", height: 2.4 },
  { id: "aetherion_purified", name: "Aetherion (pure)", group: "warriors", height: 2.4 },
  { id: "auric", name: "Auric", group: "warriors", height: 2.6 },
  { id: "dread", name: "Dread", group: "warriors", height: 2.4 },
  { id: "hell_warrior", name: "Hell Warrior", group: "warriors", height: 2.4 },
  { id: "ice_blade", name: "Ice Blade", group: "warriors", height: 2.4 },
  { id: "korvaden", name: "Korvaden", group: "warriors", height: 2.3 },
  { id: "krovath", name: "Krovath", group: "warriors", height: 2.8 },
  { id: "nyxarion", name: "Nyxarion", group: "warriors", height: 2.4 },
  { id: "protector", name: "Protector", group: "warriors", height: 2.4 },
  { id: "ravenkor", name: "Ravenkor", group: "warriors", height: 2.2 },
  { id: "rhaum", name: "Rhaum", group: "warriors", height: 3.2 },
  { id: "venom", name: "Venom", group: "warriors", height: 2.4 },
  { id: "void_angel", name: "Void Angel", group: "warriors", height: 2.6 },
  { id: "vorzelith", name: "Vorzelith", group: "warriors", height: 2.4 },
  { id: "vazkryn", name: "Vazkryn", group: "beasts", height: 2.6 },
  { id: "xalmorith", name: "Xalmorith", group: "beasts", height: 3 },
  { id: "vornyxal", name: "Vornyxal", group: "beasts", height: 2.2 },
  { id: "dragon_nemesis", name: "Infernal Wyrm", group: "beasts", height: 3 },
  { id: "fire_dragon", name: "Fire Dragon", group: "beasts", height: 4, restFromClip: true },
];

export const monsterThumb = (m: MonsterDef) => `models/monsters/${m.id}.png`;

export async function addMonster(m: MonsterDef) {
  const assetId = `monster:${m.id}`;
  const store = useAssetStore.getState();
  const old = store.models[assetId];
  // Warriors are humanoid statues: give them bones so motions move them
  // (also for projects saved before auto-rigging existed).
  const rig = m.group === "warriors";
  if (!old || (rig && !("autoRig" in old)) || (m.restFromClip && !old.restClip)) {
    store.putModel(
      await createUrlModelAsset(assetId, m.name, `models/monsters/${m.id}.glb`, m.height, {
        autoRig: rig,
        restFromClip: m.restFromClip,
      }),
    );
  }
  addModelInstance(assetId);
}
