import type { ThreeEvent } from "@react-three/fiber";
import { useSelectionStore } from "@/store/selectionStore";

/** Click-to-select handler shared by every viewport object. Shift+click adds/removes (Blender). */
export function useSelectOnClick(id: string, visible: boolean) {
  return (e: ThreeEvent<MouseEvent>) => {
    if (!visible) return; // hidden objects aren't clickable
    e.stopPropagation(); // only the nearest object gets the click
    const sel = useSelectionStore.getState();
    if (e.delta > 2 || sel.isTransforming) return; // was an orbit/gizmo drag
    if (e.nativeEvent.shiftKey) sel.toggle(id);
    else sel.select(id);
  };
}
