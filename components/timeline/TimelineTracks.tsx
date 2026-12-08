"use client";

import { useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { updateStrip } from "@/lib/editorActions";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import type { SceneObject } from "@/types/scene";

interface Range {
  frameStart: number;
  span: number;
}

type DragMode = "move" | "resize" | "resize-left";

/**
 * A draggable bar on the timeline: drag the body to move it, either edge to
 * change its length (the left edge moves the start, the right edge the end).
 * Reports whole frames.
 */
function Bar({
  start,
  length,
  range,
  className,
  title,
  onChange,
  children,
}: {
  start: number;
  length: number;
  range: Range;
  className: string;
  title: string;
  onChange: (start: number, length: number) => void;
  children: ReactNode;
}) {
  const drag = useRef<{ mode: DragMode; x: number; start: number; length: number; width: number } | null>(null);

  const begin = (e: ReactPointerEvent<HTMLDivElement>, mode: DragMode) => {
    e.stopPropagation();
    const track = e.currentTarget.closest("[data-track]") as HTMLElement | null;
    drag.current = { mode, x: e.clientX, start, length, width: track?.clientWidth ?? 1 };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const df = Math.round(((e.clientX - d.x) / d.width) * range.span);
    if (d.mode === "move") onChange(d.start + df, d.length);
    else if (d.mode === "resize-left") {
      const shift = Math.min(df, d.length - 1); // keep at least 1 frame
      onChange(d.start + shift, d.length - shift);
    } else onChange(d.start, Math.max(1, d.length + df));
  };
  const end = () => (drag.current = null);

  const left = ((start - range.frameStart) / range.span) * 100;
  const width = (length / range.span) * 100;

  return (
    <div
      title={title}
      className={`absolute inset-y-0.5 flex cursor-grab items-center overflow-hidden rounded-sm border border-black/40 px-1 text-[9px] text-white active:cursor-grabbing ${className}`}
      style={{ left: `${left}%`, width: `${width}%` }}
      onPointerDown={(e) => begin(e, "move")}
      onPointerMove={move}
      onPointerUp={end}
    >
      <div
        className="absolute inset-y-0 left-0 z-10 w-1.5 cursor-ew-resize bg-white/25 hover:bg-white/50"
        onPointerDown={(e) => begin(e, "resize-left")}
        onPointerMove={move}
        onPointerUp={end}
      />
      <span className="pointer-events-none truncate">{children}</span>
      <div
        className="absolute inset-y-0 right-0 z-10 w-1.5 cursor-ew-resize bg-white/25 hover:bg-white/50"
        onPointerDown={(e) => begin(e, "resize")}
        onPointerMove={move}
        onPointerUp={end}
      />
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    // Full width so frames line up with the ruler; the label is an overlay.
    <div data-track className="relative h-5 rounded-sm bg-white/[0.025]">
      <span className="pointer-events-none absolute right-1 top-0 z-10 text-[9px] leading-5 text-ed-muted/50">{label}</span>
      {children}
    </div>
  );
}

/** Animation rows for the selected object: keyframes, trajectory and clip strips. */
export function TimelineTracks({ obj, range }: { obj: SceneObject; range: Range }) {
  const currentFrame = useEditorStore((s) => s.currentFrame);
  const setFrame = useEditorStore((s) => s.setFrame);
  const setPath = useSceneStore((s) => s.setPath);
  const objects = useSceneStore((s) => s.objects);
  const keys = obj.keyframes ?? [];
  const pct = (f: number) => ((f - range.frameStart) / range.span) * 100;

  return (
    <div className="flex flex-col gap-1 py-1">
      <Row label="Keys">
        {!keys.length && <span className="pl-1 text-[9px] leading-5 text-ed-muted/60">press I to insert</span>}
        {keys.map((k) => (
          <button
            key={k.frame}
            type="button"
            title={`Frame ${k.frame}`}
            aria-label={`Keyframe at frame ${k.frame}`}
            onClick={() => setFrame(k.frame)}
            className={`absolute top-1 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border border-black/50 ${
              k.frame === currentFrame ? "bg-ed-orange" : "bg-[#e8e8e8] hover:bg-ed-orange"
            }`}
            style={{ left: `${pct(k.frame)}%` }}
          />
        ))}
      </Row>

      {obj.path && obj.path.points.length > 1 && (
        <Row label="Path">
          <Bar
            start={obj.path.startFrame}
            length={obj.path.endFrame - obj.path.startFrame}
            range={range}
            className="bg-[#c0504d]/80"
            title="Trajectory — drag to move, drag either edge to change its duration"
            onChange={(s, len) => obj.path && setPath(obj.id, { ...obj.path, startFrame: s, endFrame: s + len })}
          >
            Trajectory {obj.path.startFrame}–{obj.path.endFrame}
          </Bar>
        </Row>
      )}

      {obj.type === "camera" && (
        <Row label="Look at">
          {!obj.aims.length && (
            <span className="pl-1 text-[9px] leading-5 text-ed-muted/60">add look-at keys in Properties → Camera</span>
          )}
          {obj.aims.map((a, i) => {
            const next = obj.aims[i + 1];
            const name = a.targetId ? (objects[a.targetId]?.name ?? "deleted") : "fixed point";
            return (
              <div key={a.id}>
                {/* turning towards the next target */}
                {next && (
                  <div
                    className="pointer-events-none absolute top-2 h-1 rounded bg-[#f5d76e]/30"
                    style={{ left: `${pct(a.frame)}%`, width: `${pct(next.frame) - pct(a.frame)}%` }}
                  />
                )}
                <button
                  type="button"
                  title={`Frame ${a.frame}: look at ${name}`}
                  aria-label={`Look at ${name} from frame ${a.frame}`}
                  onClick={() => setFrame(a.frame)}
                  className={`absolute top-0.5 flex h-4 -translate-x-1/2 items-center gap-0.5 rounded-full border border-black/40 px-1 text-[8px] text-black ${
                    a.frame === currentFrame ? "bg-ed-orange" : "bg-[#f5d76e] hover:bg-ed-orange"
                  }`}
                  style={{ left: `${pct(a.frame)}%` }}
                >
                  ◎ {name}
                </button>
              </div>
            );
          })}
        </Row>
      )}

      {obj.type === "model" && (
        <Row label="Animation">
          {!obj.strips.length && (
            <span className="pl-1 text-[9px] leading-5 text-ed-muted/60">add clips in Properties → Animation</span>
          )}
          {obj.strips.map((s) => (
            <Bar
              key={s.id}
              start={s.startFrame}
              length={s.length}
              range={range}
              className="bg-[#3d7cc9]/85"
              title={`${s.clip}: frames ${s.startFrame}–${s.startFrame + s.length}`}
              onChange={(startFrame, length) => updateStrip(obj.id, s.id, { startFrame, length })}
            >
              {s.clip}
              {s.loop ? " ⟳" : ""}
            </Bar>
          ))}
        </Row>
      )}
    </div>
  );
}
