import { viewportCamera } from "@/lib/render/exporter";
import { useAudioStore } from "@/store/audioStore";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import type { AudioClip, AudioEventType, AudioGroup, UserSound } from "@/types/audio";
import type { BarEdge } from "@/components/timeline/TimelineBar";
import { cachedBuffer, decodeAudio, dropSound, loadSound, soundInfo } from "./buffers";
import { collectEvents, isBaked } from "./events";
import { encodeWav, mixRange } from "./mixdown";

/** Audio commands used by the timeline and the Audio tab. */

const newId = (p: string) => `${p}-${crypto.randomUUID().slice(0, 8)}`;

/** First audio lane that is free over [start, end). */
export function freeTrack(start: number, end: number, ignore?: string, from = 0) {
  const clips = useAudioStore.getState().clips;
  for (let t = from; t < 64; t++) if (!clips.some((c) => c.id !== ignore && c.track === t && c.startFrame < end && c.startFrame + c.length > start)) return t;
  return 0;
}

/** Put a sound on the timeline at `frame` (default: the playhead). */
export async function addSoundClip(sound: string, frame?: number, track?: number): Promise<AudioClip | null> {
  const buf = await loadSound(sound);
  if (!buf) return null;
  const ed = useEditorStore.getState();
  const info = soundInfo(sound);
  const seconds = info.loop ? Math.max(buf.duration, info.group === "music" ? buf.duration : 10) : buf.duration;
  const startFrame = Math.max(ed.frameStart, Math.round(frame ?? ed.currentFrame));
  const length = Math.max(1, Math.round(seconds * ed.fps));
  const clip: AudioClip = {
    id: newId("snd"),
    sound,
    startFrame,
    length,
    offset: 0,
    volume: 1,
    fadeIn: info.loop ? 0.5 : 0,
    fadeOut: info.loop ? 1 : 0,
    loop: info.loop,
    source: { kind: "none" },
    track: track !== undefined && track >= 0 && isFree(track, startFrame, startFrame + length) ? track : freeTrack(startFrame, startFrame + length),
  };
  useAudioStore.getState().addClip(clip);
  if (startFrame + length > ed.frameEnd) ed.setFrameRange(ed.frameStart, startFrame + length);
  return clip;
}

function isFree(track: number, start: number, end: number) {
  return !useAudioStore.getState().clips.some((c) => c.track === track && c.startFrame < end && c.startFrame + c.length > start);
}

/**
 * Apply a timeline drag to a clip. Trimming the LEFT edge cuts the start of
 * the sound (offset grows), like trimming a clip in a video editor; without
 * loop a clip can't reach past either end of its sound.
 */
export function dragClip(clip: AudioClip, startFrame: number, length: number, edge: BarEdge) {
  const fps = useEditorStore.getState().fps;
  const buf = cachedBuffer(clip.sound);
  const patch: Partial<AudioClip> = { startFrame, length };
  if (edge === "start") {
    let offset = clip.offset + (startFrame - clip.startFrame) / fps;
    if (!clip.loop && offset < 0) {
      const earliest = clip.startFrame - Math.floor(clip.offset * fps);
      patch.startFrame = earliest;
      patch.length = clip.startFrame + clip.length - earliest;
      offset = 0;
    }
    if (clip.loop && buf) offset = ((offset % buf.duration) + buf.duration) % buf.duration;
    patch.offset = +Math.max(0, offset).toFixed(4);
  } else if (edge === "end" && !clip.loop && buf) {
    const max = Math.max(1, Math.floor((buf.duration - clip.offset) * fps));
    patch.length = Math.min(length, max);
  }
  useAudioStore.getState().updateClip(clip.id, patch);
}

const AUDIO_EXT = /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus|webm)$/i;
export const isAudioFile = (f: File) => f.type.startsWith("audio/") || AUDIO_EXT.test(f.name);

const readDataUrl = (f: File) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(f);
  });

/** Import sound files; returns the new sound ids ("user:…"). Unreadable files are skipped with a message. */
export async function importSoundFiles(files: File[]): Promise<{ ids: string[]; errors: string[] }> {
  const ids: string[] = [], errors: string[] = [];
  for (const f of files) {
    if (!isAudioFile(f)) continue;
    if (f.size > 40e6) {
      errors.push(`${f.name}: too large (max 40 MB)`);
      continue;
    }
    try {
      const buf = await decodeAudio(await f.arrayBuffer()); // check it actually decodes
      const group: AudioGroup = buf.duration > 20 ? "music" : buf.duration > 6 ? "ambience" : "sfx";
      const sound: UserSound = { id: newId("aud"), name: f.name.replace(/\.[^.]+$/, ""), group, loop: group !== "sfx", src: await readDataUrl(f) };
      useAudioStore.getState().addSound(sound);
      ids.push(`user:${sound.id}`);
      void loadSound(`user:${sound.id}`);
    } catch {
      errors.push(`${f.name}: this browser can't decode it (MP3, WAV and OGG work)`);
    }
  }
  return { ids, errors };
}

export function removeUserSound(id: string) {
  const st = useAudioStore.getState();
  st.removeSound(id);
  dropSound(`user:${id}`);
}

/**
 * Turn event sounds into real clips (tagged with their event), so each one
 * can be moved, trimmed or deleted by hand. The event then stays quiet where
 * a baked clip sits, so nothing plays twice.
 */
export async function bakeEvents(types?: AudioEventType[]): Promise<number> {
  const ed = useEditorStore.getState();
  const st = useAudioStore.getState();
  const events = collectEvents(useSceneStore.getState().objects, ed.frameStart, ed.frameEnd, ed.fps);
  let n = 0;
  for (const e of events) {
    const rule = st.rules[e.type];
    if (!rule.sound || (types && !types.includes(e.type)) || isBaked(e, useAudioStore.getState().clips)) continue;
    const buf = await loadSound(rule.sound);
    if (!buf) continue;
    const length = Math.max(1, Math.round(buf.duration * ed.fps));
    useAudioStore.getState().addClip({
      id: newId("snd"),
      sound: rule.sound,
      startFrame: e.frame,
      length,
      offset: 0,
      volume: rule.volume,
      fadeIn: 0,
      fadeOut: 0,
      loop: false,
      source: rule.spatial && e.objectId ? { kind: "object", objectId: e.objectId } : rule.spatial && e.position ? { kind: "point", point: e.position } : { kind: "none" },
      track: freeTrack(e.frame, e.frame + length, undefined, 1),
      event: e.type,
    });
    n++;
  }
  useAudioStore.getState().selectClip(null);
  return n;
}

/** Mix the whole timeline's sound to a WAV download. */
export async function exportWav() {
  const ed = useEditorStore.getState();
  const mix = await mixRange(ed.frameStart, ed.frameEnd, ed.fps, viewportCamera());
  const url = URL.createObjectURL(encodeWav(mix));
  const name = ed.projectName.replace(/[\\/:*?"<>|]+/g, "_") || "soundtrack";
  Object.assign(document.createElement("a"), { href: url, download: `${name}.wav` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return mix.duration;
}
