"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { CircleDot, Clapperboard, Diamond, DiamondMinus, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { Panel } from "@/components/ui/Panel";
import { useSelectedObject } from "@/hooks/useSelectedObject";
import { deleteKeyframe, insertKeyframeSelected } from "@/lib/editorActions";
import { useEditorStore } from "@/store/editorStore";
import { TimelineTracks } from "./TimelineTracks";
import { AudioTracks } from "./AudioTracks";

const LABEL_STEP = 10;

/** Small editable frame number (commits on Enter/blur). */
function FrameInput({ label, value, onCommit }: { label: string; value: number; onCommit: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const n = Number(draft);
    if (draft !== null && Number.isFinite(n)) onCommit(n);
    setDraft(null);
  };
  return (
    <label className="flex items-center gap-1">
      {label}
      <input
        aria-label={`${label} frame`}
        className="h-5 w-11 rounded bg-ed-field px-1 text-right font-mono text-ed-text outline-none ring-ed-accent focus:ring-1"
        value={draft ?? String(value)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      />
    </label>
  );
}

/**
 * Bottom timeline: frame ruler with a draggable playhead, the selected
 * object's animation tracks and the audio lanes.
 */
export function Timeline() {
  const currentFrame = useEditorStore((s) => s.currentFrame);
  const frameStart = useEditorStore((s) => s.frameStart);
  const frameEnd = useEditorStore((s) => s.frameEnd);
  const fps = useEditorStore((s) => s.fps);
  const setFrame = useEditorStore((s) => s.setFrame);
  const playing = useEditorStore((s) => s.playing);
  const setPlaying = useEditorStore((s) => s.setPlaying);
  const autoKey = useEditorStore((s) => s.autoKey);
  const setAutoKey = useEditorStore((s) => s.setAutoKey);
  const setFrameRange = useEditorStore((s) => s.setFrameRange);
  const selected = useSelectedObject();
  const keys = selected?.keyframes ?? [];
  const keyHere = keys.some((k) => k.frame === currentFrame);
  const rulerRef = useRef<HTMLDivElement>(null);

  const span = frameEnd - frameStart;
  const toPercent = (frame: number) => ((frame - frameStart) / span) * 100;

  const ticks: number[] = [];
  for (let f = Math.ceil(frameStart / LABEL_STEP) * LABEL_STEP; f <= frameEnd; f += LABEL_STEP) ticks.push(f);

  const scrubTo = (clientX: number) => {
    const rect = rulerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const t = (clientX - rect.left) / rect.width;
    setFrame(frameStart + t * span);
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubTo(e.clientX);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) scrubTo(e.clientX);
  };

  const transportBtn =
    "rounded p-1 text-ed-muted disabled:cursor-not-allowed disabled:opacity-60 enabled:hover:bg-ed-hover enabled:hover:text-ed-text";

  return (
    <Panel
      title="Timeline"
      icon={Clapperboard}
      className="h-full"
      actions={
        <div className="flex items-center gap-3 text-[11px] text-ed-muted">
          <div className="flex items-center">
            <button type="button" className={transportBtn} onClick={() => setFrame(frameStart)} aria-label="Jump to start">
              <SkipBack size={13} />
            </button>
            <button
              type="button"
              className={`${transportBtn} ${playing ? "text-ed-accent" : ""}`}
              onClick={() => setPlaying(!playing)}
              title="Play / Pause (Space)"
              aria-label={playing ? "Pause" : "Play"}
            >
              {playing ? <Pause size={13} /> : <Play size={13} />}
            </button>
            <button type="button" className={transportBtn} onClick={() => setFrame(frameEnd)} aria-label="Jump to end">
              <SkipForward size={13} />
            </button>
          </div>
          <span>
            Frame <span className="inline-block w-8 text-right font-mono text-ed-text">{currentFrame}</span>
          </span>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              className={transportBtn}
              disabled={!selected}
              onClick={insertKeyframeSelected}
              title="Insert keyframe (I)"
              aria-label="Insert keyframe"
            >
              <Diamond size={13} />
            </button>
            <button
              type="button"
              className={transportBtn}
              disabled={!keyHere}
              onClick={deleteKeyframe}
              title="Delete keyframe (Alt+I)"
              aria-label="Delete keyframe"
            >
              <DiamondMinus size={13} />
            </button>
            <button
              type="button"
              className={`${transportBtn} ${autoKey ? "text-red-400" : ""}`}
              onClick={() => setAutoKey(!autoKey)}
              title="Auto keying: record a key after every move/rotate/scale"
              aria-label="Auto keying"
              aria-pressed={autoKey}
            >
              <CircleDot size={13} />
            </button>
          </div>
          <FrameInput label="Start" value={frameStart} onCommit={(v) => setFrameRange(v, frameEnd)} />
          <FrameInput label="End" value={frameEnd} onCommit={(v) => setFrameRange(frameStart, v)} />
          <span className="font-mono">{fps} fps</span>
        </div>
      }
    >
      {/* data-timeline: Ctrl+C / Ctrl+V / Delete work on the picked keys, strips and path while the timeline was clicked last */}
      <div data-timeline className="relative flex h-full flex-col px-3 pb-2">
        {/* Ruler — click or drag to scrub */}
        <div
          ref={rulerRef}
          className="relative h-6 shrink-0 cursor-ew-resize touch-none select-none border-b border-ed-border"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
        >
          {ticks.map((f) => (
            <div key={f} className="absolute bottom-0 h-2 w-px bg-ed-muted/40" style={{ left: `${toPercent(f)}%` }}>
              <span className="absolute bottom-2.5 -translate-x-1/2 font-mono text-[9px] text-ed-muted">{f}</span>
            </div>
          ))}
        </div>

        {/* Track area: object animation + audio lanes */}
        <div className="relative flex-1">
          {ticks.map((f) => (
            <div key={f} className="absolute inset-y-0 w-px bg-white/[0.03]" style={{ left: `${toPercent(f)}%` }} />
          ))}
          <div className="absolute inset-0 overflow-y-auto">
            {selected ? (
              <TimelineTracks obj={selected} range={{ frameStart, span }} />
            ) : (
              <div className="h-6 pl-1 text-[9px] leading-6 text-ed-muted/70">Select an object to see its keyframes</div>
            )}
            <AudioTracks range={{ frameStart, span }} />
          </div>
        </div>

        {/* Playhead spans ruler + tracks */}
        <div className="pointer-events-none absolute inset-x-3 bottom-2 top-0">
          <div className="absolute inset-y-0 w-px bg-ed-accent-bright" style={{ left: `${toPercent(currentFrame)}%` }}>
            <span className="absolute top-0.5 -translate-x-1/2 rounded-sm bg-ed-accent px-1 font-mono text-[9px] text-white">
              {currentFrame}
            </span>
          </div>
        </div>
      </div>
    </Panel>
  );
}
