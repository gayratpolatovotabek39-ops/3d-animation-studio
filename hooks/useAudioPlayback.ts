"use client";

import { useEffect } from "react";
import { startLiveAudio } from "@/lib/audio/engine";
import { useAudioStore } from "@/store/audioStore";
import { useSelectionStore } from "@/store/selectionStore";

function isTypingTarget(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
}

/**
 * Plays the timeline's sound in sync with the playhead, and lets Delete / X
 * remove the selected sound clip (before the object shortcuts see the key).
 */
export function useAudioPlayback() {
  useEffect(() => {
    const stop = startLiveAudio();
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      const st = useAudioStore.getState();
      if (e.code === "Escape" && st.selectedClipId) st.selectClip(null);
      if ((e.code === "Delete" || e.code === "KeyX") && st.selectedClipId) {
        e.preventDefault();
        e.stopImmediatePropagation();
        st.removeClip(st.selectedClipId);
      }
    };
    window.addEventListener("keydown", onKey, true);
    // Selecting an object in the scene hands the keyboard back to objects.
    const unsub = useSelectionStore.subscribe((s, prev) => {
      if (s.selectedId && s.selectedId !== prev.selectedId) useAudioStore.getState().selectClip(null);
    });
    return () => {
      stop();
      unsub();
      window.removeEventListener("keydown", onKey, true);
    };
  }, []);
}
