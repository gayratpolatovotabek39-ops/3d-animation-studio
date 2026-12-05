"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useShallow } from "zustand/react/shallow";
import { Link2, Workflow, X } from "lucide-react";
import { attachTo, canLink, detach, makesLoop } from "@/lib/attach/attachActions";
import { boneLabel } from "@/lib/attach/registry";
import { getObjectIcon } from "@/lib/primitiveIcons";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";
import type { SceneObject } from "@/types/scene";
import { AttachPlacement, ShowRangeControls, SpotPicker } from "./AttachControls";

/**
 * 🔗 Node editor (Tugunlar): every object is a node. Drag from a node's
 * orange output socket onto another node to attach it there (a fireball to a
 * character's hand, a rider to a horse…). Each node says where it is attached
 * (which bone) and when it is shown (frame range).
 */

const NODE_W = 210;
const HEAD_H = 28;
const COLS = 4;

type Pos = [number, number];

const defaultPos = (i: number): Pos => [16 + (i % COLS) * (NODE_W + 40), 16 + Math.floor(i / COLS) * 190];

/** Socket centres in canvas pixels. */
const outSocket = (p: Pos): Pos => [p[0] + NODE_W, p[1] + HEAD_H / 2];
const inSocket = (p: Pos): Pos => [p[0], p[1] + HEAD_H / 2];

function wirePath(a: Pos, b: Pos) {
  const dx = Math.max(40, Math.abs(b[0] - a[0]) * 0.5);
  return `M${a[0]},${a[1]} C${a[0] + dx},${a[1]} ${b[0] - dx},${b[1]} ${b[0]},${b[1]}`;
}

export function NodeEditor() {
  const togglePanel = useEditorStore((s) => s.togglePanel);
  const nodes = useSceneStore(useShallow((s) => s.order.map((id) => s.objects[id]).filter(canLink)));
  const layout = useSceneStore((s) => s.world.nodeLayout);
  const canvas = useRef<HTMLDivElement>(null);
  // Live positions while a node is dragged (saved into the scene on release).
  const [dragPos, setDragPos] = useState<{ id: string; pos: Pos } | null>(null);
  // A wire being pulled out of a socket.
  const [pulling, setPulling] = useState<{ from: string; to: Pos; over: string | null } | null>(null);

  const posOf = (id: string, i: number): Pos =>
    dragPos?.id === id ? dragPos.pos : (layout?.[id] ?? defaultPos(i));
  const index = new Map(nodes.map((n, i) => [n!.id, i]));
  const pos = (id: string) => posOf(id, index.get(id) ?? 0);

  const toCanvas = (e: { clientX: number; clientY: number }): Pos => {
    const r = canvas.current!.getBoundingClientRect();
    return [e.clientX - r.left + canvas.current!.scrollLeft, e.clientY - r.top + canvas.current!.scrollTop];
  };

  const nodeAt = (e: { clientX: number; clientY: number }) =>
    (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>("[data-node]")
      ?.dataset.node ?? null;

  const startMove = (e: ReactPointerEvent, id: string) => {
    if (e.button !== 0) return;
    const start = toCanvas(e);
    const origin = pos(id);
    let moved = false;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const p = toCanvas(ev);
      const next: Pos = [Math.max(0, origin[0] + p[0] - start[0]), Math.max(0, origin[1] + p[1] - start[1])];
      moved ||= Math.abs(p[0] - start[0]) + Math.abs(p[1] - start[1]) > 3;
      setDragPos({ id, pos: next });
    };
    const up = (ev: PointerEvent) => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      setDragPos(null);
      if (!moved) {
        useSelectionStore.getState().select(id);
        return;
      }
      const p = toCanvas(ev);
      const scene = useSceneStore.getState();
      // Store every node's place, so the others don't jump when the order changes.
      const all: Record<string, Pos> = {};
      nodes.forEach((n, i) => (all[n!.id] = scene.world.nodeLayout?.[n!.id] ?? defaultPos(i)));
      all[id] = [Math.max(0, origin[0] + p[0] - start[0]), Math.max(0, origin[1] + p[1] - start[1])];
      scene.updateWorld({ nodeLayout: all });
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
  };

  const startWire = (e: ReactPointerEvent, from: string) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    setPulling({ from, to: toCanvas(e), over: null });
    const move = (ev: PointerEvent) => {
      const over = nodeAt(ev);
      setPulling({ from, to: toCanvas(ev), over: over && over !== from && !makesLoop(from, over) ? over : null });
    };
    const up = (ev: PointerEvent) => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      setPulling(null);
      const target = nodeAt(ev);
      if (target && target !== from) attachTo(from, target, null);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
  };

  const links = nodes.filter((n) => n!.attach && index.has(n!.attach.parentId)) as SceneObject[];
  const width = Math.max(...nodes.map((n, i) => posOf(n!.id, i)[0] + NODE_W + 60), 600);
  const height = Math.max(...nodes.map((n, i) => posOf(n!.id, i)[1] + 220), 300);

  return (
    <div className="absolute inset-x-2 bottom-2 z-10 flex h-[48%] min-h-56 flex-col overflow-hidden rounded-md border border-ed-border bg-ed-panel/95 shadow-xl shadow-black/40 backdrop-blur-sm">
      <div className="flex h-7 shrink-0 items-center gap-2 border-b border-ed-border bg-ed-header px-2 text-[11px]">
        <Workflow size={13} className="text-ed-accent" />
        <span className="font-semibold text-ed-text">Tugunlar</span>
        <span className="truncate text-ed-muted">
          To&apos;q sariq nuqtadan boshqa tugunga sim torting — obyekt unga bog&apos;lanadi. Joy va vaqtini tugunda
          belgilang.
        </span>
        <button
          type="button"
          aria-label="Yopish"
          title="Yopish"
          onClick={() => togglePanel("nodes")}
          className="ml-auto rounded p-0.5 text-ed-muted hover:bg-ed-hover hover:text-ed-text"
        >
          <X size={13} />
        </button>
      </div>

      <div ref={canvas} className="relative min-h-0 flex-1 overflow-auto">
        <div className="relative" style={{ width, height }}>
          <svg className="pointer-events-none absolute inset-0" width={width} height={height}>
            {links.map((n) => (
              <path
                key={n.id}
                d={wirePath(outSocket(pos(n.id)), inSocket(pos(n.attach!.parentId)))}
                fill="none"
                stroke="#f29d49"
                strokeWidth={2}
              />
            ))}
            {pulling && (
              <path
                d={wirePath(outSocket(pos(pulling.from)), pulling.to)}
                fill="none"
                stroke={pulling.over ? "#f29d49" : "#8a8a8a"}
                strokeWidth={2}
                strokeDasharray="6 4"
              />
            )}
          </svg>

          {/* Click the middle of a wire to cut it. */}
          {links.map((n) => {
            const a = outSocket(pos(n.id));
            const b = inSocket(pos(n.attach!.parentId));
            return (
              <button
                key={`cut-${n.id}`}
                type="button"
                title={`${n.name} bog'lanishini uzish`}
                aria-label="Bog'lanishni uzish"
                onClick={() => detach(n.id)}
                className="absolute flex h-4 w-4 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-ed-border bg-ed-header text-ed-muted hover:bg-red-500/30 hover:text-red-200"
                style={{ left: (a[0] + b[0]) / 2, top: (a[1] + b[1]) / 2 }}
              >
                <X size={9} />
              </button>
            );
          })}

          {nodes.map((n, i) => (
            <Node
              key={n!.id}
              obj={n!}
              pos={posOf(n!.id, i)}
              highlight={pulling?.over === n!.id}
              onHeaderDown={(e) => startMove(e, n!.id)}
              onSocketDown={(e) => startWire(e, n!.id)}
            />
          ))}
          {!nodes.length && (
            <p className="absolute left-4 top-4 text-[11px] text-ed-muted">Sahnada hali obyekt yo&apos;q.</p>
          )}
        </div>
      </div>
    </div>
  );
}

