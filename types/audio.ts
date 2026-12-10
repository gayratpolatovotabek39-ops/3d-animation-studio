import type { Vec3 } from "./scene";

/**
 * Audio data (Phase 6). Plain JSON like the rest of the scene, saved in the
 * project file. Sounds are referenced by id:
 * - built-in sounds: "lib:<id>" — synthesised in the browser (lib/audio/synthDefs.ts), no files, no licences;
 * - user sounds: "user:<id>" — an imported MP3/WAV/OGG kept as a data URL so projects stay self-contained.
 */

/** Mixer group a sound plays through. */
export type AudioGroup = "sfx" | "voice" | "ambience" | "music";

/** Where a sound comes from in 3D. "none" = plain stereo, no distance. */
export type AudioSource =
  | { kind: "none" }
  /** Follows a scene object (character, car…); louder in front of it. */
  | { kind: "object"; objectId: string }
  /** A fixed point in the world (waterfall, campfire…). */
  | { kind: "point"; point: Vec3 };

/** A sound on the timeline. */
export interface AudioClip {
  id: string;
  sound: string;
  startFrame: number;
  /** Length on the timeline in frames. */
  length: number;
  /** Seconds cut from the start of the sound (grows when the left edge is trimmed). */
  offset: number;
  /** 0–2, 1 = as recorded. */
  volume: number;
  /** Seconds. */
  fadeIn: number;
  fadeOut: number;
  /** Repeat the sound when the clip is longer than it. */
  loop: boolean;
  source: AudioSource;
  /** Audio lane (row) on the timeline. */
  track: number;
  muted?: boolean;
  /** Set when the clip was baked from an event rule. */
  event?: AudioEventType;
}

/** An imported sound file. */
export interface UserSound {
  id: string;
  name: string;
  group: AudioGroup;
  /** Sensible default for new clips made from it. */
  loop: boolean;
  /** Data URL. */
  src: string;
}

/**
 * Timeline events a sound can be attached to. They are computed from the
 * animation data, so the viewport preview and the final render always agree.
 */
export type AudioEventType = "keyframe" | "clipStart" | "hit" | "footstep" | "pathStart" | "pathEnd" | "cameraAim";

export interface AudioEventRule {
  /** Sound id, or null = off. */
  sound: string | null;
  volume: number;
  /** Play from where the event happens (3D) instead of plain stereo. */
  spatial: boolean;
}

export interface AudioMix {
  master: number;
  groups: Record<AudioGroup, number>;
  muted: Record<AudioGroup, boolean>;
  /** Metres within which a 3D sound plays at full volume. */
  refDistance: number;
}

export interface AudioProject {
  clips: AudioClip[];
  sounds: UserSound[];
  rules: Record<AudioEventType, AudioEventRule>;
  mix: AudioMix;
}
