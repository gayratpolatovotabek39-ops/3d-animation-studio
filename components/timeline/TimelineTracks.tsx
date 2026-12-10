"use client";

import type { ReactNode } from "react";
import { updateStrip } from "@/lib/editorActions";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import type { ClipStrip, SceneObject } from "@/types/scene";
import { TimelineBar as Bar, type BarEdge } from "./TimelineBar";

interface Range {
  frameStart: number;
  span: number;
}

/**
 * New strip values after a drag. Trimming the LEFT edge also moves the clip's
 * start offset, so the animation keeps its timing (like cutting video in an editor).
 */
function stripEdit(s: ClipStrip, startFrame: number, length: number, edge: BarEdge, fps: number): Partial<ClipStrip> {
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
  const fps = useEditorStore((s) => s.fps);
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
            title="Trajectory — drag to move; drag the left edge to start later (still arrives at the same frame), the right edge to arrive later"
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
              title={`${s.clip}: frames ${s.startFrame}–${s.startFrame + s.length}. Drag to move; drag either edge to trim.`}
              onChange={(startFrame, length, edge) => updateStrip(obj.id, s.id, stripEdit(s, startFrame, length, edge, fps))}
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
