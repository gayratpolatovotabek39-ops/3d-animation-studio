"use client";

import { useRef, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";

export interface TimelineRange {
  frameStart: number;
  span: number;
}

/** Which part of the bar is being dragged. */
export type BarEdge = "move" | "start" | "end";

interface DragState {
  edge: BarEdge;
  x: number;
  y: number;
  start: number;
  length: number;
  width: number;
  moved: boolean;
}

/**
 * A draggable bar on the timeline (video-editor style):
 * - drag the body to move it,
 * - drag the LEFT edge to trim/extend its start (the end stays where it is),
 * - drag the RIGHT edge to trim/extend its end.
 * Reports whole frames. `onChange` is called with the new start and length
 * and which edge moved, so owners can adjust e.g. a clip offset on a left trim.
 */
export function TimelineBar({
  start,
  length,
  range,
  className,
  title,
  selected,
  minLength = 1,
  onChange,
  onRows,
  onClick,
  onBegin,
  style,
  background,
  children,
}: {
  start: number;
  length: number;
  range: TimelineRange;
  className: string;
  title: string;
  selected?: boolean;
  minLength?: number;
  onChange: (start: number, length: number, edge: BarEdge) => void;
  /** Vertical drag while moving, in whole rows (for multi-track lanes). */
  onRows?: (rows: number) => void;
  /** Pointer released without dragging. */
  onClick?: () => void;
  /** A drag (or click) starts. */
  onBegin?: () => void;
  style?: CSSProperties;
  /** Drawn behind the label, filling the bar (e.g. a waveform). */
  background?: ReactNode;
  children: ReactNode;
}) {
  const drag = useRef<DragState | null>(null);

  const begin = (e: ReactPointerEvent<HTMLDivElement>, edge: BarEdge) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const track = e.currentTarget.closest("[data-track]") as HTMLElement | null;
    drag.current = { edge, x: e.clientX, y: e.clientY, start, length, width: track?.clientWidth ?? 1, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
    onBegin?.();
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 3) d.moved = true;
    const df = Math.round(((e.clientX - d.x) / d.width) * range.span);
    if (d.edge === "move") {
      onChange(Math.max(0, d.start + df), d.length, "move");
      if (onRows) onRows(Math.round((e.clientY - d.y) / 22));
    } else if (d.edge === "start") {
      // Left edge: the end stays put, the start moves.
      const end = d.start + d.length;
      const s = Math.min(end - minLength, Math.max(0, d.start + df));
      onChange(s, end - s, "start");
    } else {
      onChange(d.start, Math.max(minLength, d.length + df), "end");
    }
  };
  const end = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (d && !d.moved && onClick) {
      e.stopPropagation();
      onClick();
    }
  };

  const left = ((start - range.frameStart) / range.span) * 100;
  const width = (length / range.span) * 100;
  const handle = "absolute inset-y-0 z-10 w-1.5 cursor-ew-resize bg-white/25 hover:bg-white/60";

  return (
    <div
      title={title}
      className={`absolute inset-y-0.5 flex cursor-grab items-center overflow-hidden rounded-sm border px-2 text-[9px] text-white active:cursor-grabbing ${
        selected ? "border-white" : "border-black/40"
      } ${className}`}
      style={{ ...style, left: `${left}%`, width: `${width}%` }}
      onPointerDown={(e) => begin(e, "move")}
      onPointerMove={move}
      onPointerUp={end}
    >
      {background}
      <span className="pointer-events-none relative z-[1] truncate drop-shadow">{children}</span>
      <div
        className={`${handle} left-0`}
        title="Drag to trim the start (the end stays in place)"
        onPointerDown={(e) => begin(e, "start")}
        onPointerMove={move}
        onPointerUp={end}
      />
      <div
        className={`${handle} right-0`}
        title="Drag to trim the end"
        onPointerDown={(e) => begin(e, "end")}
        onPointerMove={move}
        onPointerUp={end}
      />
    </div>
  );
}
