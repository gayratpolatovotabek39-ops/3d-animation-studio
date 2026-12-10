import { create } from "zustand";
import { hostChains, saveHostChains } from "@/lib/animation/boneKeys";
import { useSceneStore } from "@/store/sceneStore";
import type { BoneChain, Vec3 } from "@/types/scene";

/**
 * Hand-placed bones (wings, tails, or any bones on any object):
 * - draw: clicks on the object add joints to a chain, one after another;
 *   every joint is saved at once (the chain is marked `editing` until done);
 * - edit: drag the joints of the finished chains (saved on every release);
 * - pose: pick a bone and turn it; the turn is keyed at the current frame.
 */
export type BoneMode = "draw" | "edit" | "pose";

interface ChainState {
  objectId: string | null;
  mode: BoneMode | null;
  /** Chain being drawn. */
  draft: BoneChain | null;
  /** Joint picked for moving (edit mode). */
  joint: { chainId: string; index: number } | null;
  /** Bone picked for turning (pose mode). */
  bone: string | null;
  /** Put new joints in the middle of the object's thickness, not on its surface. */
  inside: boolean;
  /** Pose mode: dragging a hand / foot bends the arm / leg (IK) instead of turning the bone. */
  ik: boolean;
  setIk: (ik: boolean) => void;
  start: (objectId: string, chain: BoneChain) => void;
  addPoint: (p: Vec3) => void;
  undoPoint: () => void;
  /** Finish drawing: the chain becomes real bones. */
  finish: () => void;
  setMode: (objectId: string, mode: "edit" | "pose") => void;
  pickJoint: (joint: { chainId: string; index: number } | null) => void;
  pickBone: (bone: string | null) => void;
  setInside: (inside: boolean) => void;
  stop: () => void;
}

/** Write the draft into the object's chains (replacing its older self). */
function persist(objectId: string, chain: BoneChain) {
  const chains = hostChains(objectOf(objectId));
  saveHostChains(objectId, chains.some((c) => c.id === chain.id) ? chains.map((c) => (c.id === chain.id ? chain : c)) : [...chains, chain]);
}
const objectOf = (id: string) => useSceneStore.getState().objects[id];

export const useChainStore = create<ChainState>((set, get) => ({
  objectId: null,
  mode: null,
  draft: null,
  joint: null,
  bone: null,
  inside: true,
  ik: true,
  setIk: (ik) => set({ ik }),
  start: (objectId, chain) => {
    const draft = { ...chain, editing: true };
    set({ objectId, mode: "draw", draft, joint: null, bone: null });
    if (draft.points.length) persist(objectId, draft);
  },
  addPoint: (p) => {
    const { draft, objectId } = get();
    if (!draft || !objectId) return;
    const next = { ...draft, points: [...draft.points, p] };
    set({ draft: next });
    persist(objectId, next);
  },
  undoPoint: () => {
    const { draft, objectId } = get();
    if (!draft || !objectId) return;
    const next = { ...draft, points: draft.points.slice(0, -1) };
    set({ draft: next });
    persist(objectId, next);
  },
  finish: () => {
    const { draft, objectId } = get();
    if (draft && objectId) {
      if (draft.points.length > 1) persist(objectId, { ...draft, editing: false });
      else saveHostChains(objectId, hostChains(objectOf(objectId)).filter((c) => c.id !== draft.id));
    }
    set({ objectId: null, mode: null, draft: null, joint: null, bone: null });
  },
  setMode: (objectId, mode) => set({ objectId, mode, draft: null, joint: null, bone: null }),
  pickJoint: (joint) => set({ joint }),
  pickBone: (bone) => set({ bone }),
  setInside: (inside) => set({ inside }),
  // Leaving the drawing keeps what was placed (it was saved joint by joint).
  stop: () => {
    if (get().mode === "draw") return get().finish();
    set({ objectId: null, mode: null, draft: null, joint: null, bone: null });
  },
}));
