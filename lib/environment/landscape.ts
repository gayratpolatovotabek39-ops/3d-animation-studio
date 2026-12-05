import type { GradeSettings, LandscapeSettings, WorldSettings } from "@/types/scene";

/**
 * Stylized landscape: the terrain's shape (shared by the terrain mesh and the
 * grass so blades sit exactly on the ground) and the ready-made looks.
 * Noise is a small seeded value-noise fBm: no dependency needed.
 */

/** Size of the terrain square (metres). The camera's far plane is 1000. */
export const TERRAIN_SIZE = 260;

function hash(x: number, y: number, seed: number) {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

const fade = (t: number) => t * t * (3 - 2 * t);

/** Smooth noise, −1..1. */
function valueNoise(x: number, y: number, seed: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const tx = fade(x - xi), ty = fade(y - yi);
  const a = hash(xi, yi, seed), b = hash(xi + 1, yi, seed);
  const c = hash(xi, yi + 1, seed), d = hash(xi + 1, yi + 1, seed);
  return (a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty) * 2 - 1;
}

/** Fractal noise (4 octaves), about −1..1. */
export function fbm(x: number, y: number, seed: number) {
  let sum = 0, amp = 0.5, f = 1;
  for (let o = 0; o < 4; o++) {
    sum += valueNoise(x * f, y * f, seed + o * 17) * amp;
    f *= 2.03;
    amp *= 0.5;
  }
  return sum / 0.9375;
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Ground height at (x, z). Flat (0) on the stage in the middle, so characters
 * and objects placed at y = 0 stand on it; rolling hills further out that
 * rise towards the horizon, like a valley.
 */
export function terrainHeight(x: number, z: number, L: Pick<LandscapeSettings, "hills" | "flatRadius" | "seed">) {
  const r = Math.hypot(x, z);
  const out = smoothstep(L.flatRadius, L.flatRadius + 14, r);
  if (out <= 0) return 0;
  const rolling = fbm(x * 0.018, z * 0.018, L.seed) * 0.8 + fbm(x * 0.05, z * 0.05, L.seed + 5) * 0.2;
  const valley = smoothstep(L.flatRadius + 10, TERRAIN_SIZE * 0.45, r) * 1.2;
  return Math.max(-0.3, (rolling * 0.6 + valley + 0.15) * L.hills * out);
}

export const DEFAULT_GRADE: GradeSettings = { enabled: false, vignette: 0.35, grain: 0.25, saturation: 1, contrast: 1, warmth: 0 };

const baseLand: Omit<LandscapeSettings, "look" | "skyTop" | "skyHorizon" | "cloudColor" | "grassBase" | "grassTip"> = {
  enabled: true,
  clouds: 0.6,
  hills: 7,
  flatRadius: 8,
  seed: 3,
  grass: true,
  grassDensity: 22,
  grassHeight: 0.4,
  grassRadius: 45,
};

export interface LandscapeLook {
  id: string;
  label: string;
  /** Everything the look changes in the World settings. */
  world: Partial<WorldSettings>;
}

const look = (
  id: string,
  label: string,
  colors: Pick<LandscapeSettings, "skyTop" | "skyHorizon" | "cloudColor" | "grassBase" | "grassTip">,
  extra: { haze: string; near: number; far: number; sky: string; ground: string; ambient: number; grade: Partial<GradeSettings>; clouds?: number },
): LandscapeLook => ({
  id,
  label,
  world: {
    landscape: { ...baseLand, ...colors, look: id, clouds: extra.clouds ?? baseLand.clouds },
    backgroundColor: colors.skyHorizon,
    fog: { enabled: true, color: extra.haze, near: extra.near, far: extra.far },
    ambientSkyColor: extra.sky,
    ambientGroundColor: extra.ground,
    ambientIntensity: extra.ambient,
    grade: { ...DEFAULT_GRADE, enabled: true, ...extra.grade },
  },
});

/** Ready-made looks: sky, grass, haze, ambient light and grading that go together. */
export const LANDSCAPE_LOOKS: LandscapeLook[] = [
  // The painterly dusk meadow: violet sky, teal haze, deep green grass.
  look(
    "dusk",
    "Oqshom o'tloq",
    { skyTop: "#24195a", skyHorizon: "#2f8a98", cloudColor: "#3b4d9c", grassBase: "#0f5e45", grassTip: "#3fae7e" },
    { haze: "#2c7c88", near: 10, far: 120, sky: "#8a7fe0", ground: "#1e6a4a", ambient: 1.1, grade: { vignette: 0.45, grain: 0.35, saturation: 1.05, contrast: 1.05, warmth: -0.25 } },
  ),
  look(
    "morning",
    "Tong",
    { skyTop: "#6a9fd8", skyHorizon: "#f2c7a2", cloudColor: "#fbe3cf", grassBase: "#3f7a2a", grassTip: "#b7d66a" },
    { haze: "#ebc9a8", near: 15, far: 160, sky: "#ffe0c2", ground: "#4b6b2c", ambient: 0.9, grade: { vignette: 0.3, grain: 0.2, saturation: 1.05, contrast: 1, warmth: 0.45 } },
  ),
  look(
    "day",
    "Kunduz",
    { skyTop: "#2f74d0", skyHorizon: "#bfe2f6", cloudColor: "#ffffff", grassBase: "#367f24", grassTip: "#9ad255" },
    { haze: "#cde5f3", near: 25, far: 220, sky: "#cfe8ff", ground: "#4f7a2e", ambient: 0.8, grade: { vignette: 0.25, grain: 0.12, saturation: 1.1, contrast: 1.05, warmth: 0.1 }, clouds: 0.75 },
  ),
  look(
    "autumn",
    "Kuz",
    { skyTop: "#5d6fb0", skyHorizon: "#f0b47a", cloudColor: "#f6d2b0", grassBase: "#7a5a17", grassTip: "#e0b545" },
    { haze: "#e4a974", near: 12, far: 150, sky: "#ffd2a8", ground: "#6b4c1c", ambient: 0.95, grade: { vignette: 0.4, grain: 0.3, saturation: 1.1, contrast: 1.05, warmth: 0.5 } },
  ),
  look(
    "night",
    "Tun",
    { skyTop: "#04060f", skyHorizon: "#1a2a4c", cloudColor: "#24345e", grassBase: "#0b2f25", grassTip: "#2a6a58" },
    { haze: "#132039", near: 8, far: 90, sky: "#4054a0", ground: "#0b1d17", ambient: 0.6, grade: { vignette: 0.55, grain: 0.4, saturation: 0.9, contrast: 1.1, warmth: -0.4 } },
  ),
];

/** World settings to apply a look (keeps the grass/hill sizes the user already set). */
export function lookPatch(id: string, current?: LandscapeSettings): Partial<WorldSettings> {
  const l = LANDSCAPE_LOOKS.find((x) => x.id === id) ?? LANDSCAPE_LOOKS[0];
  const land = l.world.landscape!;
  return {
    ...l.world,
    landscape: current
      ? {
          ...land,
          hills: current.hills,
          flatRadius: current.flatRadius,
          seed: current.seed,
          grass: current.grass,
          grassDensity: current.grassDensity,
          grassHeight: current.grassHeight,
          grassRadius: current.grassRadius,
        }
      : land,
  };
}
