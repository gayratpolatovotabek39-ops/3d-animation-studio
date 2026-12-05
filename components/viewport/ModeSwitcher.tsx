"use client";

import { useEffect } from "react";
import { Bone, Box, PenTool } from "lucide-react";
import { MODE_LABELS, modesFor, setMode, type EditorMode } from "@/lib/modes";
import { useChainStore } from "@/store/chainStore";
import { useMeshEditStore } from "@/store/meshEditStore";
import { useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";

const ICONS = { object: Box, edit: PenTool, pose: Bone };

/**
 * Blender's mode menu in the viewport header (top left): Object / Edit /
 * Pose for the active object. Tab switches too.
 */
export function ModeSwitcher() {
  const id = useSelectionStore((s) => s.selectedId);
  // Re-render when the object changes (bones added…).
  useSceneStore((s) => (id ? s.objects[id] : null));
  const editing = useMeshEditStore((s) => !!s.objectId);
  const posing = useChainStore((s) => s.mode === "pose");
  const mode: EditorMode = editing ? "edit" : posing ? "pose" : "object";
  const modes = modesFor(id);
  const exists = useSceneStore((s) => !!(id && s.objects[id]));
  const chainOwner = useChainStore((s) => s.objectId);
  // Selecting another object (or deleting this one) ends bone drawing / posing, as in Blender.
  useEffect(() => {
    if (chainOwner && (chainOwner !== id || !exists)) useChainStore.getState().stop();
  }, [chainOwner, id, exists]);
  if (!id) return null;
  return (
    <div className="absolute left-1/2 top-2 flex -translate-x-1/2 gap-0.5 rounded bg-ed-header/90 p-0.5 shadow">
      {modes.map((m) => {
        const Icon = ICONS[m];
        return (
          <button
            key={m}
            type="button"
            title={`${MODE_LABELS[m]} — Tab`}
            onClick={() => setMode(m)}
            className={`flex h-6 items-center gap-1 rounded px-2 text-[11px] ${
              mode === m ? "bg-ed-accent text-white" : "text-ed-text hover:bg-ed-hover"
            }`}
          >
            <Icon size={12} />
            {MODE_LABELS[m]}
          </button>
        );
      })}
    </div>
  );
}
