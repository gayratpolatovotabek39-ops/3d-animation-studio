"use client";

import { Move3d, Rotate3d, Scale3d, type LucideIcon } from "lucide-react";
import { useSelectionStore, type TransformMode } from "@/store/selectionStore";

const tools: { mode: TransformMode; label: string; key: string; icon: LucideIcon }[] = [
  { mode: "translate", label: "Move", key: "G", icon: Move3d },
  { mode: "rotate", label: "Rotate", key: "R", icon: Rotate3d },
  { mode: "scale", label: "Scale", key: "S", icon: Scale3d },
];

/** Blender-style vertical tool strip on the left edge of the viewport. */
export function ViewportTools() {
  const transformMode = useSelectionStore((s) => s.transformMode);
  const setTransformMode = useSelectionStore((s) => s.setTransformMode);

  return (
    <div className="absolute left-2 top-14 flex flex-col gap-px overflow-hidden rounded-md border border-ed-border bg-ed-header/90 shadow-lg shadow-black/30">
      {tools.map(({ mode, label, key, icon: Icon }) => {
        const active = transformMode === mode;
        return (
          <button
            key={mode}
            type="button"
            title={`${label} (${key}) — hold Ctrl to snap`}
            aria-label={label}
            aria-pressed={active}
            onClick={() => setTransformMode(mode)}
            className={`flex h-8 w-8 items-center justify-center ${
              active ? "bg-ed-accent text-white" : "text-ed-text/80 hover:bg-ed-hover"
            }`}
          >
            <Icon size={16} strokeWidth={1.75} />
          </button>
        );
      })}
    </div>
  );
}
