"use client";

import dynamic from "next/dynamic";
import { Toolbar } from "@/components/toolbar/Toolbar";
import { LibraryPanel } from "@/components/library/LibraryPanel";
import { Outliner } from "@/components/outliner/Outliner";
import { PropertiesPanel } from "@/components/properties/PropertiesPanel";
import { Timeline } from "@/components/timeline/Timeline";
import { ViewportTools } from "@/components/viewport/ViewportTools";
import { NodeEditor } from "@/components/nodes/NodeEditor";
import { useEditorShortcuts } from "@/hooks/useEditorShortcuts";
import { useProjectPersistence } from "@/hooks/useProjectPersistence";
import { useAudioPlayback } from "@/hooks/useAudioPlayback";
import { RenderDialog } from "@/components/render/RenderDialog";
import { RigStudio } from "@/components/rig/RigStudio";
import { useSelectedObject } from "@/hooks/useSelectedObject";
import { useSelectionStore } from "@/store/selectionStore";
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
  const count = useSelectionStore((s) => s.selectedIds.length);

  return (
    <div className="pointer-events-none absolute left-3 top-2 text-[11px] leading-4 text-ed-text/80">
      <div>User Perspective</div>
      <div className="text-ed-muted">
        ({currentFrame}) Scene Collection{selectedName && <> | {selectedName}</>}
        {count > 1 && <> ({count} selected)</>}
      </div>
    </div>
  );
}

export function Editor() {
  const panels = useEditorStore((s) => s.panels);
  useEditorShortcuts();
  useProjectPersistence();
  useAudioPlayback();

  const columns = [panels.library && "240px", "minmax(0,1fr)", panels.properties && "300px"]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-ed-bg text-ed-text select-none">
      <Toolbar />
      <RenderDialog />
      <RigStudio />

      <StudioWorkspace panels={panels} columns={columns} />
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
          {panels.nodes && <NodeEditor />}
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
        <div className="h-56 shrink-0 border-t border-ed-border">
          <Timeline />
        </div>
      )}
    </>
  );
}
