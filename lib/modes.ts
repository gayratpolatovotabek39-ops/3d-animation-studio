import { canEdit, enterEditMode, exitEditMode } from "@/lib/modeling/meshEditActions";
import { useChainStore } from "@/store/chainStore";
import { useMeshEditStore } from "@/store/meshEditStore";
import { useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";

/**
 * Blender's interaction modes, simplified:
 * - object: move whole objects
 * - edit:   a basic shape's vertices / edges / faces (Tab)
 * - pose:   turn a character's (or a shape's) bones, keyed on the timeline (Ctrl+Tab in Blender; here Tab on a character)
 */
export type EditorMode = "object" | "edit" | "pose";

export const MODE_LABELS: Record<EditorMode, string> = {
  object: "Obyekt rejimi",
  edit: "Tahrir rejimi (Edit)",
  pose: "Poza rejimi (Pose)",
};

export function currentMode(): EditorMode {
  if (useMeshEditStore.getState().objectId) return "edit";
  if (useChainStore.getState().mode === "pose") return "pose";
  return "object";
}

/** Which modes the active object offers. */
export function modesFor(id: string | null): EditorMode[] {
  const o = id ? useSceneStore.getState().objects[id] : null;
  if (!o) return ["object"];
  const modes: EditorMode[] = ["object"];
  if (canEdit(o.id)) modes.push("edit");
  if (o.type === "model" || (o.type === "mesh" && (o.boneChains?.length ?? 0) > 0)) modes.push("pose");
  return modes;
}

export function setMode(mode: EditorMode) {
  const id = useSelectionStore.getState().selectedId;
  if (mode !== "edit") exitEditMode();
  if (mode !== "pose" && useChainStore.getState().mode === "pose") useChainStore.getState().stop();
  if (!id) return;
  if (mode === "edit") enterEditMode(id);
  if (mode === "pose") useChainStore.getState().setMode(id, "pose");
}

/** Tab: shapes go in and out of Edit Mode, characters in and out of Pose Mode. */
export function toggleMode(): boolean {
  const mode = currentMode();
  if (mode !== "object") {
    setMode("object");
    return true;
  }
  const id = useSelectionStore.getState().selectedId;
  const modes = modesFor(id);
  if (modes.includes("edit")) setMode("edit");
  else if (modes.includes("pose")) setMode("pose");
  else return false;
  return true;
}
