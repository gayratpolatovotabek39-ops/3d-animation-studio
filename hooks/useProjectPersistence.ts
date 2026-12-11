"use client";

import { useEffect } from "react";
import { autosave, loadAutosave, newProject, openProjectData, openProjectFile, pruneUnusedModels, saveProject } from "@/lib/project";
import { useAssetStore } from "@/store/assetStore";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";

const AUTOSAVE_DELAY = 1500;

export function reportProjectError(err: unknown) {
  window.alert(err instanceof Error ? err.message : "Something went wrong with the project file.");
}

/** Menu/shortcut commands, shared by the File menu. */
export const projectCommands = {
  newProject: () => {
    if (window.confirm("Start a new project? Unsaved changes will be lost.")) newProject();
  },
  open: () => openProjectFile().catch(reportProjectError),
  save: () => saveProject().catch(reportProjectError),
  saveAs: () => saveProject(true).catch(reportProjectError),
};

/**
 * Restores the last session on startup, autosaves to the browser after each
 * change (debounced, not while playing), and handles Ctrl+N/O/S.
 */
export function useProjectPersistence() {
  useEffect(() => {
    let ready = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    loadAutosave()
      .then(async (p) => {
        if (p) {
          await openProjectData(p);
          await autosave(); // old autosaves held models as data URLs: store the lighter form now
        }
        // Only after a good restore: drop stored model files nothing uses any more.
        pruneUnusedModels().catch(() => {});
      })
      .catch(() => {}) // a broken autosave just means starting fresh
      .finally(() => (ready = true));

    const schedule = () => {
      if (!ready) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (useEditorStore.getState().playing) return schedule(); // wait until playback stops
        autosave().catch(() => {});
      }, AUTOSAVE_DELAY);
    };
    const unsubs = [
      useSceneStore.subscribe(schedule),
      useAssetStore.subscribe(schedule),
      useEditorStore.subscribe((s, prev) => {
        if (s.frameStart !== prev.frameStart || s.frameEnd !== prev.frameEnd || s.projectName !== prev.projectName) schedule();
      }),
    ];

    const onKey = (e: KeyboardEvent) => {
      if (e.code === "F12") {
        e.preventDefault(); // F12 = Render Image, Ctrl+F12 = Render Animation (like Blender)
        useEditorStore.getState().setRenderDialog(e.ctrlKey ? "animation" : "image");
        return;
      }
      if (!(e.ctrlKey || e.metaKey)) return;
      const cmd =
        e.code === "KeyS" ? (e.shiftKey ? projectCommands.saveAs : projectCommands.save)
        : e.code === "KeyO" ? projectCommands.open
        : e.code === "KeyN" && e.altKey ? projectCommands.newProject // Ctrl+N alone opens a browser window
        : null;
      if (!cmd) return;
      e.preventDefault();
      cmd();
    };
    window.addEventListener("keydown", onKey);

    return () => {
      clearTimeout(timer);
      unsubs.forEach((u) => u());
      window.removeEventListener("keydown", onKey);
    };
  }, []);
}