interface NodeProps {
  obj: SceneObject;
  pos: Pos;
  highlight: boolean;
  onHeaderDown: (e: ReactPointerEvent) => void;
  onSocketDown: (e: ReactPointerEvent) => void;
}

function Node({ obj, pos, highlight, onHeaderDown, onSocketDown }: NodeProps) {
  const selected = useSelectionStore((s) => s.selectedId === obj.id);
  const parentName = useSceneStore((s) => (obj.attach ? s.objects[obj.attach.parentId]?.name : undefined));
  const childCount = useSceneStore((s) => s.order.filter((id) => s.objects[id]?.attach?.parentId === obj.id).length);
  const { icon: Icon, className } = getObjectIcon(obj);

  return (
    <div
      data-node={obj.id}
      className={`absolute rounded-md border bg-ed-header shadow-md shadow-black/30 ${
        highlight ? "border-ed-accent ring-2 ring-ed-accent/50" : selected ? "border-ed-orange" : "border-ed-border"
      }`}
      style={{ left: pos[0], top: pos[1], width: NODE_W }}
    >
      <div
        onPointerDown={onHeaderDown}
        className="relative flex cursor-grab items-center gap-1.5 rounded-t-md bg-ed-field px-2 text-[11px] text-ed-text active:cursor-grabbing"
        style={{ height: HEAD_H }}
        title="Sudrab joyini o'zgartiring, bosib tanlang"
      >
        {/* Input: what is attached here. */}
        <span
          className={`absolute -left-[6px] h-3 w-3 rounded-full border-2 border-ed-header ${childCount ? "bg-[#7fd1ff]" : "bg-[#555]"}`}
          title={childCount ? `${childCount} ta obyekt bog'langan` : "Bunga hech narsa bog'lanmagan"}
        />
        <Icon size={12} className={className} />
        <span className="min-w-0 flex-1 truncate font-medium">{obj.name}</span>
        {/* Output: drag onto another node to attach this object to it. */}
        <span
          onPointerDown={onSocketDown}
          className="absolute -right-[7px] h-3.5 w-3.5 cursor-crosshair rounded-full border-2 border-ed-header bg-ed-orange hover:scale-125"
          title="Sudrab boshqa tugunga tashlang: shu obyekt unga bog'lanadi"
        />
      </div>

      <div className="flex flex-col gap-1.5 p-2">
        {obj.attach ? (
          <>
            <div className="flex items-center gap-1 text-[10px] text-ed-muted">
              <Link2 size={11} className="text-ed-orange" />
              <span className="truncate">
                {parentName} → {boneLabel(obj.attach.parentId, obj.attach.bone)}
              </span>
            </div>
            <SpotPicker obj={obj} />
            <AttachPlacement obj={obj} compact />
          </>
        ) : (
          <p className="text-[10px] text-ed-muted">Erkin (hech kimga bog&apos;lanmagan)</p>
        )}
        <ShowRangeControls obj={obj} />
      </div>
    </div>
  );
}
