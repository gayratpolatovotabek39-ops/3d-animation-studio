import { addModelInstance } from "@/lib/editorActions";
import { useAssetStore } from "@/store/assetStore";
import { createUrlModelAsset } from "./modelLoader";

/**
 * People models brought over from Chizma Sahna, in /public/models/people/<group>/<id>.glb.
 * They come without animations: play Motion Library clips on them (retargeted
 * to their skeleton), or add files in Properties → Animation.
 */
export interface PersonDef {
  id: string;
  name: string;
  group: "own" | "lowpoly" | "chars" | "extra";
  /** Height in metres (default 1.75). */
  height?: number;
}

export const PEOPLE_GROUPS: { id: PersonDef["group"]; title: string }[] = [
  { id: "own", title: "Channel characters" },
  { id: "lowpoly", title: "Low-poly people" },
  { id: "chars", title: "Realistic (Mixamo)" },
  { id: "extra", title: "Cartoon" },
];

export const PEOPLE: PersonDef[] = [
  { id: "qiz", name: "Q (girl)", group: "own" },
  { id: "poslog", name: "X Po'stloq", group: "own" },
  { id: "voksel", name: "V Voxel", group: "own" },
  { id: "sutcha", name: "Sutcha", group: "own" },
  { id: "bargcha", name: "Bargcha", group: "own" },
  { id: "zombi", name: "Zombie", group: "own" },
  { id: "casual_male", name: "Casual M", group: "lowpoly" },
  { id: "casual_female", name: "Casual F", group: "lowpoly" },
  { id: "casual2_male", name: "Casual M2", group: "lowpoly" },
  { id: "casual2_female", name: "Casual F2", group: "lowpoly" },
  { id: "casual3_male", name: "Casual M3", group: "lowpoly" },
  { id: "casual3_female", name: "Casual F3", group: "lowpoly" },
  { id: "casual_bald", name: "Bald", group: "lowpoly" },
  { id: "suit_female", name: "Suit", group: "lowpoly" },
  { id: "oldclassy_male", name: "Old man", group: "lowpoly" },
  { id: "chef_female", name: "Chef", group: "lowpoly" },
  { id: "cowboy_male", name: "Cowboy", group: "lowpoly" },
  { id: "knight_male", name: "Knight", group: "lowpoly" },
  { id: "ninja_male", name: "Ninja", group: "lowpoly" },
  { id: "pirate_male", name: "Pirate", group: "lowpoly" },
  { id: "soldier_male", name: "Soldier", group: "lowpoly" },
  { id: "claire", name: "Claire", group: "chars" },
  { id: "remy", name: "Remy", group: "chars" },
  { id: "brute", name: "Brute", group: "chars" },
  { id: "star_boy", name: "Star boy", group: "extra", height: 1.3 },
  { id: "junkrat", name: "Junkrat", group: "extra", height: 1.9 },
];

const base = (p: PersonDef) => `models/people/${p.group}/${p.id}`;
export const personThumb = (p: PersonDef) => `${base(p)}.png`;

/** Add a person (loads its asset the first time), scaled to its height (1.75 m by default). */
export async function addPerson(p: PersonDef) {
  const assetId = `person:${p.id}`;
  const store = useAssetStore.getState();
  if (!store.models[assetId]) {
    store.putModel(await createUrlModelAsset(assetId, p.name, `${base(p)}.glb`, p.height ?? 1.75));
  }
  addModelInstance(assetId);
}
