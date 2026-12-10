import { useSyncExternalStore } from "react";
import { useAudioStore } from "@/store/audioStore";
import type { AudioGroup } from "@/types/audio";
import { GROUP_LEVEL, librarySound } from "./library";
import { renderRecipe } from "./synth";

/**
 * Sound id → decoded AudioBuffer, generated or decoded once and cached.
 * "lib:<id>" = built-in synthesised sound, "user:<id>" = imported file.
 */

export interface SoundInfo {
  name: string;
  group: AudioGroup;
  loop: boolean;
  icon: string;
  missing?: boolean;
}

export function soundInfo(id: string): SoundInfo {
  if (id.startsWith("lib:")) {
    const hit = librarySound(id.slice(4));
    if (hit) return { name: hit.sound.name, group: hit.category.group, loop: hit.sound.recipe.loop !== 0, icon: hit.category.icon };
  } else if (id.startsWith("user:")) {
    const u = useAudioStore.getState().sounds.find((s) => s.id === id.slice(5));
    if (u) return { name: u.name, group: u.group, loop: u.loop, icon: "📁" };
  }
  return { name: "Missing sound", group: "sfx", loop: false, icon: "⚠️", missing: true };
}

const buffers = new Map<string, AudioBuffer>();
const pending = new Map<string, Promise<AudioBuffer | null>>();
/** Normalised peak envelope for waveform drawing (one value per PEAK_STEP samples). */
const peaks = new Map<string, Float32Array>();
export const PEAK_RATE = 200; // peaks per second

const listeners = new Set<() => void>();
let version = 0;
const notify = () => {
  version++;
  listeners.forEach((l) => l());
};

/** Re-render when any sound finishes loading (waveforms, durations). */
export function useSoundsVersion() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => version,
    () => 0,
  );
}

export const cachedBuffer = (id: string) => buffers.get(id) ?? null;
export const cachedPeaks = (id: string) => peaks.get(id) ?? null;

export async function decodeAudio(data: ArrayBuffer): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, 1, 48000); // decodes and resamples to 48 kHz
  return ctx.decodeAudioData(data);
}

function computePeaks(b: AudioBuffer) {
  const step = Math.max(1, Math.round(b.sampleRate / PEAK_RATE)), n = Math.ceil(b.length / step), P = new Float32Array(n);
  const A = b.getChannelData(0), B = b.getChannelData(Math.min(1, b.numberOfChannels - 1));
  let max = 0;
  for (let i = 0; i < n; i++) {
    let m = 0;
    const end = Math.min(b.length, (i + 1) * step);
    for (let j = i * step; j < end; j += 2) m = Math.max(m, Math.abs(A[j]), Math.abs(B[j]));
    P[i] = m;
    max = Math.max(max, m);
  }
  if (max > 0) for (let i = 0; i < n; i++) P[i] /= max;
  return P;
}

async function produce(id: string): Promise<AudioBuffer | null> {
  if (id.startsWith("lib:")) {
    const hit = librarySound(id.slice(4));
    return hit ? renderRecipe(hit.sound.id, hit.sound.recipe, GROUP_LEVEL[hit.category.group]) : null;
  }
  if (id.startsWith("user:")) {
    const u = useAudioStore.getState().sounds.find((s) => s.id === id.slice(5));
    if (!u) return null;
    const data = await (await fetch(u.src)).arrayBuffer(); // data URL → bytes
    return decodeAudio(data);
  }
  return null;
}

/** Get (generate / decode) a sound. Never throws; null if it can't be made. */
export function loadSound(id: string): Promise<AudioBuffer | null> {
  const have = buffers.get(id);
  if (have) return Promise.resolve(have);
  const p = pending.get(id);
  if (p) return p;
  const job = produce(id)
    .catch((err) => {
      console.warn("sound", id, err);
      return null;
    })
    .then((b) => {
      pending.delete(id);
      if (b) {
        buffers.set(id, b);
        peaks.set(id, computePeaks(b));
        notify();
      }
      return b;
    });
  pending.set(id, job);
  return job;
}

/** Forget a sound (e.g. a removed import). */
export function dropSound(id: string) {
  buffers.delete(id);
  peaks.delete(id);
  notify();
}
