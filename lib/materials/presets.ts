import type { MaterialProps } from "@/types/scene";
import { PBR_MATERIALS, pbrTexId, pbrUrl } from "./pbrLibrary";

export function createDefaultMaterial(): MaterialProps {
  return {
    color: "#b8b8b8",
    roughness: 0.5,
    metalness: 0,
    emissive: "#000000",
    emissiveIntensity: 1,
    opacity: 1,
    wireframe: false,
    map: null,
  };
}

export interface MaterialPreset {
  id: string;
  name: string;
  /** Swatch color shown in the preset grid. */
  swatch: string;
  /** Image shown instead of the swatch color. */
  thumb?: string;
  material: MaterialProps;
}

const preset = (id: string, name: string, swatch: string, patch: Partial<MaterialProps>): MaterialPreset => ({
  id,
  name,
  swatch,
  material: { ...createDefaultMaterial(), ...patch },
});

export const MATERIAL_PRESETS: MaterialPreset[] = [
  preset("default", "Default", "#b8b8b8", {}),
  preset("plastic", "Plastic", "#d9363e", { color: "#d9363e", roughness: 0.35 }),
  preset("rubber", "Rubber", "#262626", { color: "#262626", roughness: 0.95 }),
  preset("clay", "Clay", "#c98b6b", { color: "#c98b6b", roughness: 0.85 }),
  preset("chrome", "Chrome", "#e6e8eb", { color: "#e6e8eb", roughness: 0.06, metalness: 1 }),
  preset("steel", "Brushed Steel", "#9ea4aa", { color: "#9ea4aa", roughness: 0.38, metalness: 1 }),
  preset("gold", "Gold", "#f2c14e", { color: "#f2c14e", roughness: 0.22, metalness: 1 }),
  preset("copper", "Copper", "#d27c55", { color: "#d27c55", roughness: 0.3, metalness: 1 }),
  preset("glass", "Glass", "#a8d8ff", { color: "#a8d8ff", roughness: 0.05, opacity: 0.35 }),
  preset("neon", "Neon", "#39ff88", { color: "#0d2418", emissive: "#39ff88", emissiveIntensity: 2.5 }),
  preset("wood", "Wood", "#9a6435", {
    color: "#ffffff",
    roughness: 0.65,
    map: { textureId: "builtin:wood", repeat: [1, 1] },
  }),
  preset("bricks", "Bricks", "#9c4a35", {
    color: "#ffffff",
    roughness: 0.9,
    map: { textureId: "builtin:bricks", repeat: [2, 2] },
  }),
  preset("concrete", "Concrete", "#8f8f8f", {
    color: "#a3a3a3",
    roughness: 0.95,
    map: { textureId: "builtin:noise", repeat: [1, 1] },
  }),
  preset("checker", "Checker", "#5a5a5a", {
    color: "#ffffff",
    roughness: 0.5,
    map: { textureId: "builtin:checker", repeat: [2, 2] },
  }),
  // Scanned PBR materials: color + normal + roughness maps.
  ...PBR_MATERIALS.map((d) => ({
    ...preset(`pbr-${d.id}`, d.name, "#777", {
      color: d.color ?? "#ffffff",
      roughness: 1, // multiplied by the roughness map
      map: { textureId: pbrTexId(d.id, "diff"), repeat: [d.repeat, d.repeat] as [number, number] },
      normalMap: pbrTexId(d.id, "nor"),
      roughnessMap: pbrTexId(d.id, "rough"),
    }),
    thumb: pbrUrl(d.id, "diff"),
  })),
];
