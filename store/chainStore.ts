import { create } from "zustand";
import type { BoneChain, Vec3 } from "@/types/scene";

/**
 * Drawing a bone chain (wing, tail…) on a model: clicks on the model add
 * joints to the draft; "Finish" saves it into the model asset.
 */
interface ChainState {
  objectId: string | null;
  draft: BoneChain | null;
  start: (objectId: string, chain: BoneChain) => void;
  addPoint: (p: Vec3) => void;
  undoPoint: () => void;
  stop: () => void;
}

export const useChainStore = create<ChainState>((set) => ({
  objectId: null,
  draft: null,
  start: (objectId, chain) => set({ objectId, draft: chain }),
  addPoint: (p) => set((s) => (s.draft ? { draft: { ...s.draft, points: [...s.draft.points, p] } } : {})),
  undoPoint: () => set((s) => (s.draft ? { draft: { ...s.draft, points: s.draft.points.slice(0, -1) } } : {})),
  stop: () => set({ objectId: null, draft: null }),
}));
