"use client";

import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useTimelineStore, type TimelineItem } from "@/store/timelineStore";
import { updateStrip } from "@/lib/editorActions";
import { clipLabel } from "@/lib/animation/motions";
import { boneKeyFrames } from "@/lib/animation/boneKeys";
import { useAssetStore } from "@/store/assetStore";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import type { ClipStrip, SceneObject } from "@/types/scene";

interface Range {
  frameStart: number;
  span: number;
}

type DragMode = "move" | "start" | "end";

/**
 * New strip values after a drag. Trimming the LEFT edge also moves the clip's
 * start offset, so the animation keeps its timing (like cutting video in an editor).
 */
function stripEdit(s: ClipStrip, startFrame: number, length: number, edge: DragMode, fps: number): Partial<ClipStrip> {
  if (edge !== "start") return { startFrame, length };
  let offset = (s.offset ?? 0) + ((startFrame - s.startFrame) / fps) * s.speed;
  if (offset < 0 && !s.loop) {
    // Can't start before the clip's first frame: keep the earliest possible start.
    const earliest = s.startFrame - Math.floor(((s.offset ?? 0) / s.speed) * fps);
    const end = s.startFrame + s.length;
    return { startFrame: earliest, length: end - earliest, offset: 0 };
  }
  offset = Math.max(0, offset);
  return { startFrame, length, offset: +offset.toFixed(4) };
}

/**
 * A draggable bar on the timeline: drag the body to move it, the right edge
 * to change its length. Reports whole frames.
 */
