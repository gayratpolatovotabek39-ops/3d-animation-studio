import { create } from "zustand";

export type TransformMode = "translate" | "rotate" | "scale";

interface SelectionState {
  selectedId: string | null;
  transformMode: TransformMode;
  /** True while the user is dragging the transform gizmo. */
  isTransforming: boolean;
  select: (id: string | null) => void;
  setTransformMode: (mode: TransformMode) => void;
  setTransforming: (value: boolean) => void;
}

export const useSelectionStore = create<SelectionState>()((set) => ({
  selectedId: null,
  transformMode: "translate",
  isTransforming: false,
  select: (id) => set({ selectedId: id }),
  setTransformMode: (mode) => set({ transformMode: mode }),
  setTransforming: (value) => set({ isTransforming: value }),
}));
