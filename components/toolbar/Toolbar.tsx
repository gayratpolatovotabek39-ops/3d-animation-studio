"use client";

import { useEffect, useRef, useState } from "react";
import { Box, Check, Clapperboard } from "lucide-react";
import { deleteSelected, duplicateSelected } from "@/lib/editorActions";
import { projectCommands } from "@/hooks/useProjectPersistence";
import { useEditorStore } from "@/store/editorStore";
import { useSelectionStore } from "@/store/selectionStore";

type MenuItem =
  | { type: "separator" }
  | {
      type?: "item";
      label: string;
      shortcut?: string;
      disabled?: boolean;
      checked?: boolean;
      onSelect?: () => void;
    };

interface Menu {
  label: string;
  items: MenuItem[];
}

const WORKSPACES = [
  { id: "studio", label: "Studio", Icon: Box },
  { id: "chizma", label: "Chizma Sahna", Icon: Clapperboard },
] as const;

export function Toolbar() {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const workspace = useEditorStore((s) => s.workspace);
  const setWorkspace = useEditorStore((s) => s.setWorkspace);
  const barRef = useRef<HTMLDivElement>(null);

  const panels = useEditorStore((s) => s.panels);
  const projectName = useEditorStore((s) => s.projectName);
  const showGrid = useEditorStore((s) => s.showGrid);
  const showGizmo = useEditorStore((s) => s.showGizmo);
  const togglePanel = useEditorStore((s) => s.togglePanel);
  const toggleGrid = useEditorStore((s) => s.toggleGrid);
  const toggleGizmo = useEditorStore((s) => s.toggleGizmo);
  const hasSelection = useSelectionStore((s) => s.selectedId !== null);
  const transformMode = useSelectionStore((s) => s.transformMode);
  const setTransformMode = useSelectionStore((s) => s.setTransformMode);
  const select = useSelectionStore((s) => s.select);

  // Close on outside click / Escape.
  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!barRef.current?.contains(e.target as Node)) setOpenMenu(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenMenu(null);
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [openMenu]);

  // Items marked disabled are wired up in later phases (edit, save/load, export).
  const menus: Menu[] = [
    {
      label: "File",
      items: [
        { label: "New Project", shortcut: "Ctrl+Alt+N", onSelect: projectCommands.newProject },
        { label: "Open…", shortcut: "Ctrl+O", onSelect: projectCommands.open },
        { type: "separator" },
        { label: "Save", shortcut: "Ctrl+S", onSelect: projectCommands.save },
        { label: "Save As…", shortcut: "Shift+Ctrl+S", onSelect: projectCommands.saveAs },
        { type: "separator" },
        { label: "Import Model…", onSelect: () => document.querySelector<HTMLInputElement>('input[accept=".glb,.gltf,.fbx"]')?.click() },
        { label: "Export Video…", onSelect: () => useEditorStore.getState().setRenderDialog("animation") },
      ],
    },
    {
      label: "Edit",
      items: [
        { label: "Undo", shortcut: "Ctrl+Z", disabled: true },
        { label: "Redo", shortcut: "Shift+Ctrl+Z", disabled: true },
        { type: "separator" },
        { label: "Duplicate", shortcut: "Shift+D", disabled: !hasSelection, onSelect: duplicateSelected },
        { label: "Delete", shortcut: "X", disabled: !hasSelection, onSelect: deleteSelected },
        { type: "separator" },
        { label: "Move", shortcut: "G", checked: transformMode === "translate", onSelect: () => setTransformMode("translate") },
        { label: "Rotate", shortcut: "R", checked: transformMode === "rotate", onSelect: () => setTransformMode("rotate") },
        { label: "Scale", shortcut: "S", checked: transformMode === "scale", onSelect: () => setTransformMode("scale") },
        { type: "separator" },
        { label: "Deselect", shortcut: "Esc", disabled: !hasSelection, onSelect: () => select(null) },
      ],
    },
    {
      label: "View",
      items: [
        { label: "Asset Library", checked: panels.library, onSelect: () => togglePanel("library") },
        { label: "Outliner & Properties", checked: panels.properties, onSelect: () => togglePanel("properties") },
        { label: "Timeline", checked: panels.timeline, onSelect: () => togglePanel("timeline") },
        { type: "separator" },
        { label: "Grid Floor", checked: showGrid, onSelect: toggleGrid },
        { label: "Navigation Gizmo", checked: showGizmo, onSelect: toggleGizmo },
      ],
    },
    {
      label: "Render",
      items: [
        { label: "Render Image", shortcut: "F12", onSelect: () => useEditorStore.getState().setRenderDialog("image") },
        {
          label: "Render Animation",
          shortcut: "Ctrl+F12",
          onSelect: () => useEditorStore.getState().setRenderDialog("animation"),
        },
      ],
    },
  ];

  return (
    <div
      ref={barRef}
      className="flex h-8 shrink-0 items-center gap-1 border-b border-ed-border bg-ed-header px-2 text-ed-text"
    >
      <div className="mr-2 flex items-center gap-1.5 pr-2 font-semibold text-ed-accent-bright">
        <Box size={15} />
        <span className="text-xs">Studio</span>
        <span className="ml-1 max-w-40 truncate text-[11px] text-ed-muted" title="Project name">
          — {projectName}
        </span>
      </div>

      <nav className={`flex items-center ${workspace === "studio" ? "" : "hidden"}`} role="menubar">
        {menus.map((menu) => {
          const isOpen = openMenu === menu.label;
          return (
            <div key={menu.label} className="relative">
              <button
                type="button"
                role="menuitem"
                aria-haspopup="menu"
                aria-expanded={isOpen}
                className={`rounded px-2.5 py-1 text-xs hover:bg-ed-hover ${isOpen ? "bg-ed-hover" : ""}`}
                onClick={() => setOpenMenu(isOpen ? null : menu.label)}
                // Desktop-app behaviour: once a menu is open, hovering switches menus.
                onPointerEnter={() => openMenu && setOpenMenu(menu.label)}
              >
                {menu.label}
              </button>

              {isOpen && (
                <div
                  role="menu"
                  className="absolute left-0 top-full z-50 mt-1 min-w-52 rounded-md border border-ed-border bg-ed-menu py-1 shadow-xl shadow-black/50"
                >
                  {menu.items.map((item, i) =>
                    item.type === "separator" ? (
                      <div key={i} className="my-1 h-px bg-ed-border" />
                    ) : (
                      <button
                        key={item.label}
                        type="button"
                        role="menuitem"
                        disabled={item.disabled}
                        className="flex w-full items-center gap-2 px-2 py-1 text-left text-xs enabled:hover:bg-ed-accent disabled:text-ed-muted/60"
                        onClick={() => {
                          item.onSelect?.();
                          setOpenMenu(null);
                        }}
                      >
                        <span className="flex w-3.5 justify-center">
                          {item.checked && <Check size={12} />}
                        </span>
                        <span className="flex-1">{item.label}</span>
                        {item.shortcut && <span className="text-[10px] text-ed-muted">{item.shortcut}</span>}
                      </button>
                    ),
                  )}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <div className="ml-auto flex items-center gap-0.5 rounded bg-ed-bg p-0.5" role="tablist" aria-label="Workspace">
        {WORKSPACES.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={workspace === id}
            className={`flex items-center gap-1.5 rounded px-2.5 py-0.5 text-xs ${
              workspace === id ? "bg-ed-accent text-white" : "text-ed-muted hover:bg-ed-hover hover:text-ed-text"
            }`}
            onClick={() => setWorkspace(id)}
          >
            <Icon size={13} />
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