function Bar({
  start,
  length,
  range,
  className,
  title,
  onChange,
  onPick,
  selected = false,
  children,
}: {
  start: number;
  length: number;
  range: Range;
  className: string;
  title: string;
  onChange: (start: number, length: number, edge: DragMode) => void;
  /** Pressed: pick it on the timeline (Shift / Ctrl adds to the picked items). */
  onPick?: (add: boolean) => void;
  selected?: boolean;
  children: ReactNode;
}) {
  const drag = useRef<{ mode: DragMode; x: number; start: number; length: number; width: number } | null>(null);

  const begin = (e: ReactPointerEvent<HTMLDivElement>, mode: DragMode) => {
    e.stopPropagation();
    onPick?.(e.shiftKey || e.ctrlKey || e.metaKey);
    const track = e.currentTarget.closest("[data-track]") as HTMLElement | null;
    drag.current = { mode, x: e.clientX, start, length, width: track?.clientWidth ?? 1 };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const df = Math.round(((e.clientX - d.x) / d.width) * range.span);
    if (d.mode === "move") onChange(Math.max(0, d.start + df), d.length, "move");
    else if (d.mode === "start") {
      // Left edge: the end stays put, the start moves.
      const end = d.start + d.length;
      const s = Math.min(end - 1, Math.max(0, d.start + df));
      onChange(s, end - s, "start");
    } else onChange(d.start, Math.max(1, d.length + df), "end");
  };
  const end = () => (drag.current = null);

  const left = ((start - range.frameStart) / range.span) * 100;
  const width = (length / range.span) * 100;

  return (
    <div
      title={title}
      className={`absolute inset-y-0.5 flex cursor-grab items-center overflow-hidden rounded-sm border px-1 text-[9px] text-white active:cursor-grabbing ${className} ${
        selected ? "border-white ring-1 ring-ed-orange" : "border-black/40"
      }`}
      style={{ left: `${left}%`, width: `${width}%` }}
      onPointerDown={(e) => begin(e, "move")}
      onPointerMove={move}
      onPointerUp={end}
    >
      <span className="pointer-events-none truncate">{children}</span>
      <div
        className="absolute inset-y-0 left-0 z-10 w-1.5 cursor-ew-resize bg-white/25 hover:bg-white/50"
        title="Drag to trim the start (the end stays in place)"
        onPointerDown={(e) => begin(e, "start")}
        onPointerMove={move}
        onPointerUp={end}
      />
      <div
        className="absolute inset-y-0 right-0 z-10 w-1.5 cursor-ew-resize bg-white/25 hover:bg-white/50"
        onPointerDown={(e) => begin(e, "end")}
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
  const motions = useAssetStore((s) => s.motions);
  const fps = useEditorStore((s) => s.fps);
  const keys = obj.keyframes ?? [];
  const boneFrames = boneKeyFrames(obj);
  const pct = (f: number) => ((f - range.frameStart) / range.span) * 100;
  const sel = useTimelineStore();
  const mine = sel.objectId === obj.id;
  const pick = (item: TimelineItem, add: boolean) => useTimelineStore.getState().pick(obj.id, item, add);
  // Another object on the timeline: nothing of it is picked.
  useEffect(() => {
    if (useTimelineStore.getState().objectId !== obj.id) useTimelineStore.setState({ objectId: obj.id, keys: [], strips: [], path: false });
  }, [obj.id]);

  return (
    <div
      className="flex flex-col gap-1 py-1"
      // A press on empty track space drops the picked items (the timeline keeps the keyboard).
      onPointerDown={(e) => {
        if (!(e.target as HTMLElement).closest("button, [title]")) useTimelineStore.getState().setSelection(obj.id, [], [], false);
      }}
    >
      <Row label="Keys">
        {!keys.length && <span className="pl-1 text-[9px] leading-5 text-ed-muted/60">press I to insert</span>}
        {keys.map((k) => (
          <button
            key={k.frame}
            type="button"
            title={`Frame ${k.frame}`}
            aria-label={`Keyframe at frame ${k.frame}`}
            onClick={(e) => {
              setFrame(k.frame);
              pick({ kind: "key", frame: k.frame }, e.shiftKey || e.ctrlKey || e.metaKey);
            }}
            className={`absolute top-1 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border ${
              mine && sel.keys.includes(k.frame)
                ? "border-white bg-ed-orange ring-1 ring-white"
                : k.frame === currentFrame
                  ? "border-black/50 bg-[#f5b26b]"
                  : "border-black/50 bg-[#e8e8e8] hover:bg-ed-orange"
            }`}
            style={{ left: `${pct(k.frame)}%` }}
          />
        ))}
      </Row>

      {boneFrames.length > 0 && (
        <Row label="Bones">
          {boneFrames.map((f) => (
            <button
              key={f}
              type="button"
              title={`Frame ${f}: bone pose (Properties → Animation → Suyaklar)`}
              aria-label={`Bone pose at frame ${f}`}
              onClick={() => setFrame(f)}
              className={`absolute top-1 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border border-black/50 ${
                f === currentFrame ? "bg-ed-orange" : "bg-[#7fd1ff] hover:bg-ed-orange"
              }`}
              style={{ left: `${pct(f)}%` }}
            />
          ))}
        </Row>
      )}

      {obj.path && obj.path.points.length > 1 && (
        <Row label="Path">
          <Bar
            start={obj.path.startFrame}
            length={obj.path.endFrame - obj.path.startFrame}
            range={range}
            className="bg-[#c0504d]/80"
            title="Trajectory — drag to move, drag the left edge to start later, the right edge to arrive later. Click to pick, Ctrl+C / Ctrl+V to copy it"
            onChange={(s, len) => obj.path && setPath(obj.id, { ...obj.path, startFrame: s, endFrame: s + len })}
            onPick={(add) => pick({ kind: "path" }, add)}
            selected={mine && sel.path}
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
              title={`${clipLabel(s.clip, motions)}: frames ${s.startFrame}–${s.startFrame + s.length}`}
              onChange={(startFrame, length, edge) => updateStrip(obj.id, s.id, stripEdit(s, startFrame, length, edge, fps))}
              onPick={(add) => pick({ kind: "strip", id: s.id }, add)}
              selected={mine && sel.strips.includes(s.id)}
            >
              {clipLabel(s.clip, motions)}
              {s.loop ? " ⟳" : ""}
            </Bar>
          ))}
        </Row>
      )}
    </div>
  );
}
