import { create } from "zustand";
import { EMPTY_SELECTION, type MeshSelection, type SelectMode } from "@/lib/modeling/editMesh";
import type { EditMesh } from "@/types/scene";

/** Operators whose numbers can be changed afterwards (Blender: Adjust Last Operation, F9). */
export type MeshOpName = "extrude" | "inset" | "loopcut" | "subdivide" | "smooth" | "mergeDist";

export interface LastOp {
  op: MeshOpName;
  params: Record<string, number | boolean>;
  /** The mesh and selection before it ran (it is run again from here). */
  before: EditMesh;
  beforeSel: MeshSelection;
  /** Loop cut: the edge it started from. */
  edge?: [number, number];
}

/**
 * ✏️ Edit Mode (Blender: Tab on a mesh): which object is edited, the select
 * mode (1 vertex, 2 edge, 3 face), what is selected, the active tool and the
 * last operation. The mesh itself lives in the scene (undoable, saved).
 */
interface MeshEditState {
  objectId: string | null;
  selectMode: SelectMode;
  sel: MeshSelection;
  /** Loop cut tool waiting for a click (Ctrl+R). */
  tool: "loopcut" | null;
  /** Number of loop cuts (wheel or + / − while the tool is on). */
  cuts: number;
  /** Proportional editing (O): moving drags neighbours along with a soft falloff. */
  proportional: boolean;
  /** Its radius in the shape's own units. */
  radius: number;
  /** See-through (Alt+Z): pick and show vertices behind the front faces too. */
  xray: boolean;
  last: LastOp | null;
  enter: (objectId: string) => void;
  exit: () => void;
  setSelectMode: (mode: SelectMode) => void;
  setSel: (sel: MeshSelection) => void;
  setTool: (tool: "loopcut" | null) => void;
  setCuts: (cuts: number) => void;
  setProportional: (on: boolean) => void;
  setRadius: (r: number) => void;
  setXray: (on: boolean) => void;
  setLast: (last: LastOp | null) => void;
}

export const useMeshEditStore = create<MeshEditState>((set) => ({
  objectId: null,
  selectMode: "vert",
  sel: EMPTY_SELECTION,
  tool: null,
  cuts: 1,
  proportional: false,
  radius: 0.5,
  xray: false,
  last: null,
  enter: (objectId) => set({ objectId, sel: EMPTY_SELECTION, tool: null, last: null }),
  exit: () => set({ objectId: null, sel: EMPTY_SELECTION, tool: null, last: null }),
  setSelectMode: (selectMode) => set({ selectMode }),
  setSel: (sel) => set({ sel }),
  setTool: (tool) => set({ tool }),
  setCuts: (cuts) => set({ cuts: Math.max(1, Math.min(32, Math.round(cuts))) }),
  setProportional: (proportional) => set({ proportional }),
  setRadius: (radius) => set({ radius: Math.max(0.01, radius) }),
  setXray: (xray) => set({ xray }),
  setLast: (last) => set({ last }),
}));

/** Is this object in Edit Mode? */
export const useInEditMode = (id: string) => useMeshEditStore((s) => s.objectId === id);
