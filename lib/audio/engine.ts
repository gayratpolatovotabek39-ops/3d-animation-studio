import { viewportCamera } from "@/lib/render/exporter";
import { useAudioStore } from "@/store/audioStore";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import type { AudioClip, AudioGroup } from "@/types/audio";
import { cachedBuffer, loadSound, soundInfo } from "./buffers";
import { collectEvents, isBaked } from "./events";
import { limiter, playSegment, type SegmentNodes } from "./graph";
import { sourcePoint, spatialGainPan, type SpatialPoint } from "./spatial";

/**
 * Live audio: plays timeline clips and event sounds in sync with the editor's
 * playhead (editorStore.currentFrame), never with its own clock — if playback
 * stutters or jumps, the sound is restarted at the right place.
 */

const GROUPS: AudioGroup[] = ["sfx", "voice", "ambience", "music"];

let ctx: AudioContext | null = null;

let master: GainNode | null = null;
const buses = {} as Record<AudioGroup, GainNode>;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.connect(limiter(ctx));
    for (const g of GROUPS) {
      buses[g] = ctx.createGain();
      buses[g].connect(master);
    }
    applyMix();
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function applyMix() {
  if (!ctx || !master) return;
  const { mix } = useAudioStore.getState();
  master.gain.setTargetAtTime(mix.master, ctx.currentTime, 0.02);
  for (const g of GROUPS) buses[g].gain.setTargetAtTime(mix.muted[g] ? 0 : mix.groups[g], ctx.currentTime, 0.02);
}

const clipLen = (c: AudioClip, fps: number) => c.length / fps;
const clipSig = (c: AudioClip) => [c.sound, c.startFrame, c.length, c.offset, c.loop, c.fadeIn, c.fadeOut, c.muted].join("|");

interface Running {
  nodes: SegmentNodes;
  sig: string;
  /** Playhead frame and context time when it started. */
  f0: number;
  c0: number;
}
const running = new Map<string, Running>();

function stopClip(id: string) {
  const r = running.get(id);
  running.delete(id);
  if (r)
    try {
      r.nodes.source.stop();
    } catch {
      /* already stopped */
    }
}

export function stopAll() {
  for (const id of [...running.keys()]) stopClip(id);
}

function point(c: AudioClip): SpatialPoint | null {
  return sourcePoint(c.source, useSceneStore.getState().objects);
}

/** One step of the live player, called whenever the frame or play state changes. */
function sync(prevFrame: number) {
  const ed = useEditorStore.getState();
  const { clips, rules, mix } = useAudioStore.getState();
  if (!ed.playing) {
    stopAll();
    return;
  }
  const a = audio();
  if (!a) return;
  const frame = ed.currentFrame, fps = ed.fps, cam = viewportCamera();

  for (const id of [...running.keys()]) if (!clips.some((x) => x.id === id)) stopClip(id);
  for (const clip of clips) {
    const end = clip.startFrame + clip.length;
    const on = !clip.muted && frame >= clip.startFrame && frame < end;
    let r = running.get(clip.id);
    if (r) {
      const expected = r.f0 + (a.currentTime - r.c0) * fps;
      if (!on || r.sig !== clipSig(clip) || Math.abs(expected - frame) > fps * 0.35) {
        stopClip(clip.id);
        r = undefined;
      } else {
        const [g, p] = spatialGainPan(point(clip), cam, mix.refDistance);
        r.nodes.spatial.gain.setTargetAtTime(g, a.currentTime, 0.04);
        r.nodes.pan.pan.setTargetAtTime(p, a.currentTime, 0.04);
        r.nodes.volume.gain.setTargetAtTime(clip.volume, a.currentTime, 0.03);
      }
    }
    if (on && !r) {
      const buf = cachedBuffer(clip.sound);
      if (!buf) {
        void loadSound(clip.sound);
        continue;
      }
      const t0 = a.currentTime + 0.02, tc = (frame - clip.startFrame) / fps;
      const nodes = playSegment(a, buf, clip, tc, clipLen(clip, fps), t0, buses[soundInfo(clip.sound).group]);
      if (!nodes) continue;
      const [g, p] = spatialGainPan(point(clip), cam, mix.refDistance);
      nodes.spatial.gain.value = g;
      nodes.pan.pan.value = p;
      running.set(clip.id, { nodes, sig: clipSig(clip), f0: frame, c0: t0 });
    }
  }

  // Event sounds for the frames we just passed (only on normal forward playback).
  if (frame > prevFrame && frame - prevFrame <= fps) {
    const events = collectEvents(useSceneStore.getState().objects, ed.frameStart, ed.frameEnd, fps);
    for (const e of events) {
      if (e.frame <= prevFrame || e.frame > frame) continue;
      const rule = rules[e.type];
      if (!rule.sound || isBaked(e, clips)) continue;
      const buf = cachedBuffer(rule.sound);
      if (!buf) {
        void loadSound(rule.sound);
        continue;
      }
      const nodes = playSegment(a, buf, { offset: 0, volume: rule.volume, fadeIn: 0, fadeOut: 0, loop: false }, 0, buf.duration, a.currentTime + 0.01, buses[soundInfo(rule.sound).group]);
      if (!nodes) continue;
      const [g, p] = rule.spatial && e.position ? spatialGainPan({ position: e.position, yaw: e.yaw }, cam, mix.refDistance) : [1, 0];
      nodes.spatial.gain.value = g;
      nodes.pan.pan.value = p;
    }
  }
}

