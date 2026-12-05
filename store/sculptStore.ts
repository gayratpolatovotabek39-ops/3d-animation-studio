import { create } from "zustand";
import type { SculptStamp } from "@/types/scene";

/**
 * 🖌 Sculpt brush on a shape (Bo'rtirish cho'tkasi): while `objectId` is set,
 * clicking / dragging on that shape pushes its surface out (up), in (down)
 * or flattens it. Radius and strength are in the shape's own units
 * (for a 1 m cube: metres).
 */
interface SculptState {
  objectId: string | null;
  mode: SculptStamp["mode"];
  radius: number;
  strength: number;
  start: (objectId: string) => void;
  stop: () => void;
  set: (patch: Partial<Pick<SculptState, "mode" | "radius" | "strength">>) => void;
}

export const useSculptStore = create<SculptState>((set) => ({
  objectId: null,
  mode: "up",
  radius: 0.25,
  strength: 0.04,
  start: (objectId) => set({ objectId }),
  stop: () => set({ objectId: null }),
  set: (patch) => set(patch),
}));
