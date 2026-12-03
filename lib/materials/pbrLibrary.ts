import type { TextureAsset } from "@/types/scene";

/**
 * Scanned PBR materials (Poly Haven, CC0) shipped in /public/textures/pbr/<id>/.
 * Converted from 4K EXR to 1K JPG (diff / nor / rough) to stay light on weak GPUs.
 * Normal maps use the OpenGL convention, which matches three.js.
 */
export interface PbrMaterialDef {
  id: string;
  name: string;
  /** Texture tiling for a 1 m object. */
  repeat: number;
  /** Extra tint multiplier; white keeps the scan's colors. */
  color?: string;
}

export const PBR_MATERIALS: PbrMaterialDef[] = [
  { id: "coated_pine", name: "Pine Planks", repeat: 1 },
  { id: "rock_wall_17", name: "Rock Wall", repeat: 1 },
  { id: "dark_rock", name: "Dark Rock", repeat: 1 },
  { id: "mud_cracked_dry_riverbed_002", name: "Cracked Mud", repeat: 2 },
  { id: "rocks_ground_02", name: "Rocky Ground", repeat: 2 },
  { id: "rocky_terrain_03", name: "Rocky Terrain", repeat: 2 },
  { id: "broken_brick_wall", name: "Broken Bricks", repeat: 1 },
  { id: "rock_face_04", name: "Rock Face", repeat: 1 },
];

export const pbrUrl = (id: string, map: "diff" | "nor" | "rough") => `/textures/pbr/${id}/${map}.jpg`;
export const pbrTexId = (id: string, map: "diff" | "nor" | "rough") => `pbr:${id}:${map}`;

/** Texture assets for every PBR map (always available, never saved into projects). */
export const PBR_TEXTURES: TextureAsset[] = PBR_MATERIALS.flatMap((m) =>
  (["diff", "nor", "rough"] as const).map((map) => ({
    id: pbrTexId(m.id, map),
    name: map === "diff" ? m.name : `${m.name} (${map})`,
    kind: "url" as const,
    src: pbrUrl(m.id, map),
    data: map !== "diff",
  })),
);
