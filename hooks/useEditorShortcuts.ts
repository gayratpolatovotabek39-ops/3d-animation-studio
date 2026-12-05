"use client";

import { useEffect } from "react";
import {
  copySelected,
  cutSelected,
  deleteKeyframe,
  deleteSelected,
  duplicateSelected,
  insertKeyframeSelected,
  pasteClipboard,
  selectAll,
} from "@/lib/editorActions";
import { initHistory, redo, undo } from "@/lib/history";
import { toggleMode } from "@/lib/modes";
import { copyTimeline, cutTimeline, deleteTimeline, hasTimelineClipboard, pasteTimeline, timelineHasFocus } from "@/lib/timelineEdit";
import { useTimelineStore } from "@/store/timelineStore";
import { useEditorStore } from "@/store/editorStore";
import { useSelectionStore } from "@/store/selectionStore";

/** Input types that are not text: shortcuts still work while they have focus. */
const NON_TEXT_INPUTS = new Set(["range", "checkbox", "radio", "button", "color", "file", "submit", "reset"]);

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.tagName === "TEXTAREA" || target.tagName === "SELECT") return true;
  return target instanceof HTMLInputElement && !NON_TEXT_INPUTS.has(target.type);
}

/** Where the last mouse press happened (the viewport, the timeline, a panel…). */
let lastDown: Element | null = null;
/** The last press was in the 3D viewport, the timeline or the outliner: Ctrl+C / V are for the scene. */
const editorArea = () => !!lastDown?.closest("canvas, [data-timeline], [data-outliner]");

/**
 * True when the user has text highlighted on the page (let the browser copy it).
 * Text left highlighted by a stray double-click doesn't count once the viewport
 * or the timeline was clicked again.
 */
const hasTextSelection = () => {
  const sel = window.getSelection();
  if (!sel || !sel.toString().length) return false;
  if (editorArea()) {
    sel.removeAllRanges();
    return false;
  }
  return true;
};

/** What Ctrl+C took last, so Ctrl+V pastes that (objects or timeline items). */
let lastCopy: "objects" | "timeline" = "objects";

function copyAny(): number {
  if (timelineHasFocus()) {
    const n = copyTimeline();
    if (n) lastCopy = "timeline";
    return n;
  }
  const n = copySelected();
  if (n) lastCopy = "objects";
  return n;
}

function pasteAny() {
  if (lastCopy === "timeline" && hasTimelineClipboard()) pasteTimeline();
  else pasteClipboard();
}

function cutAny() {
  if (timelineHasFocus()) {
    if (cutTimeline()) lastCopy = "timeline";
    return;
  }
  lastCopy = "objects";
  cutSelected();
}

/**
 * Blender-style global shortcuts. Uses KeyboardEvent.code so they work on
 * any keyboard layout (e.g. Cyrillic).
 *   G / R / S          → move / rotate / scale tool
 *   X / Delete         → delete selected
 *   Shift+D            → duplicate selected
 *   Ctrl+C / V / X     → copy / paste / cut objects (or the keys / strips / path picked on the timeline)
 *   Ctrl+Z             → undo;  Ctrl+Shift+Z or Ctrl+Y → redo
 *   Esc                → deselect
 *   Ctrl+A             → select all (Q + left-drag in the viewport = box select)
 *   Tab                → Edit Mode (shapes) / Pose Mode (characters) and back
 */
export function useEditorShortcuts() {
  useEffect(() => {
    initHistory();
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      // Some keyboards and tools send no physical key code: fall back to the letter itself.
      const code = e.code || (e.key.length === 1 && /[a-z]/i.test(e.key) ? `Key${e.key.toUpperCase()}` : e.key);
      const sel = useSelectionStore.getState();
      const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey;

      // Undo / redo may auto-repeat when held, like in Blender.
      if (ctrl && (code === "KeyZ" || code === "KeyY")) {
        e.preventDefault();
        if (sel.isTransforming) return; // finish the drag first
        if (code === "KeyY" || e.shiftKey) redo();
        else undo();
        return;
      }
      // Animation keys (arrows may auto-repeat to scrub).
      if (!e.ctrlKey && !e.metaKey) {
        const ed = useEditorStore.getState();
        if (code === "ArrowLeft" || code === "ArrowRight") {
          e.preventDefault();
          ed.setFrame(ed.currentFrame + (code === "ArrowRight" ? 1 : -1) * (e.shiftKey ? 10 : 1));
          return;
        }
        if (code === "KeyI" && !e.repeat) {
          e.preventDefault();
          if (e.altKey) deleteKeyframe();
          else insertKeyframeSelected();
          return;
        }
      }
      if (e.repeat) return;
      if (ctrl && !e.shiftKey) {
        switch (code) {
          case "KeyA":
            e.preventDefault(); // not the browser's "select all text"
            selectAll();
            return;
          case "KeyC":
            if (hasTextSelection()) return;
            if (copyAny()) e.preventDefault();
            return;
          case "KeyX":
            if (hasTextSelection() || sel.isTransforming) return;
            e.preventDefault();
            cutAny();
            return;
          case "KeyV":
            if (sel.isTransforming) return;
            e.preventDefault();
            pasteAny();
            return;
        }
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return; // Ctrl+S etc. are handled elsewhere

      if (sel.isTransforming) return;

      if (code === "Tab" && !e.shiftKey) {
        if (toggleMode()) e.preventDefault();
        return;
      }

      switch (code) {
        case "KeyG":
          sel.setTransformMode("translate");
          break;
        case "KeyR":
          sel.setTransformMode("rotate");
          break;
        case "KeyS":
          sel.setTransformMode("scale");
          break;
        case "KeyX":
        case "Delete":
          // Picked keys / strips / path on the timeline go first.
          if (!(timelineHasFocus() && deleteTimeline())) deleteSelected();
          break;
        case "KeyD":
          if (!e.shiftKey) return;
          duplicateSelected();
          break;
        case "Escape":
          if (timelineHasFocus()) useTimelineStore.getState().clear();
          else sel.select(null);
          break;
        case "Numpad0": {
          // Look through the render camera (like Blender).
          const ed = useEditorStore.getState();
          ed.setLookThrough(!ed.lookThrough);
          break;
        }
        case "Space": {
          e.preventDefault(); // don't also "click" a focused button
          const ed = useEditorStore.getState();
          ed.setPlaying(!ed.playing);
          break;
        }
        default:
          return;
      }
      e.preventDefault();
    };

    // Some hosts (desktop app shells, menus) turn Ctrl+C/V/X into clipboard
    // commands without a key event; catch those too. When the keydown above
    // handled the key, it prevented the default, so these don't fire twice.
    const onClipboard = (e: ClipboardEvent) => {
      if (isTypingTarget(e.target) || hasTextSelection()) return;
      if (useSelectionStore.getState().isTransforming) return;
      if (e.type === "copy") {
        if (copyAny()) e.preventDefault();
        return;
      }
      e.preventDefault();
      if (e.type === "cut") cutAny();
      else pasteAny();
    };

    // Remember where the mouse was pressed; a press outside the timeline gives the keys back to the scene.
    const onDown = (e: PointerEvent) => {
      lastDown = e.target instanceof Element ? e.target : null;
      if (!lastDown?.closest("[data-timeline]")) useTimelineStore.getState().setActive(false);
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("copy", onClipboard);
    document.addEventListener("cut", onClipboard);
    document.addEventListener("paste", onClipboard);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("copy", onClipboard);
      document.removeEventListener("cut", onClipboard);
      document.removeEventListener("paste", onClipboard);
    };
  }, []);
}
