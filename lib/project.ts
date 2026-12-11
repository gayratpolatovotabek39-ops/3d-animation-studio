import { useAssetStore } from "@/store/assetStore";
import { useEditorStore } from "@/store/editorStore";
import { createDefaultScene, useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";
import { getBlob, pruneBlobs, putBlob } from "@/lib/models/blobStore";
import { moveInlineSourcesToBlobs } from "@/lib/models/modelLoader";
import type { ModelAsset, SceneObject, TextureAsset, WorldSettings } from "@/types/scene";

/**
 * Save / load. A project is one file holding the scene, the timeline settings
 * and every user asset, so it opens anywhere with nothing else needed.
 *
 * Without imported models it is plain JSON (.studio.json). With them it is a
 * bundle (.studio): "STUDIOPK", a uint32 header length, the JSON header, then
 * the model files' bytes back to back. Model files can be up to 1 GB, too big
 * for a JSON string, so they are never base64-encoded; opening reads only the
 * header and hands slices of the file to browser storage.
 */

const FORMAT = "3d-animation-studio";
const VERSION = 1;
export const PROJECT_EXT = ".studio.json";
export const BUNDLE_EXT = ".studio";
const MAGIC = "STUDIOPK";

interface BundleEntry {
  id: string;
  /** Bytes from the end of the header. */
  offset: number;
  size: number;
}

export interface ProjectFile {
  format: typeof FORMAT;
  version: number;
  name: string;
  savedAt: string;
  scene: { objects: Record<string, SceneObject>; order: string[]; world: WorldSettings };
  timeline: { frameStart: number; frameEnd: number; fps: number };
  assets: { textures: TextureAsset[]; models: ModelAsset[] };
}

export function serializeProject(): ProjectFile {
  const { objects, order, world } = useSceneStore.getState();
  const ed = useEditorStore.getState();
  const { textures, models } = useAssetStore.getState();
  return {
    format: FORMAT,
    version: VERSION,
    name: ed.projectName,
    savedAt: new Date().toISOString(),
    scene: { objects, order, world },
    timeline: { frameStart: ed.frameStart, frameEnd: ed.frameEnd, fps: ed.fps },
    assets: { textures: Object.values(textures).filter((t) => t.kind === "image"), models: Object.values(models) },
  };
}

/** Blob ids a project's models use. */
function blobIds(models: ModelAsset[] | undefined): string[] {
  return [...new Set((models ?? []).flatMap((m) => m.sources.flatMap((s) => (s.blobId ? [s.blobId] : []))))];
}

/** applyProject, after moving old data-URL models into blob storage. */
export async function openProjectData(data: unknown) {
  const p = data as Partial<ProjectFile> | null;
  if (p?.assets && Array.isArray(p.assets.models)) {
    p.assets = { ...p.assets, models: await moveInlineSourcesToBlobs(p.assets.models) };
  }
  applyProject(p);
}

/** Put a project into the editor. Throws with a readable message if it isn't one. */
export function applyProject(data: unknown) {
  const p = data as Partial<ProjectFile> | null;
  if (!p || p.format !== FORMAT || !p.scene?.objects || !Array.isArray(p.scene.order)) {
    throw new Error("This is not a 3D Animation Studio project file.");
  }
  if ((p.version ?? 0) > VERSION) throw new Error("This project was saved by a newer version of the editor.");

  const ed = useEditorStore.getState();
  ed.setPlaying(false);
  ed.setDrawingPathFor(null);
  useSelectionStore.getState().select(null);
  // Assets first, so objects referencing them render immediately.
  useAssetStore.getState().loadAssets(p.assets?.textures ?? [], p.assets?.models ?? []);
  const def = createDefaultScene();
  useSceneStore.getState().loadScene({
    objects: p.scene.objects,
    // Drop dangling ids from damaged files.
    order: p.scene.order.filter((id) => p.scene!.objects[id]),
    world: { ...def.world, ...p.scene.world, fog: { ...def.world.fog, ...p.scene.world?.fog } },
  });
  const t = p.timeline;
  if (t) {
    useEditorStore.setState({ fps: t.fps || 24 });
    ed.setFrameRange(t.frameStart ?? 1, t.frameEnd ?? 250);
  }
  ed.setProjectName(p.name || "Untitled");
  ed.setFrame(useEditorStore.getState().frameStart);
}

export function newProject() {
  const ed = useEditorStore.getState();
  ed.setPlaying(false);
  ed.setDrawingPathFor(null);
  useSelectionStore.getState().select(null);
  useAssetStore.getState().loadAssets([], []);
  useSceneStore.getState().loadScene(createDefaultScene());
  useEditorStore.setState({ fps: 24 });
  ed.setFrameRange(1, 250);
  ed.setFrame(1);
  ed.setProjectName("Untitled");
  fileHandle = null;
}

// ---------- files ----------

interface SaveHandle {
  createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }>;
  name: string;
}
type SavePicker = (opts: object) => Promise<SaveHandle>;

