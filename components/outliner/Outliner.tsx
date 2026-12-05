"use client";

import { memo, useEffect, useRef } from "react";
import { Eye, EyeOff, ListTree } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { Panel } from "@/components/ui/Panel";
import { getObjectIcon } from "@/lib/primitiveIcons";
import { useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";
import type { SceneObject } from "@/types/scene";

/** What a row shows (name, eye, icon). Moving an object doesn't change it, so playback doesn't re-render the list. */
const rowKey = (o: SceneObject) =>
  `${o.name}\u0001${o.visible ? 1 : 0}\u0001${o.type}:${o.type === "mesh" ? o.geometry : o.type === "light" ? o.light.kind : ""}`;

/** Scene hierarchy list (flat for now; parenting comes later). Click a row to select, Shift/Ctrl+click to add. */
export function Outliner() {
  const rows = useSceneStore(useShallow((s) => s.order.flatMap((id) => (s.objects[id] ? [`${id}\u0002${rowKey(s.objects[id])}`] : []))));
  const selectedId = useSelectionStore((s) => s.selectedId);
  const selectedIds = useSelectionStore((s) => s.selectedIds);

  return (
    // h-full: the panel must fit its slot so the list scrolls instead of spilling under Properties.
    <Panel title="Outliner" icon={ListTree} className="h-full">
      <ul data-outliner className="py-1" role="listbox" aria-label="Scene objects">
        {rows.map((row) => {
          const id = row.slice(0, row.indexOf("\u0002"));
          const active = id === selectedId;
          return <OutlinerRow key={id} id={id} row={row} active={active} selected={active || selectedIds.includes(id)} />;
        })}
      </ul>
    </Panel>
  );
}

const OutlinerRow = memo(function OutlinerRow({
  id,
  active,
  selected,
}: {
  id: string;
  /** Only to re-render when the name, visibility or icon changes. */
  row: string;
  active: boolean;
  selected: boolean;
}) {
  const obj = useSceneStore.getState().objects[id];
  const li = useRef<HTMLLIElement>(null);
  // A newly added / selected object scrolls into view (once, not on every render).
  useEffect(() => {
    if (active) li.current?.scrollIntoView({ block: "nearest" });
  }, [active]);
  if (!obj) return null;
  const { icon: Icon, className: iconClass } = getObjectIcon(obj);
  const VisIcon = obj.visible ? Eye : EyeOff;
  const sel = useSelectionStore.getState();
  return (
    <li
      ref={li}
      role="option"
      aria-selected={selected}
      onClick={(e) => (e.shiftKey || e.ctrlKey || e.metaKey ? sel.toggle(id) : sel.select(id))}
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
          useSceneStore.getState().toggleVisibility(id);
        }}
      >
        <VisIcon size={13} />
      </button>
    </li>
  );
});
