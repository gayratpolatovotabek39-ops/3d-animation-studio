"use client";

import { Eye, EyeOff, ListTree } from "lucide-react";
import { Panel } from "@/components/ui/Panel";
import { getObjectIcon } from "@/lib/primitiveIcons";
import { useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";

/** Scene hierarchy list (flat for now; parenting comes later). Click a row to select, Shift/Ctrl+click to add. */
export function Outliner() {
  const order = useSceneStore((s) => s.order);
  const objects = useSceneStore((s) => s.objects);
  const toggleVisibility = useSceneStore((s) => s.toggleVisibility);
  const selectedId = useSelectionStore((s) => s.selectedId);
  const selectedIds = useSelectionStore((s) => s.selectedIds);
  const select = useSelectionStore((s) => s.select);
  const toggle = useSelectionStore((s) => s.toggle);

  return (
    // h-full: the panel must fit its slot so the list scrolls instead of spilling under Properties.
    <Panel title="Outliner" icon={ListTree} className="h-full">
      <ul data-outliner className="py-1" role="listbox" aria-label="Scene objects">
        {order.map((id) => {
          const obj = objects[id];
          if (!obj) return null;
          const active = id === selectedId;
          const selected = active || selectedIds.includes(id);
          const { icon: Icon, className: iconClass } = getObjectIcon(obj);
          const VisIcon = obj.visible ? Eye : EyeOff;
          return (
            <li
              key={id}
              role="option"
              aria-selected={selected}
              // Newly added / selected objects scroll into view.
              ref={active ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
              onClick={(e) => (e.shiftKey || e.ctrlKey || e.metaKey ? toggle(id) : select(id))}
              className={`flex h-6 cursor-default items-center gap-1.5 px-2 text-xs ${
                active ? "bg-ed-accent/50 text-white" : selected ? "bg-ed-accent/25 text-white" : "text-ed-text hover:bg-ed-hover"
              }`}
            >
              <Icon size={13} className={iconClass} />
              <span className={`flex-1 truncate ${obj.visible ? "" : "text-ed-muted"}`}>{obj.name}</span>
              <button
                type="button"
                aria-label={obj.visible ? `Hide ${obj.name}` : `Show ${obj.name}`}
                className="rounded p-0.5 text-ed-muted hover:text-ed-text"
                onClick={(e) => {
                  e.stopPropagation(); // don't change selection
                  toggleVisibility(id);
                }}
              >
                <VisIcon size={13} />
              </button>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
