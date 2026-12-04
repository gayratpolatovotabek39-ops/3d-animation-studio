"use client";

import { useEffect } from "react";
import {
  deleteKeyframe,
  deleteSelected,
  duplicateSelected,
  insertKeyframeSelected,
  selectAll,
} from "@/lib/editorActions";
import { useEditorStore } from "@/store/editorStore";
import { useSelectionStore } from "@/store/selectionStore";

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/**
 * Blender-style global shortcuts. Uses KeyboardEvent.code so they work on
 * any keyboard layout (e.g. Cyrillic).
 *   G / R / S  → move / rotate / scale tool
 *   X / Delete → delete selected
 *   Shift+D    → duplicate selected
 *   Esc        → deselect
 *   Ctrl+A     → select all (Q + left-drag in the viewport = box select)
 */
export function useEditorShortcuts() {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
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
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.code === "KeyA") {
        e.preventDefault(); // not the browser's "select all text"
        selectAll();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return; // leave Ctrl+S etc. for later

      const sel = useSelectionStore.getState();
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

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
