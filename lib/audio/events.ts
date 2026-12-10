import { samplePath } from "@/lib/trajectory";
import { evaluateKeyframes } from "@/lib/animation";
import type { AudioClip, AudioEventType } from "@/types/audio";
import type { SceneObject, Vec3 } from "@/types/scene";

/**
 * Sound events computed from the animation data (not from the wall clock), so
 * the viewport preview, the WAV export and the final video all hear the same
 * thing. Each event can have a sound attached in Properties → Audio → Events.
 */

export interface AudioEvent {
  frame: number;
  type: AudioEventType;
  objectId?: string;
  position?: Vec3;
  yaw?: number;
}

export const EVENT_LABELS: Record<AudioEventType, { label: string; hint: string }> = {
  hit: { label: "Punch / kick / attack hits", hint: "Animation strips whose clip name contains punch, kick, hit, attack, slash, sword… — at the moment of impact" },
  footstep: { label: "Footsteps", hint: "Characters (models) moving along a path or by keyframes — one step every ~0.7 m" },
  keyframe: { label: "Animation keyframes", hint: "Every keyframe you inserted by hand (not the ones generated from paths)" },
  clipStart: { label: "Animation strip starts", hint: "Start of every animation strip on a character" },
  pathStart: { label: "Path start", hint: "An object starts moving along its trajectory" },
  pathEnd: { label: "Path end", hint: "An object arrives at the end of its trajectory" },
  cameraAim: { label: "Camera transitions", hint: "A camera starts turning to a new look-at target" },
};

const HIT_CLIP = /punch|kick|hit|attack|strike|slash|sword|stab|jab|hook|uppercut|smash|slap|musht|zarba|tep/i;

/** Object position at a frame (keyframes + path), same rules as the viewport's AnimationEvaluator. */
function positionAt(obj: SceneObject, frame: number): { position: Vec3; yaw: number } {
  const k = obj.keyframes?.length ? evaluateKeyframes(obj.keyframes, frame) : null;
  const position: Vec3 = k ? [...k.position] : [...obj.position];
  let yaw = k ? k.rotation[1] : obj.rotation[1];
  const s = obj.path ? samplePath(obj.path, frame) : null;
  if (s && obj.path) {
    position[0] = s.x;
    position[2] = s.z;
    if (obj.path.faceDirection) yaw = s.yaw;
  }
  return { position, yaw };
}

let cache: { key: string; refs: unknown[]; events: AudioEvent[] } | null = null;

/**
 * Everything events depend on. Playback rewrites object positions every frame,
 * so the cache compares the animation data by reference instead of `objects`.
 */
function dependencyRefs(objects: Record<string, SceneObject>): unknown[] {
  const refs: unknown[] = [];
  for (const o of Object.values(objects)) {
    const animated = !!o.path || (o.keyframes?.length ?? 0) > 0;
    refs.push(o.id, o.keyframes, o.path, o.type === "model" ? o.strips : null, o.type === "camera" ? o.aims : null, animated ? null : o.position);
  }
  return refs;
}

/** All events between frameStart and frameEnd (sorted by frame). */
export function collectEvents(objects: Record<string, SceneObject>, frameStart: number, frameEnd: number, fps: number): AudioEvent[] {
  const key = `${frameStart}|${frameEnd}|${fps}`;
  const refs = dependencyRefs(objects);
  if (cache && cache.key === key && cache.refs.length === refs.length && cache.refs.every((r, i) => r === refs[i])) return cache.events;

  const out: AudioEvent[] = [];
  const at = (obj: SceneObject, frame: number, type: AudioEventType) => {
    const p = positionAt(obj, frame);
    out.push({ frame, type, objectId: obj.id, position: p.position, yaw: p.yaw });
  };
  for (const obj of Object.values(objects)) {
    for (const k of obj.keyframes ?? []) if (!k.fromPath) at(obj, k.frame, "keyframe");
    if (obj.path && obj.path.points.length > 1) {
      at(obj, obj.path.startFrame, "pathStart");
      at(obj, obj.path.endFrame, "pathEnd");
    }
    if (obj.type === "model") {
      for (const s of obj.strips) {
        at(obj, s.startFrame, "clipStart");
        if (HIT_CLIP.test(s.clip)) at(obj, Math.round(s.startFrame + Math.min(s.length * 0.5, (fps * 0.35) / Math.max(0.05, s.speed))), "hit");
      }
      // Footsteps: distance travelled per frame.
      if (obj.path || (obj.keyframes?.length ?? 0) > 1) {
        let prev = positionAt(obj, frameStart).position, acc = 0;
        for (let f = frameStart + 1; f <= frameEnd; f++) {
          const cur = positionAt(obj, f).position;
          const d = Math.hypot(cur[0] - prev[0], cur[2] - prev[2]), speed = d * fps;
          prev = cur;
          if (speed < 0.4 || speed > 14) { acc = Math.min(acc, 0.3); continue; }
          acc += d;
          const stride = speed > 3 ? 0.95 : 0.7;
          if (acc >= stride) {
            acc -= stride;
            out.push({ frame: f, type: "footstep", objectId: obj.id, position: [cur[0], cur[1] + 0.05, cur[2]] });
          }
        }
      }
    }
    if (obj.type === "camera") for (const a of obj.aims) at(obj, a.frame, "cameraAim");
  }
  const events = out.filter((e) => e.frame >= frameStart && e.frame <= frameEnd).sort((a, b) => a.frame - b.frame);
  cache = { key, refs, events };
  return events;
}

/** A baked clip for the same event already sits here, so the event itself stays quiet. */
export function isBaked(e: AudioEvent, clips: AudioClip[]) {
  return clips.some((c) => c.event === e.type && Math.abs(c.startFrame - e.frame) <= 2);
}
