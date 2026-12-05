"use client";

import { memo, useEffect, useRef, useState, type DragEvent, type MouseEvent } from "react";
import { ChevronDown, ChevronRight, Eye, EyeOff, Folder, FolderOpen, FolderPlus, ListTree, X } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { Panel } from "@/components/ui/Panel";
import { getObjectIcon } from "@/lib/primitiveIcons";
import { useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";
import type { OutlinerFolder, SceneObject } from "@/types/scene";

/** What a row shows (name, eye, icon, folder). Moving an object doesn't change it, so playback doesn't re-render the list. */
const rowKey = (o: SceneObject) =>
  `${o.name}\u0001${o.visible ? 1 : 0}\u0001${o.type}:${o.type === "mesh" ? o.geometry : o.type === "light" ? o.light.kind : ""}\u0001${o.folder ?? ""}`;

const NO_FOLDERS: OutlinerFolder[] = [];
const DRAG_TYPE = "application/x-outliner-ids";

/** Object ids in the order the Outliner shows them (folders first, open or not). */
function visualOrder(order: string[], objects: Record<string, SceneObject>, folders: OutlinerFolder[]): string[] {
  const known = new Set(folders.map((f) => f.id));
  const inFolder = (id: string, f: string | null) => {
    const o = objects[id];
    return !!o && ((o.folder && known.has(o.folder) ? o.folder : null) === f);
  };
  return [...folders.flatMap((f) => order.filter((id) => inFolder(id, f.id))), ...order.filter((id) => inFolder(id, null))];
}

/** Anchor of a Shift+click range: the last row clicked without Shift. */
let anchorId: string | null = null;

/**
 * Click a row: select it. Ctrl+click: add / remove one. Shift+click: select
 * every row from the last clicked one to this one (Ctrl+Shift: add that range).
 */
function clickRow(id: string, e: MouseEvent) {
  const sel = useSelectionStore.getState();
  if (e.shiftKey) {
    const { order, objects, world } = useSceneStore.getState();
    const list = visualOrder(order, objects, world.folders ?? NO_FOLDERS);
    const from = anchorId && list.includes(anchorId) ? anchorId : (sel.selectedId ?? id);
    const a = list.indexOf(from), b = list.indexOf(id);
    if (a < 0 || b < 0) return sel.select(id);
    const range = list.slice(Math.min(a, b), Math.max(a, b) + 1);
    const keep = e.ctrlKey || e.metaKey ? sel.selectedIds.filter((r) => !range.includes(r)) : [];
    // The clicked row becomes the active one (last in the list).
    useSelectionStore.setState({ selectedIds: [...keep, ...range.filter((r) => r !== id), id], selectedId: id });
    return;
  }
  anchorId = id;
  if (e.ctrlKey || e.metaKey) sel.toggle(id);
  else sel.select(id);
}

/** Dragged rows: the dragged one, plus the rest of the selection when it is part of it. */
function startDrag(id: string, e: DragEvent) {
  const { selectedIds } = useSelectionStore.getState();
  const ids = selectedIds.includes(id) ? selectedIds : [id];
  e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(ids));
  e.dataTransfer.effectAllowed = "move";
}

function dropInto(folder: string | null, e: DragEvent) {
  const raw = e.dataTransfer.getData(DRAG_TYPE);
  if (!raw) return;
  e.preventDefault();
  try {
    useSceneStore.getState().moveToFolder(JSON.parse(raw) as string[], folder);
  } catch {
    /* not our drag */
  }
}

const acceptDrop = (e: DragEvent) => {
  if (e.dataTransfer.types.includes(DRAG_TYPE)) {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  }
};

/** New folder; the selected objects go into it (Blender: M → New Collection). */
function newFolder() {
  const scene = useSceneStore.getState();
  const folders = scene.world.folders ?? [];
  let n = folders.length + 1;
  while (folders.some((f) => f.name === `Papka ${n}`)) n++;
  const folder: OutlinerFolder = { id: `fld-${crypto.randomUUID().slice(0, 8)}`, name: `Papka ${n}`, open: true };
  scene.setFolders([...folders, folder]);
  const sel = useSelectionStore.getState().selectedIds;
  if (sel.length) scene.moveToFolder(sel, folder.id);
}

/** Scene hierarchy: folders (collections) with their objects, then loose objects. */
export function Outliner() {
  const rows = useSceneStore(useShallow((s) => s.order.flatMap((id) => (s.objects[id] ? [`${id}\u0002${rowKey(s.objects[id])}`] : []))));
  const folders = useSceneStore((s) => s.world.folders ?? NO_FOLDERS);
  const selectedId = useSelectionStore((s) => s.selectedId);
  const selectedIds = useSelectionStore((s) => s.selectedIds);
  const [dropRoot, setDropRoot] = useState(false);

  const known = new Set(folders.map((f) => f.id));
  const byFolder = new Map<string | null, string[]>();
  for (const row of rows) {
    const f = row.slice(row.lastIndexOf("\u0001") + 1) || null;
    const key = f && known.has(f) ? f : null;
    byFolder.set(key, [...(byFolder.get(key) ?? []), row]);
  }

  const renderRow = (row: string, indent: boolean) => {
    const id = row.slice(0, row.indexOf("\u0002"));
    const active = id === selectedId;
    return <OutlinerRow key={id} id={id} row={row} active={active} selected={active || selectedIds.includes(id)} indent={indent} />;
  };

  return (
    // h-full: the panel must fit its slot so the list scrolls instead of spilling under Properties.
    <Panel
      title="Outliner"
      icon={ListTree}
      className="h-full"
      actions={
        <button
          type="button"
          title="Yangi papka (belgilangan narsalar unga o'tadi)"
          aria-label="Yangi papka"
          className="flex h-5 items-center gap-1 rounded px-1 text-[10px] text-ed-muted hover:bg-ed-hover hover:text-ed-text"
          onClick={newFolder}
        >
          <FolderPlus size={13} /> Papka
        </button>
      }
    >
      <ul
        data-outliner
        className={`min-h-full py-1 ${dropRoot ? "bg-ed-accent/10" : ""}`}
        role="listbox"
        aria-label="Scene objects"
        aria-multiselectable
        onDragOver={(e) => {
          acceptDrop(e);
          setDropRoot(e.target === e.currentTarget);
        }}
        onDragLeave={() => setDropRoot(false)}
        onDrop={(e) => {
          setDropRoot(false);
          // Dropped on empty space: out of any folder.
          if (e.target === e.currentTarget) dropInto(null, e);
        }}
      >
        {folders.map((f) => (
          <FolderRow key={f.id} folder={f} rows={byFolder.get(f.id) ?? []} renderRow={renderRow} />
        ))}
        {(byFolder.get(null) ?? []).map((row) => renderRow(row, false))}
      </ul>
    </Panel>
  );
}

