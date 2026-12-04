import { create } from "zustand";

export type TransformMode = "translate" | "rotate" | "scale";

interface SelectionState {
  /** The active object (Blender: the last one clicked): Properties panel and gizmo follow it. */
  selectedId: string | null;
  /** Every selected object, the active one included (last = active). */
  selectedIds: string[];
  transformMode: TransformMode;
  /** True while the user is dragging the transform gizmo. */
  isTransforming: boolean;
  /** Select just this object (or nothing). */
  select: (id: string | null) => void;
  /** Shift+click: add to the selection, make active; click the active one again to drop it. */
  toggle: (id: string) => void;
  /** Select several objects at once (box select, Ctrl+A). `add` keeps the current selection. */
  selectMany: (ids: string[], add?: boolean) => void;
  setTransformMode: (mode: TransformMode) => void;
  setTransforming: (value: boolean) => void;
}

export const useSelectionStore = create<SelectionState>()((set, get) => ({
  selectedId: null,
  selectedIds: [],
  transformMode: "translate",
  isTransforming: false,
  select: (id) => set({ selectedId: id, selectedIds: id ? [id] : [] }),
  toggle: (id) => {
    const { selectedId, selectedIds } = get();
    if (selectedId === id) {
      const rest = selectedIds.filter((s) => s !== id);
      set({ selectedIds: rest, selectedId: rest.at(-1) ?? null });
    } else {
      set({ selectedIds: [...selectedIds.filter((s) => s !== id), id], selectedId: id });
    }
  },
  selectMany: (ids, add = false) => {
    const { selectedId, selectedIds } = get();
    const merged = add ? [...selectedIds.filter((s) => !ids.includes(s)), ...ids] : [...ids];
    // Keep the current active object when it is still selected, so the Properties panel doesn't jump.
    const active = selectedId && merged.includes(selectedId) ? selectedId : (merged.at(-1) ?? null);
    set({ selectedIds: active ? [...merged.filter((s) => s !== active), active] : merged, selectedId: active });
  },
  setTransformMode: (mode) => set({ transformMode: mode }),
  setTransforming: (value) => set({ isTransforming: value }),
}));

/** True when the object is part of the selection (active or not). */
export const useIsSelected = (id: string) => useSelectionStore((s) => s.selectedIds.includes(id));
/** True when the object is the active one (gets the gizmo). */
export const useIsActive = (id: string) => useSelectionStore((s) => s.selectedId === id);
