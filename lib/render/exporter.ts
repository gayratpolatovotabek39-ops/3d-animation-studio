import type { RootState } from "@react-three/fiber";
import { Vector2, type Object3D, type PerspectiveCamera } from "three";
import { loadModelAsset } from "@/lib/models/modelLoader";
import { useAssetStore } from "@/store/assetStore";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";
import { getSceneCamera, renderState, tickEffects } from "./renderClock";
import { WebmMuxer } from "./webmMuxer";
import { encodeOpus, hasAudio, mixRange, SpatialRecorder } from "@/lib/audio/mixdown";

/**
 * Final render / export. Frames are rendered from the active scene camera
 * (or the viewport view) with every editor helper hidden, then saved as PNG
 * or encoded to video.
 *
 * Video is rendered OFFLINE: frame by frame, each with an exact timestamp,
 * so a slow computer only takes longer — the video itself stays smooth.
 */

let getThree: (() => RootState) | null = null;
/** Called from inside the <Canvas> so the exporter can reach the renderer. */
export function registerThree(get: (() => RootState) | null) {
  getThree = get;
}

export interface RenderSize {
  id: string;
  label: string;
  width: number;
  height: number;
}

export const RENDER_SIZES: RenderSize[] = [
  { id: "720p", label: "HD 1280×720", width: 1280, height: 720 },
  { id: "1080p", label: "Full HD 1920×1080", width: 1920, height: 1080 },
  { id: "shorts720", label: "Shorts 720×1280 (vertical, light)", width: 720, height: 1280 },
  { id: "shorts", label: "Shorts 1080×1920 (vertical)", width: 1080, height: 1920 },
  { id: "square", label: "Square 1080×1080", width: 1080, height: 1080 },
];

export type RenderQuality = "draft" | "normal" | "high";

export const QUALITY_OPTIONS: { id: RenderQuality; label: string; hint: string }[] = [
  { id: "draft", label: "Draft", hint: "Half size, fastest — for checking timing" },
  { id: "normal", label: "Normal", hint: "Full size" },
  { id: "high", label: "High", hint: "Full size + 2× anti-aliasing (smooth edges, slower)" },
];

const QUALITY = {
  draft: { scale: 0.5, supersample: 1 },
  normal: { scale: 1, supersample: 1 },
  high: { scale: 1, supersample: 2 },
} as const;

/** Waits for React to apply a store change (rAF, with a timeout for hidden tabs). */
const settle = async () => {
  for (let i = 0; i < 2; i++)
    await Promise.race([
      new Promise<void>((r) => requestAnimationFrame(() => r())),
      new Promise<void>((r) => setTimeout(r, 60)),
    ]);
};

/** Hide editor-only things; returns a function that restores them. */
async function enterRenderMode(): Promise<() => void> {
  const ed = useEditorStore.getState();
  const sel = useSelectionStore.getState();
  const saved = { grid: ed.showGrid, gizmo: ed.showGizmo, selected: sel.selectedId };
  ed.setPlaying(false);
  ed.setDrawingPathFor(null);
  sel.select(null);
  if (saved.grid) ed.toggleGrid();
  if (saved.gizmo) ed.toggleGizmo();
  await settle();

  const { scene } = getThree!();
  const hidden: Object3D[] = [];
  scene.traverse((o) => {
    if (o.userData.editorOnly && o.visible) {
      o.visible = false;
      hidden.push(o);
    }
  });

  return () => {
    hidden.forEach((o) => (o.visible = true));
    const e = useEditorStore.getState();
    if (saved.grid && !e.showGrid) e.toggleGrid();
    if (saved.gizmo && !e.showGizmo) e.toggleGizmo();
    useSelectionStore.getState().select(saved.selected);
    getThree?.().invalidate();
  };
}

/** The camera currently shown in the viewport (the listener for live 3D sound), if the viewport is up. */
export function viewportCamera(): PerspectiveCamera | null {
  return getThree ? (getThree().camera as PerspectiveCamera) : null;
}

/** The camera to render from: the scene's active camera, else the viewport view. */
export function renderCamera(): PerspectiveCamera {
  const active = getSceneCamera(useSceneStore.getState().world.activeCamera);
  return active ?? (getThree!().camera as PerspectiveCamera);
}

/** Renders frames at a fixed size into a 2D canvas, then puts the viewport back. */
function createFrameRenderer(size: RenderSize, quality: RenderQuality) {
  const { gl, scene } = getThree!();
  const q = QUALITY[quality];
  const w = Math.round((size.width * q.scale) / 2) * 2; // encoders want even sizes
  const h = Math.round((size.height * q.scale) / 2) * 2;
  const out = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const ctx = out.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";

  const prevPixelRatio = gl.getPixelRatio();
  const prevSize = gl.getSize(new Vector2());
  gl.setPixelRatio(1);
  gl.setSize(w * q.supersample, h * q.supersample, false);

  return {
    canvas: out,
    width: w,
    height: h,
    draw() {
      // Own camera copy so the viewport/scene camera keeps its aspect.
      const cam = renderCamera().clone() as PerspectiveCamera;
      renderCamera().getWorldPosition(cam.position);
      renderCamera().getWorldQuaternion(cam.quaternion);
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
      gl.render(scene, cam);
      // Copy (and downscale when supersampling) in the same task — the WebGL
      // buffer is cleared after compositing.
      ctx.drawImage(gl.domElement, 0, 0, w * q.supersample, h * q.supersample, 0, 0, w, h);
    },
    dispose() {
      gl.setPixelRatio(prevPixelRatio);
      gl.setSize(prevSize.x, prevSize.y, false);
    },
  };
}

