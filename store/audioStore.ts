import { create } from "zustand";
import type {
  AudioClip,
  AudioEventRule,
  AudioEventType,
  AudioGroup,
  AudioMix,
  AudioProject,
  UserSound,
} from "@/types/audio";

export const AUDIO_EVENTS: AudioEventType[] = ["hit", "footstep", "keyframe", "clipStart", "pathStart", "pathEnd", "cameraAim"];

const offRule = (): AudioEventRule => ({ sound: null, volume: 1, spatial: true });

export function createDefaultAudio(): AudioProject {
  return {
    clips: [],
    sounds: [],
    rules: Object.fromEntries(AUDIO_EVENTS.map((e) => [e, offRule()])) as Record<AudioEventType, AudioEventRule>,
    mix: {
      master: 1,
      groups: { sfx: 1, voice: 1, ambience: 0.8, music: 0.6 },
      muted: { sfx: false, voice: false, ambience: false, music: false },
      refDistance: 3,
    },
  };
}

interface AudioState extends AudioProject {
  selectedClipId: string | null;
  /** Bumped when a clip is picked on the timeline, so the Properties panel can show the Audio tab. */
  focusTick: number;
  selectClip: (id: string | null) => void;
  addClip: (clip: AudioClip) => void;
  updateClip: (id: string, patch: Partial<AudioClip>) => void;
  removeClip: (id: string) => void;
  addSound: (sound: UserSound) => void;
  removeSound: (id: string) => void;
  setRule: (event: AudioEventType, patch: Partial<AudioEventRule>) => void;
  setMix: (patch: Partial<Omit<AudioMix, "groups" | "muted">>) => void;
  setGroup: (group: AudioGroup, volume: number) => void;
  setMuted: (group: AudioGroup, muted: boolean) => void;
  /** Replace everything (project open / new). */
  loadAudio: (data: Partial<AudioProject> | undefined) => void;
}

export const useAudioStore = create<AudioState>()((set) => ({
  ...createDefaultAudio(),
  selectedClipId: null,
  focusTick: 0,

  selectClip: (selectedClipId) => set((s) => ({ selectedClipId, focusTick: selectedClipId ? s.focusTick + 1 : s.focusTick })),
  addClip: (clip) => set((s) => ({ clips: [...s.clips, clip], selectedClipId: clip.id })),
  updateClip: (id, patch) => set((s) => ({ clips: s.clips.map((c) => (c.id === id ? { ...c, ...patch } : c)) })),
  removeClip: (id) =>
    set((s) => ({ clips: s.clips.filter((c) => c.id !== id), selectedClipId: s.selectedClipId === id ? null : s.selectedClipId })),
  addSound: (sound) => set((s) => ({ sounds: [...s.sounds, sound] })),
  removeSound: (id) => set((s) => ({ sounds: s.sounds.filter((x) => x.id !== id) })),
  setRule: (event, patch) => set((s) => ({ rules: { ...s.rules, [event]: { ...s.rules[event], ...patch } } })),
  setMix: (patch) => set((s) => ({ mix: { ...s.mix, ...patch } })),
  setGroup: (group, volume) => set((s) => ({ mix: { ...s.mix, groups: { ...s.mix.groups, [group]: volume } } })),
  setMuted: (group, muted) => set((s) => ({ mix: { ...s.mix, muted: { ...s.mix.muted, [group]: muted } } })),
  loadAudio: (data) => {
    const def = createDefaultAudio();
    set({
      clips: data?.clips ?? [],
      sounds: data?.sounds ?? [],
      rules: { ...def.rules, ...(data?.rules ?? {}) },
      mix: {
        ...def.mix,
        ...(data?.mix ?? {}),
        groups: { ...def.mix.groups, ...(data?.mix?.groups ?? {}) },
        muted: { ...def.mix.muted, ...(data?.mix?.muted ?? {}) },
      },
      selectedClipId: null,
    });
  },
}));

/** The serializable part of the store (for project files). */
export function audioSnapshot(): AudioProject {
  const { clips, sounds, rules, mix } = useAudioStore.getState();
  return { clips, sounds, rules, mix };
}
