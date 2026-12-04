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
import { useEditorStore } from "@/store/editorStore";
import { useSelectionStore } from "@/store/selectionStore";

/** Input types that are not text: shortcuts still work while they have focus. */
const NON_TEXT_INPUTS = new Set(["range", "checkbox", "radio", "button", "color", "file", "submit", "reset"]);

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.tagName === "TEXTAREA" || target.tagName === "SELECT") return true;
  return target instanceof HTMLInputElement && !NON_TEXT_INPUTS.has(target.type);
}

/** True when the user has text highlighted on the page (let the browser copy it). */
const hasTextSelection = () => (window.getSelection()?.toString().length ?? 0) > 0;

/**
 * Blender-style global shortcuts. Uses KeyboardEvent.code so they work on
 * any keyboard layout (e.g. Cyrillic).
 *   G / R / S          → move / rotate / scale tool
 *   X / Delete         → delete selected
 *   Shift+D            → duplicate selected
 *   Ctrl+C / V / X     → copy / paste / cut objects
 *   Ctrl+Z             → undo;  Ctrl+Shift+Z or Ctrl+Y → redo
 *   Esc                → deselect
 *   Ctrl+A             → select all (Q + left-drag in the viewport = box select)
 */
export function useEditorShortcuts() {
  useEffect(() => {
    initHistory();
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const sel = useSelectionStore.getState();
      const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey;

      // Undo / redo may auto-repeat when held, like in Blender.
      if (ctrl && (e.code === "KeyZ" || e.code === "KeyY")) {
        e.preventDefault();
        if (sel.isTransforming) return; // finish the drag first
        if (e.code === "KeyY" || e.shiftKey) redo();
        else undo();
        return;
      }
      // Animation keys (arrows may auto-repeat to scrub).
      if (!e.ctrlKey && !e.metaKey) {
        const ed = useEditorStore.getState();
        if (e.code === "ArrowLeft" || e.code === "ArrowRight") {
          e.preventDefault();
          ed.setFrame(ed.currentFrame + (e.code === "ArrowRight" ? 1 : -1) * (e.shiftKey ? 10 : 1));
          return;
        }
        if (e.code === "KeyI" && !e.repeat) {
          e.preventDefault();
          if (e.altKey) deleteKeyframe();
          else insertKeyframeSelected();
          return;
        }
      }
      if (e.repeat) return;
      if (ctrl && !e.shiftKey) {
        switch (e.code) {
          case "KeyA":
            e.preventDefault(); // not the browser's "select all text"
            selectAll();
            return;
          case "KeyC":
            if (hasTextSelection()) return;
            if (copySelected()) e.preventDefault();
            return;
          case "KeyX":
            if (hasTextSelection() || sel.isTransforming) return;
            e.preventDefault();
            cutSelected();
            return;
          case "KeyV":
            if (sel.isTransforming) return;
            e.preventDefault();
            pasteClipboard();
            return;
        }
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return; // Ctrl+S etc. are handled elsewhere

      if (sel.isTransforming) return;

      switch (e.code) {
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
          deleteSelected();
          break;
        case "KeyD":
          if (!e.shiftKey) return;
          duplicateSelected();
          break;
        case "Escape":
          sel.select(null);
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
        if (copySelected()) e.preventDefault();
        return;
      }
      e.preventDefault();
      if (e.type === "cut") cutSelected();
      else pasteClipboard();
    };

    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("copy", onClipboard);
    document.addEventListener("cut", onClipboard);
    document.addEventListener("paste", onClipboard);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("copy", onClipboard);
      document.removeEventListener("cut", onClipboard);
      document.removeEventListener("paste", onClipboard);
    };
  }, []);
}