function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement("a"), { href: url, download: fileName }).click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const baseName = () => useEditorStore.getState().projectName.replace(/[\\/:*?"<>|]+/g, "_") || "render";

/** Make sure every imported model in the scene has finished loading. */
async function preloadModels() {
  const models = useAssetStore.getState().models;
  const used = new Set(
    Object.values(useSceneStore.getState().objects).flatMap((o) => (o.type === "model" ? [o.modelId] : [])),
  );
  await Promise.all([...used].map((id) => models[id] && loadModelAsset(models[id])));
  await settle();
}

/** Render the current frame to a PNG download. */
export async function renderImage(size: RenderSize, quality: RenderQuality) {
  if (!getThree) throw new Error("The viewport is not ready yet. Reload the page.");
  await preloadModels();
  const restore = await enterRenderMode();
  const r = createFrameRenderer(size, quality);
  try {
    r.draw();
    const blob = await new Promise<Blob | null>((res) => r.canvas.toBlob(res, "image/png"));
    if (!blob) throw new Error("Could not create the image.");
    saveBlob(blob, `${baseName()}_frame${useEditorStore.getState().currentFrame}.png`);
  } finally {
    r.dispose();
    restore();
  }
}

/** Encoder settings this browser supports for frame-by-frame video. */
async function pickEncoder(width: number, height: number, fps: number) {
  if (typeof VideoEncoder === "undefined") return null;
  const bitrate = Math.round(width * height * fps * 0.25); // ~12 Mbps at 1080p24
  for (const [codec, codecId] of [
    ["vp09.00.40.08", "V_VP9"],
    ["vp8", "V_VP8"],
  ] as const) {
    const config: VideoEncoderConfig = { codec, width, height, bitrate, framerate: fps, latencyMode: "quality" };
    if ((await VideoEncoder.isConfigSupported(config)).supported) return { config, codecId };
  }
  return null;
}

export function canRenderVideo() {
  return typeof VideoEncoder !== "undefined";
}

export interface AnimationRenderOptions {
  size: RenderSize;
  quality: RenderQuality;
  start: number;
  end: number;
  onProgress: (done: number, total: number) => void;
  signal: AbortSignal;
}

/** What happened to the soundtrack of a rendered video. */
export type SoundtrackResult = "none" | "added" | "unsupported";

/**
 * Render the frame range to a WebM video, frame by frame. When the project has
 * sound (timeline clips or event sounds), the soundtrack is mixed offline from
 * the same frames and added as an Opus track, so picture and sound stay in sync.
 */
export async function renderAnimation({ size, quality, start, end, onProgress, signal }: AnimationRenderOptions): Promise<SoundtrackResult> {
  if (!getThree) throw new Error("The viewport is not ready yet. Reload the page.");
  const ed = useEditorStore.getState();
  const fps = ed.fps;
  const startFrame = ed.currentFrame;
  const total = end - start + 1;

  await preloadModels();
  const restore = await enterRenderMode();
  const r = createFrameRenderer(size, quality);
  renderState.offline = true;
  let encoder: VideoEncoder | null = null;
  const withSound = hasAudio(start, end, fps);
  const spatial = withSound ? new SpatialRecorder() : null;
  let soundtrack: SoundtrackResult = "none";

  try {
    const picked = await pickEncoder(r.width, r.height, fps);
    if (!picked) throw new Error("This browser cannot encode video. Please use Chrome or Edge.");
    const muxer = new WebmMuxer(picked.codecId, r.width, r.height);
    let failure: Error | null = null;
    encoder = new VideoEncoder({
      output: (chunk) => muxer.addChunk(chunk),
      error: (e) => (failure = e instanceof Error ? e : new Error(String(e))),
    });
    encoder.configure(picked.config);

    const frameUs = 1_000_000 / fps;
    for (let i = 0; i < total; i++) {
      if (signal.aborted) break;
      if (failure) throw failure;
      const frame = start + i;
      useEditorStore.getState().setFrame(frame);
      await settle(); // React applies keyframes, paths, cameras, model animation
      tickEffects((frame - 1) / fps); // light effects follow the timeline, not the clock
      r.draw();
      spatial?.sample(frame, renderCamera()); // where 3D sounds are, as seen from the render camera
      const vf = new VideoFrame(r.canvas, { timestamp: Math.round(i * frameUs), duration: Math.round(frameUs) });
      encoder.encode(vf, { keyFrame: i % (fps * 2) === 0 });
      vf.close();
      onProgress(i + 1, total);
      // Don't let a slow encoder pile up frames in memory.
      while (encoder.encodeQueueSize > 4) await new Promise((res) => setTimeout(res, 10));
    }
    await encoder.flush();
    if (failure) throw failure;
    if (withSound && !signal.aborted) {
      const mix = await mixRange(start, end, fps, renderCamera(), spatial ?? undefined);
      soundtrack = (await encodeOpus(mix, (chunk, meta) => muxer.addAudioChunk(chunk, meta))) ? "added" : "unsupported";
    }
    if (!signal.aborted) saveBlob(muxer.finalize((total / fps) * 1000), `${baseName()}.webm`);
  } finally {
    if (encoder && encoder.state !== "closed") encoder.close();
    renderState.offline = false;
    r.dispose();
    useEditorStore.getState().setFrame(startFrame);
    restore();
  }
  return soundtrack;
}
