import { create } from "zustand";

/**
 * Plant brush (Mo'yqalam): paint trees, grass, flowers and rocks onto the
 * ground. Click (or hold and drag) in the viewport to place `count` of them
 * scattered inside a circle of `radius` metres.
 */
export interface BrushState {
  active: boolean;
  /** An environment asset ("grass", "pine"…) or a tree model ("tree:birch"). */
  kind: string;
  count: number;
  radius: number;
  /** Random size spread (0 = all the same, 0.5 = ±50 %). */
  sizeJitter: number;
  set: (patch: Partial<Omit<BrushState, "set">>) => void;
}

export const useBrushStore = create<BrushState>((set) => ({
  active: false,
  kind: "grass",
  count: 12,
  radius: 2,
  sizeJitter: 0.3,
  set: (patch) => set(patch),
}));
