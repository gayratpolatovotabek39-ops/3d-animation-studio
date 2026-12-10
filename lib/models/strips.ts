import type { ClipStrip } from "@/types/scene";

/** Frames over which a new strip fades in over the previous one. */
export const BLEND_FRAMES = 6;

export interface StripPose {
  strip: ClipStrip;
  /** Seconds into the clip. */
  time: number;
  weight: number;
  /** Loops already completed (looping strips), so root motion can keep going instead of jumping back. */
  cycle: number;
}

function stripTime(strip: ClipStrip, frame: number, fps: number, duration: number) {
  const local = Math.min(Math.max(frame - strip.startFrame, 0), strip.length);
  const t = (strip.offset ?? 0) + (local / fps) * strip.speed;
  if (duration <= 0) return { time: 0, cycle: 0 };
  if (!strip.loop) return { time: Math.min(t, duration), cycle: 0 };
  const cycle = Math.floor(t / duration);
  return { time: t - cycle * duration, cycle };
}

/**
 * Smooth loops: for the first `seam` seconds of each repeat, the pose blends
 * from where the previous loop ended into the new loop's start. Clips whose
 * last pose doesn't match their first would otherwise snap every loop.
 * Returns the poses to play (the hold pose is marked with `hold`).
 */
export function seamPoses(p: StripPose, duration: number, seam: number): (StripPose & { hold?: boolean })[] {
  if (!p.strip.loop || p.cycle < 1 || seam <= 0 || p.time >= seam) return [p];
  const s = p.time / seam;
  const w = s * s * (3 - 2 * s);
  return [
    { ...p, time: duration, cycle: p.cycle - 1, weight: p.weight * (1 - w), hold: true },
    { ...p, weight: p.weight * w },
  ];
}

/**
 * Which clip(s) play at `frame`. Outside every strip the nearest strip's
 * edge pose is held (like Blender's NLA "hold"), so characters never snap
 * back to their T-pose between strips.
 */
export function evaluateStrips(
  strips: ClipStrip[],
  frame: number,
  fps: number,
  durationOf: (clip: string) => number,
): StripPose[] {
  if (!strips.length) return [];
  const sorted = [...strips].sort((a, b) => a.startFrame - b.startFrame);
  const started = sorted.filter((s) => s.startFrame <= frame);
  const cur = started.length ? started[started.length - 1] : sorted[0];
  const pose = (s: ClipStrip, w: number): StripPose => ({ strip: s, ...stripTime(s, frame, fps, durationOf(s.clip)), weight: w });

  const prev = started.length > 1 ? started[started.length - 2] : null;
  const into = frame - cur.startFrame;
  if (prev && into >= 0 && into < BLEND_FRAMES) {
    const w = into / BLEND_FRAMES;
    return [pose(prev, 1 - w), pose(cur, w)];
  }
  return [pose(cur, 1)];
}

export function newStrip(clip: string, startFrame: number, length: number, extra: Partial<ClipStrip> = {}): ClipStrip {
  return {
    id: `strip-${crypto.randomUUID().slice(0, 8)}`,
    clip,
    startFrame: Math.round(startFrame),
    length: Math.max(1, Math.round(length)),
    loop: true,
    speed: 1,
    inPlace: false,
    ...extra,
  };
}
