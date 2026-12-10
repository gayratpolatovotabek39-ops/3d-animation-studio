"use client";

import { useRef, useState } from "react";
import { Clapperboard, Image as ImageIcon, Loader2, X } from "lucide-react";
import {
  canRenderVideo,
  QUALITY_OPTIONS,
  RENDER_SIZES,
  renderAnimation,
  renderImage,
  type RenderQuality,
} from "@/lib/render/exporter";
import { useSceneStore } from "@/store/sceneStore";
import { useEditorStore } from "@/store/editorStore";

/** Wall-clock time for the ETA (kept outside the component: it is only called from event handlers). */
const now = () => performance.now();

const field =
  "h-7 rounded bg-ed-field px-2 text-xs text-ed-text outline-none ring-ed-accent focus:ring-1 disabled:opacity-60";

/** Render Image / Render Animation dialog (Render menu, F12 / Ctrl+F12). */
export function RenderDialog() {
  const mode = useEditorStore((s) => s.renderDialog);
  const close = useEditorStore((s) => s.setRenderDialog);
  const frameStart = useEditorStore((s) => s.frameStart);
  const frameEnd = useEditorStore((s) => s.frameEnd);
  const fps = useEditorStore((s) => s.fps);
  const [sizeId, setSizeId] = useState("1080p");
  const [quality, setQuality] = useState<RenderQuality>("normal");
  const cameraName = useSceneStore((s) => (s.world.activeCamera ? s.objects[s.world.activeCamera]?.name : undefined));
  const startedAt = useRef(0);
  const [range, setRange] = useState<{ start: number; end: number } | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number; eta: number | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const abort = useRef<AbortController | null>(null);

  if (!mode) return null;
  const size = RENDER_SIZES.find((s) => s.id === sizeId) ?? RENDER_SIZES[0];
  const start = range?.start ?? frameStart;
  const end = range?.end ?? frameEnd;
  const videoOk = canRenderVideo();
  const seconds = (end - start + 1) / fps;

  const run = async () => {
    setBusy(true);
    setError(null);
    setProgress(null);
    try {
      if (mode === "image") {
        await renderImage(size, quality);
        close(null);
      } else {
        abort.current = new AbortController();
        startedAt.current = now();
        const soundtrack = await renderAnimation({
          size,
          quality,
          start,
          end,
          signal: abort.current.signal,
          onProgress: (done, total) => {
            const perFrame = (performance.now() - startedAt.current) / done;
            const eta = done > 3 && done < total ? Math.ceil((perFrame * (total - done)) / 1000) : null;
            setProgress({ done, total, eta });
          },
        });
        if (soundtrack === "unsupported") setError("The video was saved WITHOUT sound: this browser can't encode audio. Use Chrome or Edge, or export the soundtrack as WAV (Properties → Audio).");
        else if (!abort.current.signal.aborted) close(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Render failed.");
    } finally {
      setBusy(false);
      abort.current = null;
    }
  };

  const Icon = mode === "image" ? ImageIcon : Clapperboard;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" role="dialog" aria-modal="true">
      <div className="w-[360px] rounded-lg border border-ed-border bg-ed-panel shadow-2xl">
        <div className="flex items-center gap-2 border-b border-ed-border px-3 py-2">
          <Icon size={15} className="text-ed-accent-bright" />
          <h2 className="flex-1 text-sm font-medium text-ed-text">
            {mode === "image" ? "Render Image" : "Render Animation"}
          </h2>
          <button
            type="button"
            aria-label="Close"
            disabled={busy}
            onClick={() => close(null)}
            className="rounded p-1 text-ed-muted hover:bg-ed-hover hover:text-ed-text disabled:opacity-40"
          >
            <X size={14} />
          </button>
        </div>

        <div className="flex flex-col gap-3 p-3 text-xs text-ed-text">
          <div className="flex flex-col gap-1">
            <span className="text-ed-muted">Format</span>
            <div className="grid grid-cols-3 gap-1">
              {[
                { label: "16:9 YouTube", id: "1080p", match: (w: number, h: number) => w > h },
                { label: "9:16 Shorts", id: "shorts", match: (w: number, h: number) => w < h },
                { label: "1:1 Square", id: "square", match: (w: number, h: number) => w === h },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  disabled={busy}
                  onClick={() => setSizeId(f.id)}
                  className={`h-7 rounded text-[11px] ${
                    f.match(size.width, size.height) ? "bg-ed-accent text-white" : "bg-ed-field hover:bg-ed-hover"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-ed-muted">Resolution</span>
            <select className={field} value={sizeId} disabled={busy} onChange={(e) => setSizeId(e.target.value)}>
              {RENDER_SIZES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-ed-muted">Quality</span>
            <select
              className={field}
              value={quality}
              disabled={busy}
              onChange={(e) => setQuality(e.target.value as RenderQuality)}
            >
              {QUALITY_OPTIONS.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.label} — {q.hint}
                </option>
              ))}
            </select>
          </label>

          <p className="text-[11px] text-ed-muted">
            Camera: <span className="text-ed-text">{cameraName ?? "viewport view (no active camera)"}</span>
          </p>

          {mode === "animation" && (
            <>
              <div className="grid grid-cols-2 gap-2">
                {(["start", "end"] as const).map((k) => (
                  <label key={k} className="flex flex-col gap-1">
                    <span className="text-ed-muted">{k === "start" ? "Start frame" : "End frame"}</span>
                    <input
                      type="number"
                      className={field}
                      disabled={busy}
                      value={k === "start" ? start : end}
                      onChange={(e) => {
                        const v = Math.round(Number(e.target.value));
                        if (Number.isFinite(v)) setRange({ start, end, [k]: v });
                      }}
                    />
                  </label>
                ))}
              </div>
              <p className="text-[11px] text-ed-muted">
                {end - start + 1} frames · {seconds.toFixed(1)} s at {fps} fps · {videoOk ? "WebM (VP9)" : "no video support"}
              </p>
              <p className="text-[10px] leading-relaxed text-ed-muted">
                Frame-by-frame render: a slow computer just takes longer, the video stays smooth. Tip: try Draft first
                to check timing, then render Normal or High.
              </p>
            </>
          )}

          {mode === "image" && (
            <p className="text-[11px] text-ed-muted">Renders the current frame from the viewport camera as PNG.</p>
          )}

          {progress && (
            <div>
              <div className="h-1.5 overflow-hidden rounded bg-ed-field">
                <div
                  className="h-full bg-ed-accent transition-[width]"
                  style={{ width: `${(progress.done / progress.total) * 100}%` }}
                />
              </div>
              <p className="mt-1 text-[10px] text-ed-muted">
                Frame {progress.done} / {progress.total}
                {progress.eta !== null && ` · about ${progress.eta} s left`}
              </p>
            </div>
          )}
          {error && <p className="text-[11px] text-red-300">{error}</p>}

          <div className="flex justify-end gap-2">
            {busy && mode === "animation" ? (
              <button
                type="button"
                className="h-7 rounded bg-ed-field px-3 hover:bg-red-500/30"
                onClick={() => abort.current?.abort()}
              >
                Cancel
              </button>
            ) : (
              <button type="button" className="h-7 rounded bg-ed-field px-3 hover:bg-ed-hover" onClick={() => close(null)}>
                Close
              </button>
            )}
            <button
              type="button"
              disabled={busy || end < start || (mode === "animation" && !videoOk)}
              onClick={run}
              className="flex h-7 items-center gap-1.5 rounded bg-ed-accent px-3 font-medium text-white hover:brightness-110 disabled:opacity-50"
            >
              {busy && <Loader2 size={13} className="animate-spin" />}
              {busy ? "Rendering…" : "Render"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