function FolderRow({
  folder,
  rows,
  renderRow,
}: {
  folder: OutlinerFolder;
  rows: string[];
  renderRow: (row: string, indent: boolean) => React.ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [over, setOver] = useState(false);
  const ids = rows.map((r) => r.slice(0, r.indexOf("\u0002")));
  const anyVisible = rows.some((r) => r.split("\u0001")[1] === "1");
  const Chevron = folder.open ? ChevronDown : ChevronRight;
  const Icon = folder.open ? FolderOpen : Folder;

  const patch = (p: Partial<OutlinerFolder>) => {
    const s = useSceneStore.getState();
    s.setFolders((s.world.folders ?? []).map((f) => (f.id === folder.id ? { ...f, ...p } : f)));
  };
  const setVisible = (visible: boolean) => {
    const s = useSceneStore.getState();
    for (const id of ids) if (s.objects[id] && s.objects[id].visible !== visible) s.toggleVisibility(id);
  };

  return (
    <>
      <li
        role="option"
        aria-selected={false}
        className={`flex h-6 cursor-default items-center gap-1 px-1.5 text-xs text-ed-text hover:bg-ed-hover ${over ? "bg-ed-accent/30" : ""}`}
        onClick={(e) => {
          // Click a folder: select everything in it (Shift / Ctrl: add to the selection).
          if (!ids.length) return;
          useSelectionStore.getState().selectMany(ids, e.shiftKey || e.ctrlKey || e.metaKey);
        }}
        onDoubleClick={() => setEditing(true)}
        onDragOver={(e) => {
          acceptDrop(e);
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          setOver(false);
          e.stopPropagation();
          dropInto(folder.id, e);
          if (!folder.open) patch({ open: true });
        }}
      >
        <button
          type="button"
          aria-label={folder.open ? "Yopish" : "Ochish"}
          className="rounded p-0.5 text-ed-muted hover:text-ed-text"
          onClick={(e) => {
            e.stopPropagation();
            patch({ open: !folder.open });
          }}
        >
          <Chevron size={12} />
        </button>
        <Icon size={13} className="text-amber-400" />
        {editing ? (
          <input
            autoFocus
            defaultValue={folder.name}
            aria-label="Papka nomi"
            className="h-5 min-w-0 flex-1 rounded bg-ed-field px-1 text-xs text-ed-text outline-none"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.stopPropagation(); // typing letters mustn't trigger G / R / S
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              if (e.key === "Escape") setEditing(false);
            }}
            onBlur={(e) => {
              const name = e.target.value.trim();
              if (name) patch({ name });
              setEditing(false);
            }}
          />
        ) : (
          <span className="flex-1 truncate" title="Ikki marta bosing — nomini o'zgartirish">
            {folder.name} <span className="text-ed-muted">({ids.length})</span>
          </span>
        )}
        <button
          type="button"
          aria-label={anyVisible ? `Hide ${folder.name}` : `Show ${folder.name}`}
          className="rounded p-0.5 text-ed-muted hover:text-ed-text"
          onClick={(e) => {
            e.stopPropagation();
            setVisible(!anyVisible);
          }}
        >
          {anyVisible ? <Eye size={13} /> : <EyeOff size={13} />}
        </button>
        <button
          type="button"
          title="Papkani o'chirish (ichidagilar qoladi)"
          aria-label={`Papkani o'chirish: ${folder.name}`}
          className="rounded p-0.5 text-ed-muted hover:text-red-300"
          onClick={(e) => {
            e.stopPropagation();
            useSceneStore.getState().removeFolder(folder.id);
          }}
        >
          <X size={12} />
        </button>
      </li>
      {folder.open && rows.map((row) => renderRow(row, true))}
    </>
  );
}

const OutlinerRow = memo(function OutlinerRow({
  id,
  active,
  selected,
  indent,
}: {
  id: string;
  /** Only to re-render when the name, visibility, icon or folder changes. */
  row: string;
  active: boolean;
  selected: boolean;
  indent: boolean;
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
  return (
    <li
      ref={li}
      role="option"
      aria-selected={selected}
      draggable
      onDragStart={(e) => startDrag(id, e)}
      onMouseDown={(e) => e.shiftKey && e.preventDefault()} // Shift+click shouldn't select text
      onClick={(e) => clickRow(id, e)}
      className={`flex h-6 cursor-default items-center gap-1.5 pr-2 text-xs ${indent ? "pl-7" : "pl-2"} ${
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
