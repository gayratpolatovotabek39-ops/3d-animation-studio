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
  group: "cars" | "bikes" | "aircraft";
  /** Real length in metres. */
  length: number;
  /** Turn that puts the nose on +Z (the file has it elsewhere). */
  forwardYaw?: number;
}

export const VEHICLE_GROUPS: { id: VehicleDef["group"]; title: string }[] = [
  { id: "cars", title: "Cars" },
  { id: "bikes", title: "Motorcycles" },
  { id: "aircraft", title: "Aircraft" },
];

export const VEHICLES: VehicleDef[] = [
  { id: "porsche_930_turbo", name: "Porsche 930", group: "cars", length: 4.29 },
  { id: "porsche_911_carrera_4s", name: "Porsche 911 4S", group: "cars", length: 4.49 },
  { id: "datsun_240k_gt", name: "Datsun 240K", group: "cars", length: 4.46 },
  { id: "gmc_motorhome", name: "GMC Motorhome", group: "cars", length: 7.9 },
  { id: "cyberpunk_bike", name: "Cyber Bike", group: "bikes", length: 2.4 },
  { id: "fighter_jet", name: "Fighter Jet", group: "aircraft", length: 16 },
  { id: "ww1_plane", name: "WW1 Plane", group: "aircraft", length: 7 },
  // The file has the nose on +X: turn it so it flies nose first along paths.
  { id: "airbus_a340", name: "Airbus A340", group: "aircraft", length: 63.7, forwardYaw: -Math.PI / 2 },
  { id: "sky_ship", name: "Sky Ship", group: "aircraft", length: 12 },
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
    store.putModel(
      await createUrlModelAsset(assetId, v.name, `models/vehicles/${v.id}.glb`, { length: v.length }, {
        forwardYaw: v.forwardYaw,
        vehicle: v.group === "cars" ? "car" : v.group === "bikes" ? "bike" : undefined,
      }),
    );
  }
  addModelInstance(assetId);
}
