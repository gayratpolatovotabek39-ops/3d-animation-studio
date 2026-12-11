/**
 * Weight colours, shared by the bone studio's weight paint view and the
 * weight visualizer. The GLSL versions are generated from the same numbers,
 * so the CPU and GPU always draw the same colours.
 */

/** Blender's weight colours: 0 blue → cyan → green → yellow → 1 red. */
export const WEIGHT_STOPS: [number, number, number][] = [
  [0, 0, 1],
  [0, 1, 1],
  [0, 1, 0],
  [1, 1, 0],
  [1, 0, 0],
];

export function weightColor(w: number): [number, number, number] {
  const c = WEIGHT_STOPS;
  const x = Math.max(0, Math.min(0.9999, w)) * 4, i = Math.floor(x), f = x - i, a = c[i], b = c[i + 1];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

/** Problem kinds as bits (per-vertex flags). */
export const PROBLEM = {
  /** NaN / Infinity / negative weight, or a bone index that does not exist. */
  invalid: 1,
  /** All four weights zero. */
  zero: 2,
  /** Sum not 1 (beyond the validator's sumEps). */
  nonNormalized: 4,
  /** More influences than allowed (or weight in extra glTF sets). */
  tooMany: 8,
  /** The same bone in two weighted slots. */
  duplicate: 16,
} as const;

/** Colour of a vertex's problems: the most serious one wins. Distinct from the weight gradient. */
export const PROBLEM_COLORS: [number, [number, number, number]][] = [
  [PROBLEM.invalid, [1, 0, 0.55]], // magenta-red
  [PROBLEM.zero, [0.08, 0.08, 0.08]], // black
  [PROBLEM.nonNormalized, [1, 0.5, 0]], // orange
  [PROBLEM.tooMany, [0.62, 0.2, 1]], // violet
  [PROBLEM.duplicate, [1, 1, 1]], // white
];

export function problemColor(flags: number): [number, number, number] | null {
  for (const [bit, c] of PROBLEM_COLORS) if (flags & bit) return c;
  return null;
}

/** Colour for a bone index (dominant-bone view): golden-angle hues, so neighbouring indices differ. */
export function boneHue(i: number): [number, number, number] {
  const h = (((i * 0.6180339887) % 1) + 1) % 1;
  return hsv(h, 0.65, 1);
}

function hsv(h: number, s: number, v: number): [number, number, number] {
  const f = (n: number) => {
    const k = (n + h * 6) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return [f(5), f(3), f(1)];
}

const g = (x: number) => (Number.isInteger(x) ? `${x}.0` : String(x));
const vec3 = (c: [number, number, number]) => `vec3(${c.map(g).join(", ")})`;

/** GLSL: `vec3 wvGradient(float w)`, `vec3 wvHue(float i)`, `vec3 wvProblem(int flags)` — the same as above. */
export const COLORS_GLSL = `
vec3 wvGradient(float w) {
  float x = clamp(w, 0.0, 0.9999) * 4.0;
  int i = int(floor(x));
  float f = x - float(i);
  ${WEIGHT_STOPS.slice(0, 4)
    .map((a, i) => `if (i == ${i}) return mix(${vec3(a)}, ${vec3(WEIGHT_STOPS[i + 1])}, f);`)
    .join("\n  ")}
  return ${vec3(WEIGHT_STOPS[4])};
}
vec3 wvHue(float i) {
  float h = fract(i * 0.6180339887);
  vec3 k = mod(vec3(5.0, 3.0, 1.0) + h * 6.0, 6.0);
  return 1.0 - 0.65 * clamp(min(k, 4.0 - k), 0.0, 1.0);
}
vec3 wvProblem(int flags) {
  ${PROBLEM_COLORS.map(([bit, c]) => `if ((flags & ${bit}) != 0) return ${vec3(c)};`).join("\n  ")}
  return vec3(0.0);
}
`;
