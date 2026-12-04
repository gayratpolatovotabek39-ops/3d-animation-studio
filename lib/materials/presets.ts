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
  /** Section heading in the preset grid. */
  group: string;
  material: MaterialProps;
}

const preset = (
  id: string,
  name: string,
  swatch: string,
  patch: Partial<MaterialProps>,
  group = "Basic",
): MaterialPreset => ({
  id,
  name,
  swatch,
  group,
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
  // Cyber pack: colors taken from the Cyber Bike (orange tyres, cyan screen, grey panels).
  // Emission strength above 1 is what the Bloom effect (World tab) turns into glow.
  preset("cyber-neon-cyan", "Neon Cyan", "#3ff0e0", { color: "#06201e", emissive: "#3ff0e0", emissiveIntensity: 2 }, "Cyber"),
  preset("cyber-neon-orange", "Neon Orange", "#ff7a1a", { color: "#261204", emissive: "#ff7a1a", emissiveIntensity: 2 }, "Cyber"),
  preset("cyber-neon-magenta", "Neon Magenta", "#ff2fd6", { color: "#22061d", emissive: "#ff2fd6", emissiveIntensity: 2 }, "Cyber"),
  preset("cyber-hologram", "Hologram", "#7fd8ff", {
    color: "#3aa8ff",
    roughness: 0.1,
    emissive: "#4fc8ff",
    emissiveIntensity: 1.4,
    opacity: 0.4,
  }, "Cyber"),
  preset("cyber-carbon", "Carbon Fiber", "#24262b", {
    color: "#ffffff",
    roughness: 0.28,
    metalness: 0.35,
    map: { textureId: "builtin:carbon", repeat: [3, 3] },
  }, "Cyber"),
  preset("cyber-panel", "Tech Panel", "#8a8f99", {
    color: "#ffffff",
    roughness: 0.45,
    metalness: 0.6,
    map: { textureId: "builtin:techpanel", repeat: [1, 1] },
  }, "Cyber"),
  preset("cyber-gunmetal", "Gunmetal", "#4a4f58", { color: "#4a4f58", roughness: 0.32, metalness: 1 }, "Cyber"),
  preset("cyber-orange-rubber", "Orange Rubber", "#ff7a1a", { color: "#e8650f", roughness: 0.8 }, "Cyber"),
  preset("cyber-wet-asphalt", "Wet Asphalt", "#15171c", {
    color: "#2a2d33",
    roughness: 0.12,
    metalness: 0.2,
    map: { textureId: "builtin:noise", repeat: [6, 6] },
  }, "Cyber"),
  // Scanned PBR materials: color + normal + roughness maps.
  ...PBR_MATERIALS.map((d) => ({
    ...preset(`pbr-${d.id}`, d.name, "#777", {
      color: d.color ?? "#ffffff",
      roughness: 1, // multiplied by the roughness map
      map: { textureId: pbrTexId(d.id, "diff"), repeat: [d.repeat, d.repeat] as [number, number] },
      normalMap: pbrTexId(d.id, "nor"),
      roughnessMap: pbrTexId(d.id, "rough"),
    }, "Scanned"),
    thumb: pbrUrl(d.id, "diff"),
  })),
];
