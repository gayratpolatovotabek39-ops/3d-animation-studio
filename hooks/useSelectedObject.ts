"use client";

import { useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";
import type { SceneObject } from "@/types/scene";

/** The currently selected scene object (re-renders only when it or the selection changes). */
export function useSelectedObject(): SceneObject | undefined {
  const id = useSelectionStore((s) => s.selectedId);
  return useSceneStore((s) => (id ? s.objects[id] : undefined));
}
