import type { FaceExpression } from "@/types/scene";
import { CHANNEL_COUNT, channelIndex } from "./channels";

/**
 * Built-in expression presets. Values are face channels (0–1); both sides are
 * written so a symmetric face is the default. Users can edit any preset (the
 * edited copy is kept in FaceSettings.library under the same id).
 */
const both = (base: string, v: number) => ({ [`${base}Left`]: v, [`${base}Right`]: v });

export const BUILTIN_EXPRESSIONS: FaceExpression[] = [
  { id: "neutral", name: "Neytral", values: {} },
  {
    id: "happy",
    name: "Xursand",
    values: { ...both("mouthSmile", 0.85), ...both("cheekSquint", 0.45), ...both("eyeSquint", 0.25), ...both("mouthDimple", 0.3), browInnerUp: 0.1 },
  },
  {
    id: "sad",
    name: "Xafa",
    values: { browInnerUp: 0.85, ...both("mouthFrown", 0.75), ...both("eyeSquint", 0.15), mouthShrugLower: 0.35, mouthPucker: 0.1, ...both("eyeBlink", 0.2) },
  },
  {
    id: "angry",
    name: "Jahldor",
    values: { ...both("browDown", 0.95), ...both("eyeSquint", 0.45), ...both("noseSneer", 0.6), ...both("mouthPress", 0.4), ...both("mouthFrown", 0.35), ...both("mouthUpperUp", 0.2) },
  },
  {
    id: "fear",
    name: "Qo'rquv",
    values: { browInnerUp: 0.9, ...both("browOuterUp", 0.35), ...both("eyeWide", 0.85), ...both("mouthStretch", 0.65), jawOpen: 0.2, ...both("mouthFrown", 0.2) },
  },
  {
    id: "surprise",
    name: "Hayrat",
    values: { browInnerUp: 0.9, ...both("browOuterUp", 0.9), ...both("eyeWide", 0.95), jawOpen: 0.45, mouthFunnel: 0.35 },
  },
  {
    id: "disgust",
    name: "Jirkanish",
    values: { ...both("noseSneer", 0.9), ...both("mouthUpperUp", 0.6), ...both("browDown", 0.45), ...both("eyeSquint", 0.4), ...both("mouthFrown", 0.35), mouthShrugUpper: 0.3, ...both("cheekSquint", 0.25) },
  },
  {
    id: "laughing",
    name: "Kulish",
    values: { ...both("mouthSmile", 1), jawOpen: 0.55, ...both("cheekSquint", 0.75), ...both("eyeSquint", 0.65), ...both("mouthLowerDown", 0.35), ...both("mouthUpperUp", 0.3), browInnerUp: 0.2 },
  },
  {
    id: "crying",
    name: "Yig'lash",
    values: { browInnerUp: 1, ...both("mouthFrown", 0.95), ...both("eyeSquint", 0.65), ...both("eyeBlink", 0.35), ...both("mouthStretch", 0.45), jawOpen: 0.2, mouthShrugLower: 0.5, ...both("cheekSquint", 0.35) },
  },
];

export const BUILTIN_IDS = new Set(BUILTIN_EXPRESSIONS.map((e) => e.id));

/** Built-ins (or their edited copies) followed by the user's own expressions. */
export function allExpressions(library: FaceExpression[] = []): FaceExpression[] {
  const mine = new Map(library.map((e) => [e.id, e]));
  return [...BUILTIN_EXPRESSIONS.map((e) => mine.get(e.id) ?? e), ...library.filter((e) => !BUILTIN_IDS.has(e.id))];
}

/** Expression by id (edited copy first). */
export function findExpression(id: string, library: FaceExpression[] = []): FaceExpression | undefined {
  return library.find((e) => e.id === id) ?? BUILTIN_EXPRESSIONS.find((e) => e.id === id);
}

/** Channel vector of one expression. */
export function expressionVector(e: FaceExpression, out = new Float32Array(CHANNEL_COUNT)): Float32Array {
  out.fill(0);
  for (const [name, v] of Object.entries(e.values)) {
    const i = channelIndex(name);
    if (i >= 0) out[i] = clamp01(v);
  }
  return out;
}

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : Number.isFinite(v) ? v : 0);
