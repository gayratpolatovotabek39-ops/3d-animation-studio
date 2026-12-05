import {
  Box,
  Circle,
  Cone,
  Cylinder,
  Flashlight,
  Flower2,
  Lightbulb,
  Mountain,
  PersonStanding,
  Shrub,
  Sprout,
  Square,
  Sun,
  Torus,
  TriangleRight,
  TreeDeciduous,
  TreePine,
  Video,
  type LucideIcon,
} from "lucide-react";
import type { LightKind, PrimitiveType, SceneObject } from "@/types/scene";

export const PRIMITIVE_ICONS: Record<PrimitiveType, LucideIcon> = {
  box: Box,
  sphere: Circle,
  cylinder: Cylinder,
  cone: Cone,
  torus: Torus,
  plane: Square,
  ramp: TriangleRight,
  pine: TreePine,
  oak: TreeDeciduous,
  bush: Shrub,
  rock: Mountain,
  grass: Sprout,
  flowers: Flower2,
};

export const LIGHT_ICONS: Record<LightKind, LucideIcon> = {
  sun: Sun,
  point: Lightbulb,
  spot: Flashlight,
};

/** Icon and accent color for an object in lists (Outliner etc.). */
export function getObjectIcon(obj: SceneObject): { icon: LucideIcon; className: string } {
  if (obj.type === "mesh") return { icon: PRIMITIVE_ICONS[obj.geometry], className: "text-ed-orange" };
  if (obj.type === "model") return { icon: PersonStanding, className: "text-[#7fd1ff]" };
  if (obj.type === "camera") return { icon: Video, className: "text-[#9ad48a]" };
  return { icon: LIGHT_ICONS[obj.light.kind], className: "text-[#f5d76e]" };
}
