import { create } from "zustand";
import { mirrorOf, type JointId, type RigJoints } from "@/lib/animation/autoRig";
import type { Vec3 } from "@/types/scene";

/**
 * Bone setup (Suyak o'rnatish) in progress: the model being rigged and its
 * joints while they are dragged. Saved into the model asset on "Apply".
 */
interface RigState {
  objectId: string | null;
  joints: RigJoints | null;
  selected: JointId | null;
  /** Moving a left joint moves the right one too (mirrored), and back. */
  symmetric: boolean;
  /** After a joint is dragged it drops into the middle of the body's thickness (Blender-like snapping). */
  snapInside: boolean;
  /** Set by the viewport markers: put the selected joint in the middle of the body. */
  centerSelected: (() => void) | null;
  /** 🦴 Bone studio (full-screen, Blender-like) open for this scene object. */
  studio: string | null;
  openStudio: (objectId: string | null) => void;
  start: (objectId: string, joints: RigJoints) => void;
  setJoints: (joints: RigJoints) => void;
  setJoint: (id: JointId, p: Vec3) => void;
  select: (id: JointId | null) => void;
  setSymmetric: (on: boolean) => void;
  setSnapInside: (on: boolean) => void;
  setCenterFn: (fn: (() => void) | null) => void;
  stop: () => void;
}

export const useRigStore = create<RigState>((set) => ({
  objectId: null,
  joints: null,
  selected: null,
  symmetric: true,
  snapInside: true,
  centerSelected: null,
  studio: null,
  openStudio: (studio) => set({ studio }),
  start: (objectId, joints) => set({ objectId, joints, selected: null }),
  setJoints: (joints) => set({ joints }),
  setJoint: (id, p) =>
    set((s) => {
      if (!s.joints) return {};
      const joints = { ...s.joints, [id]: p };
      const other = mirrorOf(id);
      if (s.symmetric && other !== id) joints[other] = [2 * joints.hips[0] - p[0], p[1], p[2]];
      return { joints };
    }),
  select: (selected) => set({ selected }),
  setSymmetric: (symmetric) => set({ symmetric }),
  setSnapInside: (snapInside) => set({ snapInside }),
  setCenterFn: (centerSelected) => set({ centerSelected }),
  stop: () => set({ objectId: null, joints: null, selected: null }),
}));
