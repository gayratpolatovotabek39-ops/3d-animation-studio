import { addModelInstance } from "@/lib/editorActions";
import { useAssetStore } from "@/store/assetStore";
import { createUrlModelAsset } from "./modelLoader";

/**
 * Vehicles in /public/models/vehicles (GLB; textures shrunk to 1K WebP and
 * very dense meshes decimated in Blender so they stay light).
 * Sized by real length, since antennas and spoilers make height unreliable.
 */
export interface VehicleDef {
  id: string;
  name: string;
  group: "cars" | "bikes";
  /** Real length in metres. */
  length: number;
}

export const VEHICLE_GROUPS: { id: VehicleDef["group"]; title: string }[] = [
  { id: "cars", title: "Cars" },
  { id: "bikes", title: "Motorcycles" },
];

export const VEHICLES: VehicleDef[] = [
  { id: "porsche_930_turbo", name: "Porsche 930", group: "cars", length: 4.29 },
  { id: "porsche_911_carrera_4s", name: "Porsche 911 4S", group: "cars", length: 4.49 },
  { id: "datsun_240k_gt", name: "Datsun 240K", group: "cars", length: 4.46 },
  { id: "gmc_motorhome", name: "GMC Motorhome", group: "cars", length: 7.9 },
  { id: "cyberpunk_bike", name: "Cyber Bike", group: "bikes", length: 2.4 },
];

export const vehicleThumb = (v: VehicleDef) => `models/vehicles/${v.id}.png`;

/** Assets measured in this session (a saved project may hold sizes from an older file). */
const measured = new Set<string>();

/** Add a vehicle (loads its asset the first time). */
export async function addVehicle(v: VehicleDef) {
  const assetId = `vehicle:${v.id}`;
  const store = useAssetStore.getState();
  if (!store.models[assetId] || !measured.has(assetId)) {
    measured.add(assetId);
    store.putModel(await createUrlModelAsset(assetId, v.name, `models/vehicles/${v.id}.glb`, { length: v.length }));
  }
  addModelInstance(assetId);
}