/** File handle from the last Save As (Chrome/Edge), so Ctrl+S overwrites the same file. */
let fileHandle: SaveHandle | null = null;

const safeName = (name: string) => name.replace(/[\\/:*?"<>|]+/g, "_").trim() || "project";

/** The project as a file: JSON, or a bundle when it has imported models. */
async function toBlob(): Promise<{ blob: Blob; bundled: boolean }> {
  const project = serializeProject();
  const ids = blobIds(project.assets.models);
  if (!ids.length) return { blob: new Blob([JSON.stringify(project)], { type: "application/json" }), bundled: false };

  const blobs = await Promise.all(ids.map(getBlob));
  let offset = 0;
  const bundle: BundleEntry[] = ids.map((id, i) => {
    const e = { id, offset, size: blobs[i].size };
    offset += blobs[i].size;
    return e;
  });
  const header = new TextEncoder().encode(JSON.stringify({ ...project, bundle }));
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, header.length, true);
  // Blob parts are referenced, not copied, so a 1 GB model costs no extra memory here.
  return { blob: new Blob([MAGIC, len, header, ...blobs], { type: "application/octet-stream" }), bundled: true };
}

/** Read a project file (JSON or bundle); bundled models go to browser storage. */
async function readProjectFile(file: Blob): Promise<unknown> {
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (head.length < 12 || new TextDecoder().decode(head.subarray(0, 8)) !== MAGIC) return JSON.parse(await file.text());
  const len = new DataView(head.buffer).getUint32(8, true);
  const data = JSON.parse(await file.slice(12, 12 + len).text()) as Partial<ProjectFile> & { bundle?: BundleEntry[] };
  const start = 12 + len;
  for (const e of data.bundle ?? []) {
    if (start + e.offset + e.size > file.size) throw new Error("The project file is incomplete (a model is cut off).");
    await putBlob(file.slice(start + e.offset, start + e.offset + e.size), e.id);
  }
  delete data.bundle;
  return data;
}

function download(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: fileName });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Save: overwrite the current file when the browser allows it, otherwise download. */
export async function saveProject(saveAs = false) {
  const picker = (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
  const name = safeName(useEditorStore.getState().projectName);
  if (!picker) {
    const { blob, bundled } = await toBlob();
    return download(blob, `${name}${bundled ? BUNDLE_EXT : PROJECT_EXT}`);
  }

  try {
    const bundled = blobIds(Object.values(useAssetStore.getState().models)).length > 0;
    if (!fileHandle || saveAs) {
      fileHandle = await picker({
        suggestedName: `${name}${bundled ? BUNDLE_EXT : PROJECT_EXT}`,
        types: [
          {
            description: "Studio project",
            accept: bundled ? { "application/octet-stream": [BUNDLE_EXT] } : { "application/json": [".json"] },
          },
        ],
      });
      useEditorStore.getState().setProjectName(fileHandle.name.replace(/\.studio(\.json)?$|\.json$/i, ""));
    }
    const { blob } = await toBlob();
    const w = await fileHandle.createWritable();
    await w.write(blob);
    await w.close();
  } catch (err) {
    if ((err as DOMException)?.name !== "AbortError") throw err; // user cancelled the dialog
  }
}

/** Ask for a project file and open it. Resolves false if the user cancelled. */
export function openProjectFile(): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const input = Object.assign(document.createElement("input"), { type: "file", accept: `.json,${BUNDLE_EXT}` });
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return resolve(false);
      try {
        await openProjectData(await readProjectFile(file));
        fileHandle = null;
        resolve(true);
      } catch (err) {
        reject(err instanceof SyntaxError ? new Error("The file is damaged (not valid JSON).") : err);
      }
    };
    input.click();
  });
}

/** Free browser storage taken by model files the open project no longer uses. */
export function pruneUnusedModels() {
  return pruneBlobs(new Set(blobIds(Object.values(useAssetStore.getState().models))));
}

// ---------- autosave (IndexedDB: has room for models, unlike localStorage) ----------

const DB = "studio-autosave", STORE = "projects", KEY = "last";

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function autosave() {
  const d = await db();
  await new Promise<void>((resolve, reject) => {
    const tx = d.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(serializeProject(), KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  d.close();
}

export async function loadAutosave(): Promise<ProjectFile | null> {
  const d = await db();
  const result = await new Promise<ProjectFile | null>((resolve, reject) => {
    const req = d.transaction(STORE).objectStore(STORE).get(KEY);
    req.onsuccess = () => resolve((req.result as ProjectFile) ?? null);
    req.onerror = () => reject(req.error);
  });
  d.close();
  return result;
}
