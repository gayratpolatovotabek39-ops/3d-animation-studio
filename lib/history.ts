import { useSceneStore, type SceneData } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";

/**
 * Undo / redo (Ctrl+Z, Ctrl+Shift+Z / Ctrl+Y) for the scene: objects, their
 * order and the world settings.
 *
 * The scene store is immutable, so a snapshot is just three references and
 * costs nothing to keep. Every change is watched; changes that arrive close
 * together (a gizmo drag, a slider, deleting several objects) are merged into
 * one undo step, which ends when edits pause and no gizmo drag is running.
 */

const LIMIT = 100;
/** Quiet time that closes an undo step. */
const SETTLE_MS = 350;

const past: SceneData[] = [];
const future: SceneData[] = [];
let stepOpen = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let applying = false;
let started = false;
const listeners = new Set<() => void>();

const snap = (s: SceneData): SceneData => ({ objects: s.objects, order: s.order, world: s.world });
const notify = () => listeners.forEach((l) => l());

function closeStep() {
  clearTimeout(timer);
  timer = undefined;
  stepOpen = false;
}

function scheduleClose() {
  clearTimeout(timer);
  timer = setTimeout(function settle() {
    // Keep a gizmo drag in one step even when the mouse rests mid-drag.
    if (useSelectionStore.getState().isTransforming) timer = setTimeout(settle, SETTLE_MS);
    else closeStep();
  }, SETTLE_MS);
}

/** Start recording (once, on the client). */
export function initHistory() {
  if (started) return;
  started = true;
  useSceneStore.subscribe((s, prev) => {
    if (applying) return;
    if (s.objects === prev.objects && s.order === prev.order && s.world === prev.world) return;
    if (!stepOpen) {
      past.push(snap(prev));
      if (past.length > LIMIT) past.shift();
      future.length = 0;
      stepOpen = true;
      notify();
    }
    scheduleClose();
  });
}

function apply(data: SceneData) {
  applying = true;
  useSceneStore.setState(snap(data));
  applying = false;
  // Drop selected objects that no longer exist.
  const sel = useSelectionStore.getState();
  const kept = sel.selectedIds.filter((id) => data.objects[id]);
  if (kept.length !== sel.selectedIds.length) sel.selectMany(kept);
}

export function undo() {
  closeStep();
  const prev = past.pop();
  if (!prev) return;
  future.push(snap(useSceneStore.getState()));
  apply(prev);
  notify();
}

export function redo() {
  closeStep();
  const next = future.pop();
  if (!next) return;
  past.push(snap(useSceneStore.getState()));
  apply(next);
  notify();
}

/** Forget everything (a project was opened or a new one started). */
export function clearHistory() {
  closeStep();
  past.length = 0;
  future.length = 0;
  notify();
}

export const canUndo = () => past.length > 0;
export const canRedo = () => future.length > 0;

/** For UI that shows whether undo/redo is available. */
export function subscribeHistory(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
