import { create } from "zustand";

/**
 * Items picked on the timeline (keyframes, animation strips, the path bar)
 * of one object. While `active` (the last click was on the timeline), Ctrl+C /
 * Ctrl+V / Ctrl+X / Delete work on these items instead of on scene objects.
 */
export type TimelineItem = { kind: "key"; frame: number } | { kind: "strip"; id: string } | { kind: "path" };

interface TimelineSelectionState {
  objectId: string | null;
  keys: number[];
  strips: string[];
  path: boolean;
  active: boolean;
  /** Click: pick one item; with `add` (Shift / Ctrl) add it to or remove it from the selection. */
  pick: (objectId: string, item: TimelineItem, add?: boolean) => void;
  setSelection: (objectId: string, keys: number[], strips: string[], path: boolean) => void;
  setActive: (active: boolean) => void;
  clear: () => void;
}

const empty = { objectId: null, keys: [], strips: [], path: false, active: false };

export const useTimelineStore = create<TimelineSelectionState>((set, get) => ({
  ...empty,
  pick: (objectId, item, add = false) => {
    const s = get();
    const same = add && s.objectId === objectId;
    const keys = same ? [...s.keys] : [];
    const strips = same ? [...s.strips] : [];
    let path = same ? s.path : false;
    const toggle = <T,>(list: T[], v: T) => {
      const i = list.indexOf(v);
      if (i >= 0 && add) list.splice(i, 1);
      else if (i < 0) list.push(v);
    };
    if (item.kind === "key") toggle(keys, item.frame);
    else if (item.kind === "strip") toggle(strips, item.id);
    else path = add ? !path : true;
    set({ objectId, keys, strips, path, active: true });
  },
  setSelection: (objectId, keys, strips, path) => set({ objectId, keys, strips, path, active: true }),
  setActive: (active) => set({ active }),
  clear: () => set(empty),
}));

export const hasTimelineSelection = () => {
  const s = useTimelineStore.getState();
  return !!s.objectId && (s.keys.length > 0 || s.strips.length > 0 || s.path);
};
