import { Euler, MathUtils, Quaternion, Vector3 } from "three";
import type { LightEffect, LightKind, LightProps, Vec3, WorldSettings } from "@/types/scene";

/** Sensible intensity per light type (units differ between them). */
export const DEFAULT_INTENSITY: Record<LightKind, number> = {
  sun: 1.6,
  point: 20,
  spot: 60,
};

export const LIGHT_LABELS: Record<LightKind, string> = {
  sun: "Sun",
  point: "Point",
  spot: "Spot",
};

export function createLightProps(kind: LightKind): LightProps {
  return {
    kind,
    color: "#fff4e5",
    intensity: DEFAULT_INTENSITY[kind],
    castShadow: true,
    distance: 0,
    angle: Math.PI / 6,
    penumbra: 0.3,
    on: true,
    effect: "none",
    speed: 1,
    color2: "#2050ff",
  };
}

export interface LightPreset {
  id: string;
  name: string;
  /** Height above the ground where the light is placed. */
  height: number;
  /** Spot presets point straight down. */
  props: Partial<LightProps> & { kind: LightKind };
}

/** Ready-made lights ported from Chizma Sahna (intensities converted to physical units). */
export const LIGHT_PRESETS: LightPreset[] = [
  { id: "bulb", name: "Bulb", height: 2.6, props: { kind: "point", color: "#ffd9a0", intensity: 18, distance: 12 } },
  { id: "spot", name: "Spotlight", height: 4, props: { kind: "spot", color: "#ffffff", intensity: 55, distance: 25, angle: MathUtils.degToRad(28), penumbra: 0.35 } },
  { id: "candle", name: "Candle", height: 0.9, props: { kind: "point", color: "#ff9a40", intensity: 4, distance: 5, effect: "flicker" } },
  { id: "fire", name: "Campfire", height: 0.6, props: { kind: "point", color: "#ff6a1a", intensity: 30, distance: 14, effect: "flicker" } },
  { id: "siren", name: "Siren", height: 2.2, props: { kind: "point", color: "#ff2020", color2: "#2050ff", intensity: 30, distance: 16, effect: "siren", speed: 2 } },
  { id: "street", name: "Street Lamp", height: 4.5, props: { kind: "spot", color: "#ffc777", intensity: 70, distance: 18, angle: MathUtils.degToRad(50), penumbra: 0.6 } },
  { id: "stage", name: "Stage Light", height: 7, props: { kind: "spot", color: "#fff4e0", intensity: 150, distance: 35, angle: MathUtils.degToRad(16), penumbra: 0.25 } },
  { id: "broken", name: "Broken Lamp", height: 2.6, props: { kind: "point", color: "#cfe8ff", intensity: 18, distance: 10, effect: "broken" } },
  { id: "rgb", name: "RGB Lamp", height: 3, props: { kind: "point", color: "#ff40d0", intensity: 22, distance: 14, effect: "rainbow", speed: 0.6 } },
];

export const LIGHT_EFFECTS: { id: LightEffect; label: string }[] = [
  { id: "none", label: "None" },
  { id: "blink", label: "Blink" },
  { id: "flicker", label: "Flicker (fire)" },
  { id: "pulse", label: "Pulse" },
  { id: "siren", label: "Siren (2 colors)" },
  { id: "broken", label: "Broken lamp" },
  { id: "rainbow", label: "Rainbow" },
];

export interface EffectSample {
  /** Intensity multiplier. */
  k: number;
  /** Siren: use the second color. */
  useColor2?: boolean;
  /** Rainbow: hue 0–1 to override the color. */
  hue?: number;
}

/** Per-frame light effect, same formulas as Chizma Sahna's lgTick. `phase` desyncs lights. */
export function sampleLightEffect(effect: LightEffect, time: number, speed: number, phase: number): EffectSample {
  const t = time * speed;
  switch (effect) {
    case "blink":
      return { k: Math.sin(t * 2 * Math.PI + phase) > 0 ? 1 : 0 };
    case "flicker":
      return { k: 0.72 + 0.14 * Math.sin(t * 11 + phase) + 0.09 * Math.sin(t * 23.7 + 2 * phase) + 0.05 * Math.sin(t * 41.3) };
    case "pulse":
      return { k: 0.55 + 0.45 * Math.sin(t * 2.2 + phase) };
    case "siren":
      return { k: 0.6 + 0.4 * Math.abs(Math.sin(2 * Math.PI * t)), useColor2: Math.floor(t) % 2 === 1 };
    case "broken": {
      const s = Math.sin(1.3 * t + phase) + 0.6 * Math.sin(3.7 * t + 3 * phase) + 0.35 * Math.sin(9.1 * t);
      if (s > 1.05) return { k: Math.sin(t * 60) > 0 ? 0.8 : 0.1 };
      return { k: s < -1.2 ? 0.05 : 1 };
    }
    case "rainbow":
      return { k: 1, hue: (((t * 0.25 + phase) % 1) + 1) % 1 };
    default:
      return { k: 1 };
  }
}

/** Global "time of day" presets for the World tab (Chizma Sahna: Kun / Shom / Tun / Qorong'i). */
export const DAYLIGHT_PRESETS: { id: string; label: string; world: Partial<WorldSettings> }[] = [
  { id: "day", label: "Day", world: { ambientIntensity: 0.3, environmentIntensity: 0.6, backgroundColor: "#393939" } },
  { id: "dusk", label: "Dusk", world: { ambientIntensity: 0.14, environmentIntensity: 0.27, backgroundColor: "#2a2228" } },
  { id: "night", label: "Night", world: { ambientIntensity: 0.04, environmentIntensity: 0.07, backgroundColor: "#0d1018" } },
  { id: "dark", label: "Pitch dark", world: { ambientIntensity: 0.01, environmentIntensity: 0.02, backgroundColor: "#050507" } },
];

/**
 * Euler rotation that aims an object's local -Y axis (the light direction)
 * from `from` towards `to`.
 */
export function rotationAimingAt(from: Vec3, to: Vec3 = [0, 0, 0]): Vec3 {
  const dir = new Vector3(...to).sub(new Vector3(...from)).normalize();
  const q = new Quaternion().setFromUnitVectors(new Vector3(0, -1, 0), dir);
  const e = new Euler().setFromQuaternion(q);
  return [e.x, e.y, e.z];
}

export function createDefaultWorld(): WorldSettings {
  return {
    backgroundColor: "#393939",
    ambientSkyColor: "#dfe7ff",
    ambientGroundColor: "#3a3530",
    ambientIntensity: 0.3,
    environmentIntensity: 0.6,
    fog: { enabled: false, color: "#393939", near: 8, far: 40 },
  };
}
