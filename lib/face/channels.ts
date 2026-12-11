/**
 * 🙂 Face channels: the shared, rig-independent vocabulary of facial motion.
 *
 * Every face source (expressions, blinking, later lip sync) writes these
 * channels; a character's face rig (faceRig.ts) maps them onto whatever the
 * model has — ARKit / Character Creator / VRM morph targets, or jaw, eyelid
 * and brow bones. Names follow Apple ARKit, the most common blendshape set.
 *
 * Eye direction (eyeLook*) is not here: the look system (lookAt.ts) owns the eyes.
 */
export const FACE_CHANNELS = [
  "browDownLeft",
  "browDownRight",
  "browInnerUp",
  "browOuterUpLeft",
  "browOuterUpRight",
  "eyeBlinkLeft",
  "eyeBlinkRight",
  "eyeSquintLeft",
  "eyeSquintRight",
  "eyeWideLeft",
  "eyeWideRight",
  "cheekPuff",
  "cheekSquintLeft",
  "cheekSquintRight",
  "noseSneerLeft",
  "noseSneerRight",
  "jawOpen",
  "mouthClose",
  "mouthFunnel",
  "mouthPucker",
  "mouthSmileLeft",
  "mouthSmileRight",
  "mouthFrownLeft",
  "mouthFrownRight",
  "mouthDimpleLeft",
  "mouthDimpleRight",
  "mouthStretchLeft",
  "mouthStretchRight",
  "mouthPressLeft",
  "mouthPressRight",
  "mouthUpperUpLeft",
  "mouthUpperUpRight",
  "mouthLowerDownLeft",
  "mouthLowerDownRight",
  "mouthRollLower",
  "mouthRollUpper",
  "mouthShrugLower",
  "mouthShrugUpper",
  "tongueOut",
] as const;

export type FaceChannel = (typeof FACE_CHANNELS)[number];

export const CHANNEL_COUNT = FACE_CHANNELS.length;

const INDEX = new Map<string, number>(FACE_CHANNELS.map((c, i) => [c, i]));

/** Index of a channel name, or -1. */
export const channelIndex = (name: string) => INDEX.get(name) ?? -1;

/** Channel groups for the editor (Uzbek labels). */
export const CHANNEL_GROUPS: { label: string; prefix: RegExp }[] = [
  { label: "Qoshlar", prefix: /^brow/ },
  { label: "Ko'zlar", prefix: /^eye/ },
  { label: "Yonoq va burun", prefix: /^(cheek|nose)/ },
  { label: "Jag'", prefix: /^jaw/ },
  { label: "Og'iz va til", prefix: /^(mouth|tongue)/ },
];

/** Paired channels (left / right) by base name: "mouthSmile" → [left, right]. */
export function sidesOf(channel: string): { base: string; side: "l" | "r" | null } {
  if (channel.endsWith("Left")) return { base: channel.slice(0, -4), side: "l" };
  if (channel.endsWith("Right")) return { base: channel.slice(0, -5), side: "r" };
  return { base: channel, side: null };
}
