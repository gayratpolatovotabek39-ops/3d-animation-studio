import { Object3D, type Camera } from "three";
import { useAudioStore } from "@/store/audioStore";
import { useSceneStore } from "@/store/sceneStore";
import type { AudioGroup } from "@/types/audio";
import { loadSound, soundInfo } from "./buffers";
import { collectEvents, isBaked } from "./events";
import { limiter, playSegment } from "./graph";
import { sourcePoint, spatialGainPan } from "./spatial";

/**
 * Offline mix of the timeline's audio (clips + event sounds) for a frame
 * range — used for the rendered video's soundtrack and for "Export WAV".
 *
 * 3D sounds: during a video render the exporter calls `SpatialRecorder.sample`
 * once per rendered frame (objects and camera are exactly where the picture
 * shows them), and the mix follows those values. Without a recording (WAV
 * export) the current camera and positions are used.
 */

export const SAMPLE_RATE = 48000;
const GROUPS: AudioGroup[] = ["sfx", "voice", "ambience", "music"];

/** Per-frame [gain, pan] of every 3D clip, captured while rendering. */
export class SpatialRecorder {
  readonly tracks = new Map<string, { frame: number; g: number; p: number }[]>();
  /** Listener pose per frame (for event sounds). */
  readonly listeners = new Map<number, Object3D>();

  sample(frame: number, listener: Camera) {
    const pose = new Object3D();
    listener.getWorldPosition(pose.position);
    listener.getWorldQuaternion(pose.quaternion);
    pose.updateMatrixWorld();
    this.listeners.set(frame, pose);
    const { clips, mix } = useAudioStore.getState();
    const objects = useSceneStore.getState().objects;
    for (const c of clips) {
      if (c.source.kind === "none" || frame < c.startFrame - 1 || frame > c.startFrame + c.length) continue;
      const [g, p] = spatialGainPan(sourcePoint(c.source, objects), listener, mix.refDistance);
      let list = this.tracks.get(c.id);
      if (!list) this.tracks.set(c.id, (list = []));
      list.push({ frame, g, p });
    }
  }
}

/** True when the project would make any sound in this range. */
export function hasAudio(start: number, end: number, fps: number) {
  const { clips, rules } = useAudioStore.getState();
  if (clips.some((c) => !c.muted && c.startFrame < end + 1 && c.startFrame + c.length > start)) return true;
  if (!Object.values(rules).some((r) => r.sound)) return false;
  return collectEvents(useSceneStore.getState().objects, start, end, fps).some((e) => rules[e.type].sound);
}

