import type { BlinkSettings, FaceKey, FaceSettings } from "@/types/scene";
import { CHANNEL_COUNT, channelIndex } from "./channels";
import { clamp01, expressionVector, findExpression } from "./expressions";

/**
 * Evaluates a character's face at a timeline frame — a pure function of the
 * frame (no wall clock), so the viewport, scrubbing and the final render agree.
 *
 * Order and ownership:
 *  1. Expression keys → weights per expression (smooth blend between keys).
 *  2. Weights × expression channel vectors, summed and clamped 0–1, × strength.
 *  3. Blinking on top: eyelids = max(expression, blink); eyeWide fades while blinking.
 *  (Lip sync, when added, owns the mouth / jaw channels: see docs/character-animation/PLAN.md.)
 */

export const DEFAULT_BLINK: BlinkSettings = { enabled: true, perMinute: 15, duration: 0.18 };

export const DEFAULT_FACE: FaceSettings = {
  enabled: true,
  strength: 1,
  keys: [],
  blink: DEFAULT_BLINK,
  library: [],
};

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Expression weights at `frame`: holds the first / last key outside the keyed range. */
export function mixAt(keys: FaceKey[], frame: number): Record<string, number> {
  if (!keys.length) return {};
  if (frame <= keys[0].frame) return { ...keys[0].mix };
  const last = keys[keys.length - 1];
  if (frame >= last.frame) return { ...last.mix };
  let i = 0;
  while (keys[i + 1].frame <= frame) i++;
  const a = keys[i], b = keys[i + 1];
  const t = smooth((frame - a.frame) / (b.frame - a.frame));
  const out: Record<string, number> = {};
  for (const id of new Set([...Object.keys(a.mix), ...Object.keys(b.mix)])) {
    const v = (a.mix[id] ?? 0) * (1 - t) + (b.mix[id] ?? 0) * t;
    if (v > 1e-4) out[id] = v;
  }
  return out;
}

/** Deterministic 0–1 hash of an integer. */
function hash01(i: number): number {
  let x = (i | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

/**
 * Eyelid closure 0–1 from automatic blinking at `seconds`. Time is split into
 * slots of one average blink interval; each slot holds one blink at a
 * random-but-fixed moment, so the rhythm looks natural and is the same every play.
 */
export function blinkAt(b: BlinkSettings, seconds: number, seed = 0): number {
  if (!b.enabled || b.perMinute <= 0 || b.duration <= 0 || seconds < 0) return 0;
  const slot = 60 / b.perMinute;
  const dur = Math.min(b.duration, slot * 0.9);
  const k = Math.floor(seconds / slot);
  for (const i of [k, k - 1]) {
    if (i < 0) continue;
    const start = i * slot + hash01(i * 7919 + seed) * (slot - dur);
    const p = (seconds - start) / dur;
    if (p >= 0 && p <= 1) return p < 0.35 ? p / 0.35 : (1 - p) / 0.65; // close fast, open slower
  }
  return 0;
}

export interface FaceFrame {
  /** Channel values 0–1 (FACE_CHANNELS order). */
  channels: Float32Array;
  /** Expression weights (for models with whole-expression morphs like "Angry"). */
  expressions: Record<string, number>;
}

const scratch = new Float32Array(CHANNEL_COUNT);
const BLINK_L = channelIndex("eyeBlinkLeft");
const BLINK_R = channelIndex("eyeBlinkRight");
const WIDE_L = channelIndex("eyeWideLeft");
const WIDE_R = channelIndex("eyeWideRight");

/** Face channels at a frame. `out` is reused when given (no allocation per frame). */
export function faceAt(face: FaceSettings, frame: number, fps: number, seed = 0, out?: Float32Array): FaceFrame {
  const channels = out ?? new Float32Array(CHANNEL_COUNT);
  channels.fill(0);
  const strength = clamp01(face.strength);
  const mix = mixAt(face.keys, frame);
  const expressions: Record<string, number> = {};
  for (const [id, w] of Object.entries(mix)) {
    const e = findExpression(id, face.library);
    if (!e) continue;
    const weight = clamp01(w) * strength;
    expressions[id] = weight;
    expressionVector(e, scratch);
    for (let i = 0; i < CHANNEL_COUNT; i++) channels[i] += scratch[i] * weight;
  }
  for (let i = 0; i < CHANNEL_COUNT; i++) channels[i] = clamp01(channels[i]);
  const blink = blinkAt(face.blink, frame / Math.max(1, fps), seed);
  if (blink > 0) {
    channels[BLINK_L] = Math.max(channels[BLINK_L], blink);
    channels[BLINK_R] = Math.max(channels[BLINK_R], blink);
    channels[WIDE_L] *= 1 - blink;
    channels[WIDE_R] *= 1 - blink;
  }
  return { channels, expressions };
}

/** Seed from an object id, so two characters don't blink in step. */
export function seedOf(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) | 0;
  return h;
}