/** Load every sound the project uses, so playback starts without gaps. */
export function preloadProjectSounds() {
  const { clips, rules } = useAudioStore.getState();
  for (const c of clips) void loadSound(c.sound);
  for (const r of Object.values(rules)) if (r.sound) void loadSound(r.sound);
}

/** Starts the live player; returns a cleanup function. */
export function startLiveAudio() {
  let prev = useEditorStore.getState().currentFrame;
  const unsubs = [
    useEditorStore.subscribe((s, old) => {
      if (s.currentFrame !== old.currentFrame || s.playing !== old.playing) {
        sync(prev);
        prev = s.currentFrame;
      }
    }),
    useAudioStore.subscribe((s, old) => {
      if (s.mix !== old.mix) applyMix();
      if (s.clips !== old.clips || s.rules !== old.rules) preloadProjectSounds();
    }),
  ];
  preloadProjectSounds();
  return () => {
    unsubs.forEach((u) => u());
    stopAll();
  };
}

// ---------- preview (library ▶ and clip "Listen") ----------

let preview: { nodes: SegmentNodes; key: string } | null = null;
const previewListeners = new Set<() => void>();
export const previewKey = () => preview?.key ?? null;
export function onPreviewChange(fn: () => void) {
  previewListeners.add(fn);
  return () => void previewListeners.delete(fn);
}
const previewChanged = () => previewListeners.forEach((f) => f());

export function stopPreview() {
  if (!preview) return;
  try {
    preview.nodes.source.stop();
  } catch {
    /* ended */
  }
  preview = null;
  previewChanged();
}

/** Toggle-play a library sound, or a clip with its trim/fades/volume. */
export async function togglePreview(sound: string, clip?: AudioClip) {
  const key = clip ? `clip:${clip.id}` : sound;
  const same = preview?.key === key;
  stopPreview();
  if (same) return;
  const a = audio();
  const buf = await loadSound(sound);
  if (!a || !buf) return;
  const fps = useEditorStore.getState().fps;
  const settings = clip ?? { offset: 0, volume: 1, fadeIn: 0, fadeOut: 0, loop: false };
  const len = clip ? clipLen(clip, fps) : Math.min(buf.duration, 12);
  const nodes = playSegment(a, buf, settings, 0, len, a.currentTime + 0.02, buses[soundInfo(sound).group]);
  if (!nodes) return;
  preview = { nodes, key };
  nodes.source.onended = () => {
    if (preview?.nodes === nodes) {
      preview = null;
      previewChanged();
    }
  };
  previewChanged();
}
