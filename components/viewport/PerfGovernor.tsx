"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useEditorStore } from "@/store/editorStore";
import { useSelectionStore } from "@/store/selectionStore";

/**
 * Keeps the viewport smooth on modest GPUs (laptop integrated graphics):
 * - While something moves (camera orbit, playback, dragging an object) the
 *   canvas drops to a lower resolution (AdaptiveDpr + regress); it goes back to
 *   full sharpness as soon as the movement stops.
 * - While only the camera moves, shadow maps are not redrawn: the lights and
 *   objects stand still, so the shadows are the same (one shadow pass per
 *   shadow-casting light per frame is often the biggest cost).
 * Renders and exports set their own resolution and are not affected.
 */
export function PerfGovernor() {
  const controls = useThree((s) => s.controls) as unknown as EventTarget & { addEventListener?: (t: string, f: () => void) => void; removeEventListener?: (t: string, f: () => void) => void } | null;
  const orbiting = useRef(false);

  useEffect(() => {
    if (!controls?.addEventListener) return;
    const start = () => (orbiting.current = true);
    const end = () => (orbiting.current = false);
    controls.addEventListener("start", start);
    controls.addEventListener("end", end);
    return () => {
      controls.removeEventListener?.("start", start);
      controls.removeEventListener?.("end", end);
    };
  }, [controls]);

  useFrame((state) => {
    const shadows = state.gl.shadowMap;
    const { playing, renderDialog } = useEditorStore.getState();
    const transforming = useSelectionStore.getState().isTransforming;
    if (renderDialog) {
      shadows.autoUpdate = true;
      return;
    }
    if (orbiting.current || playing || transforming) state.performance.regress();
    // Camera-only movement: the shadows are unchanged.
    shadows.autoUpdate = !(orbiting.current && !playing && !transforming);
  });
  return null;
}