export async function mixRange(start: number, end: number, fps: number, listener: Object3D | null, recorder?: SpatialRecorder): Promise<AudioBuffer> {
  const { clips, rules, mix } = useAudioStore.getState();
  const objects = useSceneStore.getState().objects;
  const duration = (end - start + 1) / fps;
  const ctx = new OfflineAudioContext(2, Math.max(1, Math.ceil(SAMPLE_RATE * duration)), SAMPLE_RATE);
  const master = ctx.createGain();
  master.gain.value = mix.master;
  master.connect(limiter(ctx));
  const bus = {} as Record<AudioGroup, GainNode>;
  for (const g of GROUPS) {
    bus[g] = ctx.createGain();
    bus[g].gain.value = mix.muted[g] ? 0 : mix.groups[g];
    bus[g].connect(master);
  }
  const toTime = (frame: number) => (frame - start) / fps;

  // Timeline clips.
  for (const c of clips) {
    if (c.muted) continue;
    const a = toTime(c.startFrame), len = c.length / fps;
    if (a >= duration || a + len <= 0) continue;
    const buf = await loadSound(c.sound);
    if (!buf) continue;
    const tc = Math.max(0, -a), t0 = Math.max(0, a);
    const nodes = playSegment(ctx, buf, c, tc, len, t0, bus[soundInfo(c.sound).group], Math.min(len - tc, duration - t0));
    if (!nodes) continue;
    const track = recorder?.tracks.get(c.id);
    if (track?.length) {
      nodes.spatial.gain.setValueAtTime(track[0].g, t0);
      nodes.pan.pan.setValueAtTime(track[0].p, t0);
      for (const s of track) {
        const t = toTime(s.frame);
        if (t <= t0) continue;
        nodes.spatial.gain.linearRampToValueAtTime(s.g, t);
        nodes.pan.pan.linearRampToValueAtTime(s.p, t);
      }
    } else if (c.source.kind !== "none") {
      const [g, p] = spatialGainPan(sourcePoint(c.source, objects), listener, mix.refDistance);
      nodes.spatial.gain.value = g;
      nodes.pan.pan.value = p;
    }
  }

  // Event sounds (positions come from the animation data at that frame).
  for (const e of collectEvents(objects, start, end, fps)) {
    const rule = rules[e.type];
    if (!rule.sound || isBaked(e, clips)) continue;
    const buf = await loadSound(rule.sound);
    if (!buf) continue;
    const t0 = toTime(e.frame);
    const nodes = playSegment(ctx, buf, { offset: 0, volume: rule.volume, fadeIn: 0, fadeOut: 0, loop: false }, 0, buf.duration, t0, bus[soundInfo(rule.sound).group], Math.min(buf.duration, duration - t0));
    if (!nodes) continue;
    if (rule.spatial && e.position) {
      const [g, p] = spatialGainPan({ position: e.position, yaw: e.yaw }, recorder?.listeners.get(e.frame) ?? listener, mix.refDistance);
      nodes.spatial.gain.value = g;
      nodes.pan.pan.value = p;
    }
  }

  return ctx.startRendering();
}

/** 16-bit stereo WAV file. */
export function encodeWav(b: AudioBuffer): Blob {
  const n = b.length, sr = b.sampleRate, buf = new ArrayBuffer(44 + n * 4), v = new DataView(buf);
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + n * 4, true); w(8, "WAVE"); w(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true);
  w(36, "data"); v.setUint32(40, n * 4, true);
  const L = b.getChannelData(0), R = b.getChannelData(Math.min(1, b.numberOfChannels - 1));
  let o = 44;
  for (let i = 0; i < n; i++)
    for (const x of [L[i], R[i]]) {
      const s = Math.max(-1, Math.min(1, x));
      v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      o += 2;
    }
  return new Blob([buf], { type: "audio/wav" });
}

/** Encode a mixed soundtrack to Opus chunks with WebCodecs. Null if the browser can't. */
export async function encodeOpus(b: AudioBuffer, onChunk: (c: EncodedAudioChunk, meta?: EncodedAudioChunkMetadata) => void): Promise<boolean> {
  if (typeof AudioEncoder === "undefined") return false;
  const config: AudioEncoderConfig = { codec: "opus", sampleRate: SAMPLE_RATE, numberOfChannels: 2, bitrate: 160_000 };
  if (!(await AudioEncoder.isConfigSupported(config)).supported) return false;
  let failure: unknown = null;
  const enc = new AudioEncoder({ output: onChunk, error: (e) => (failure = e) });
  enc.configure(config);
  const L = b.getChannelData(0), R = b.getChannelData(Math.min(1, b.numberOfChannels - 1)), step = 4800;
  for (let i = 0; i < b.length; i += step) {
    const k = Math.min(step, b.length - i), d = new Float32Array(k * 2);
    d.set(L.subarray(i, i + k), 0);
    d.set(R.subarray(i, i + k), k);
    const ad = new AudioData({ format: "f32-planar", sampleRate: SAMPLE_RATE, numberOfFrames: k, numberOfChannels: 2, timestamp: Math.round((i / SAMPLE_RATE) * 1e6), data: d });
    enc.encode(ad);
    ad.close();
    if (failure) break;
  }
  await enc.flush();
  enc.close();
  if (failure) throw failure instanceof Error ? failure : new Error(String(failure));
  return true;
}
