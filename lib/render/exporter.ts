import type { RootState } from "@react-three/fiber";
import { Vector2, type Light, type LightShadow, type Mesh, type Object3D, type PerspectiveCamera, type Texture } from "three";
import { loadModelAsset } from "@/lib/models/modelLoader";
import { useAssetStore } from "@/store/assetStore";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";
import { BloomRenderer } from "./bloom";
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
  { id: "1440p", label: "2K QHD 2560×1440", width: 2560, height: 1440 },
  { id: "2160p", label: "4K UHD 3840×2160 (slow)", width: 3840, height: 2160 },
  { id: "shorts720", label: "Shorts 720×1280 (vertical, light)", width: 720, height: 1280 },
  { id: "shorts", label: "Shorts 1080×1920 (vertical)", width: 1080, height: 1920 },
  { id: "shorts1440", label: "Shorts 1440×2560 (vertical, sharp)", width: 1440, height: 2560 },
  { id: "square", label: "Square 1080×1080", width: 1080, height: 1080 },
];

export type RenderQuality = "draft" | "normal" | "high" | "ultra" | "max";

export const QUALITY_OPTIONS: { id: RenderQuality; label: string; hint: string }[] = [
  { id: "draft", label: "Draft", hint: "Half size, fastest — for checking timing" },
  { id: "normal", label: "Normal", hint: "Full size" },
  { id: "high", label: "High", hint: "Full size + 2× anti-aliasing (smooth edges, slower)" },
  { id: "ultra", label: "Ultra", hint: "3× anti-aliasing, sharp 4K shadows, sharper textures, higher bitrate" },
  { id: "max", label: "Maximum", hint: "4× anti-aliasing, 8K shadows, top bitrate — slowest, best for the final video" },
];

/**
 * supersample: render N× larger, then shrink (smooth edges, fine detail).
 * shadow: shadow map size while rendering (sharper shadows; 0 = keep the viewport's).
 * bitrate: bits per pixel per frame for video.
 */
const QUALITY: Record<RenderQuality, { scale: number; supersample: number; shadow: number; bitrate: number }> = {
  draft: { scale: 0.5, supersample: 1, shadow: 0, bitrate: 0.2 },
  normal: { scale: 1, supersample: 1, shadow: 0, bitrate: 0.25 },
  high: { scale: 1, supersample: 2, shadow: 0, bitrate: 0.3 },
  ultra: { scale: 1, supersample: 3, shadow: 4096, bitrate: 0.45 },
  max: { scale: 1, supersample: 4, shadow: 8192, bitrate: 0.6 },
};

/**
 * Sharper shadows and textures for the final render; returns a function that
 * puts the viewport's (lighter) settings back.
 */
function boostScene(quality: RenderQuality): () => void {
  const q = QUALITY[quality];
  if (!q.shadow) return () => {};
  const { gl, scene } = getThree!();
  const maxTex = gl.capabilities.maxTextureSize;
  const shadow = Math.min(q.shadow, maxTex);
  const aniso = gl.capabilities.getMaxAnisotropy();
  const undo: (() => void)[] = [];
  scene.traverse((o) => {
    const light = o as Light & { shadow?: LightShadow };
    if (light.isLight && light.shadow && light.castShadow) {
      const s = light.shadow;
      const old = s.mapSize.clone();
      s.mapSize.set(shadow, shadow);
      s.map?.dispose();
      s.map = null;
      undo.push(() => {
        s.mapSize.copy(old);
        s.map?.dispose();
        s.map = null;
      });
    }
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      for (const key of ["map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap"] as const) {
        const t = (m as unknown as Record<string, Texture | null | undefined>)[key];
        if (!t || t.anisotropy >= aniso) continue;
        const old = t.anisotropy;
        t.anisotropy = aniso;
        t.needsUpdate = true;
        undo.push(() => {
          t.anisotropy = old;
          t.needsUpdate = true;
        });
      }
    }
  });
  return () => undo.forEach((u) => u());
}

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
  const q0 = QUALITY[quality];
  const w = Math.round((size.width * q0.scale) / 2) * 2; // encoders want even sizes
  const h = Math.round((size.height * q0.scale) / 2) * 2;
  // Big supersampling at 4K would need gigabytes of GPU memory: stay within
  // the GPU's texture limit and ~64 million rendered pixels.
  const limit = Math.min(gl.capabilities.maxTextureSize, 16384);
  const supersample = Math.max(
    1,
    Math.min(q0.supersample, Math.floor(limit / Math.max(w, h)), Math.floor(Math.sqrt(64e6 / (w * h)))),
  );
  const q = { ...q0, supersample };
  const out = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const ctx = out.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  // Shrinking 3–4× in one step skips pixels; halve in steps instead (like mipmaps).
  const steps: HTMLCanvasElement[] = [];
  for (let k = supersample; k > 2; k = Math.ceil(k / 2)) {
    steps.push(Object.assign(document.createElement("canvas"), { width: Math.ceil((w * k) / 2), height: Math.ceil((h * k) / 2) }));
  }
  const unboost = boostScene(quality);

  const prevPixelRatio = gl.getPixelRatio();
  const prevSize = gl.getSize(new Vector2());
  gl.setPixelRatio(1);
  gl.setSize(w * q.supersample, h * q.supersample, false);
  // Bloom settings are read when the render starts.
  const { bloom: bloomSettings, grade } = useSceneStore.getState().world;
  const bloom = bloomSettings?.enabled || grade?.enabled ? new BloomRenderer(gl) : null;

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
      if (bloom) {
        const ed = useEditorStore.getState();
        bloom.render(scene, cam, w * q.supersample, h * q.supersample, bloomSettings, grade, ed.currentFrame / ed.fps);
      }
      else gl.render(scene, cam);
      // Copy (and downscale when supersampling) in the same task — the WebGL
      // buffer is cleared after compositing.
      let src: CanvasImageSource = gl.domElement;
      let sw = w * q.supersample, sh = h * q.supersample;
      for (const c of steps) {
        const c2 = c.getContext("2d")!;
        c2.imageSmoothingQuality = "high";
        c2.drawImage(src, 0, 0, sw, sh, 0, 0, c.width, c.height);
        src = c;
        sw = c.width;
        sh = c.height;
      }
      ctx.drawImage(src, 0, 0, sw, sh, 0, 0, w, h);
    },
    /** Bits per pixel per frame for the video encoder. */
    bitrate: q.bitrate,
    dispose() {
      unboost();
      bloom?.dispose();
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
async function pickEncoder(width: number, height: number, fps: number, bitsPerPixel = 0.25) {
  if (typeof VideoEncoder === "undefined") return null;
  const bitrate = Math.round(width * height * fps * bitsPerPixel); // 0.25 ≈ 12 Mbps at 1080p24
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
    const picked = await pickEncoder(r.width, r.height, fps, r.bitrate);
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
