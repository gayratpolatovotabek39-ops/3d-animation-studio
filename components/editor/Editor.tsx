"use client";

import { useEffect } from "react";
import dynamic from "next/dynamic";
import { ChizmaSahna } from "@/components/chizma/ChizmaSahna";
import { Toolbar } from "@/components/toolbar/Toolbar";
import { LibraryPanel } from "@/components/library/LibraryPanel";
import { Outliner } from "@/components/outliner/Outliner";
import { PropertiesPanel } from "@/components/properties/PropertiesPanel";
import { Timeline } from "@/components/timeline/Timeline";
import { ViewportTools } from "@/components/viewport/ViewportTools";
import { useEditorShortcuts } from "@/hooks/useEditorShortcuts";
import { useProjectPersistence } from "@/hooks/useProjectPersistence";
import { RenderDialog } from "@/components/render/RenderDialog";
import { useSelectedObject } from "@/hooks/useSelectedObject";
import { useEditorStore, type PanelId } from "@/store/editorStore";

// WebGL can only run in the browser, so the viewport is skipped during
// prerendering; the rest of the editor chrome renders on the server.
const Viewport = dynamic(() => import("@/components/viewport/Viewport"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center text-xs text-ed-muted">Loading viewport…</div>
  ),
});

function ViewportOverlay() {
  const currentFrame = useEditorStore((s) => s.currentFrame);
  const selectedName = useSelectedObject()?.name;

  return (
    <div className="pointer-events-none absolute left-3 top-2 text-[11px] leading-4 text-ed-text/80">
      <div>User Perspective</div>
      <div className="text-ed-muted">
        ({currentFrame}) Scene Collection{selectedName && <> | {selectedName}</>}
      </div>
    </div>
  );
}

const CHIZMA_HASH = "#chizma-sahna";

/** Keeps the workspace in the URL hash (#chizma-sahna), so the section can be bookmarked. */
function useWorkspaceHash() {
  useEffect(() => {
    const fromHash = () =>
      useEditorStore.getState().setWorkspace(location.hash === CHIZMA_HASH ? "chizma" : "studio");
    fromHash();
    window.addEventListener("hashchange", fromHash);
    const unsub = useEditorStore.subscribe((s, prev) => {
      if (s.workspace === prev.workspace) return;
      const hash = s.workspace === "chizma" ? CHIZMA_HASH : "";
      if (location.hash !== hash) history.replaceState(null, "", hash || location.pathname + location.search);
    });
    return () => {
      window.removeEventListener("hashchange", fromHash);
      unsub();
    };
  }, []);
}

export function Editor() {
  const panels = useEditorStore((s) => s.panels);
  const workspace = useEditorStore((s) => s.workspace);
  const chizmaLoaded = useEditorStore((s) => s.chizmaLoaded);
  useEditorShortcuts();
  useProjectPersistence();
  useWorkspaceHash();

  const studio = workspace === "studio";
  const columns = [panels.library && "240px", "minmax(0,1fr)", panels.properties && "300px"]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-ed-bg text-ed-text select-none">
      <Toolbar />
      <RenderDialog />

      {/* Mounted on first open and then only hidden, so its scene survives tab switches. */}
      {chizmaLoaded && (
        <div className={studio ? "hidden" : "flex min-h-0 flex-1"}>
          <ChizmaSahna />
        </div>
      )}

      {/* The studio viewport is unmounted while Chizma Sahna runs: two WebGL loops at once halve the frame rate. */}
      {studio && <StudioWorkspace panels={panels} columns={columns} />}
    </div>
  );
}

function StudioWorkspace({ panels, columns }: { panels: Record<PanelId, boolean>; columns: string }) {
  return (
    <>
      <div className="grid min-h-0 flex-1 gap-px bg-ed-border" style={{ gridTemplateColumns: columns }}>
        {panels.library && <LibraryPanel />}

        <main className="relative min-h-0 min-w-0 bg-ed-viewport">
          <Viewport />
          <ViewportOverlay />
          <ViewportTools />
        </main>

        {panels.properties && (
          <aside className="flex min-h-0 flex-col gap-px bg-ed-border">
            <div className="h-[38%] min-h-24 overflow-hidden">
              <Outliner />
            </div>
            <PropertiesPanel />
          </aside>
        )}
      </div>

      {panels.timeline && (
        <div className="h-44 shrink-0 border-t border-ed-border">
          <Timeline />
        </div>
      )}
    </>
  );
}
