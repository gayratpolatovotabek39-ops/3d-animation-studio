import { clearHistory } from "@/lib/history";
import { upgradeLibraryAssets } from "@/lib/models/upgradeAssets";
import { useAssetStore } from "@/store/assetStore";
import { audioSnapshot, useAudioStore } from "@/store/audioStore";
import type { AudioProject } from "@/types/audio";
import { useEditorStore } from "@/store/editorStore";
import { createDefaultScene, useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";
import { mapModelFiles } from "@/lib/modelFiles";
import { dataUrlJsonParts, LARGE_PROJECT_BYTES, readLargeProjectFile } from "@/lib/projectBlobs";
import type { ModelAsset, MotionAsset, SceneObject, TextureAsset, WorldSettings } from "@/types/scene";

/**
 * Save / load. A project is one JSON file holding the scene, the timeline
 * settings and every user asset (image textures and models as data URLs),
 * so it opens anywhere with nothing else needed.
 */

const FORMAT = "3d-animation-studio";
const VERSION = 1;
export const PROJECT_EXT = ".studio.json";

export interface ProjectFile {
  format: typeof FORMAT;
  version: number;
  name: string;
  savedAt: string;
  scene: { objects: Record<string, SceneObject>; order: string[]; world: WorldSettings };
  timeline: { frameStart: number; frameEnd: number; fps: number };
  assets: { textures: TextureAsset[]; models: ModelAsset[]; motions?: MotionAsset[] };
  /** Sound clips, imported sounds, event sounds and the mixer (optional: older files have none). */
  audio?: AudioProject;
}

export function serializeProject(): ProjectFile {
  const { objects, order, world } = useSceneStore.getState();
  const ed = useEditorStore.getState();
  const { textures, models, motions } = useAssetStore.getState();
  return {
    format: FORMAT,
    version: VERSION,
    name: ed.projectName,
    savedAt: new Date().toISOString(),
    scene: { objects, order, world },
    timeline: { frameStart: ed.frameStart, frameEnd: ed.frameEnd, fps: ed.fps },
    assets: {
      textures: Object.values(textures).filter((t) => t.kind === "image"),
      models: Object.values(models),
      motions: Object.values(motions),
    },
    audio: audioSnapshot(),
  };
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
  useAssetStore.getState().loadAssets(p.assets?.textures ?? [], p.assets?.models ?? [], p.assets?.motions ?? []);
  void upgradeLibraryAssets();
  const def = createDefaultScene();
  useSceneStore.getState().loadScene({
    objects: p.scene.objects,
    // Drop dangling ids from damaged files.
    order: p.scene.order.filter((id) => p.scene!.objects[id]),
    world: { ...def.world, ...p.scene.world, fog: { ...def.world.fog, ...p.scene.world?.fog } },
  });
  useAudioStore.getState().loadAudio(p.audio);
  const t = p.timeline;
  if (t) {
    useEditorStore.setState({ fps: t.fps || 24 });
    ed.setFrameRange(t.frameStart ?? 1, t.frameEnd ?? 250);
  }
  ed.setProjectName(p.name || "Untitled");
  ed.setFrame(useEditorStore.getState().frameStart);
  clearHistory(); // undo must not step back into the previous project
}

export function newProject() {
  const ed = useEditorStore.getState();
  ed.setPlaying(false);
  ed.setDrawingPathFor(null);
  useSelectionStore.getState().select(null);
  useAssetStore.getState().loadAssets([], []);
  useSceneStore.getState().loadScene(createDefaultScene());
  useAudioStore.getState().loadAudio(undefined);
  useEditorStore.setState({ fps: 24 });
  ed.setFrameRange(1, 250);
  ed.setFrame(1);
  ed.setProjectName("Untitled");
  fileHandle = null;
  clearHistory();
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

/** Placeholder for an in-memory (blob:) model while the project JSON is written. */
const slot = (i: number) => `__BLOB_${i}__`;

/**
 * The project file. Models imported this session live in memory as blob: URLs;
 * they are embedded as base64 data URLs, written piece by piece so even a
 * 1 GB model never has to exist as one giant string.
 */
async function toBlob() {
  const project = serializeProject();
  const blobUrls: string[] = [];
  // Model files and saved weight repairs (in memory as blob: URLs) become placeholders.
  project.assets.models = await Promise.all(
    project.assets.models.map((m) =>
      mapModelFiles(m, (src) => {
        if (!src.startsWith("blob:")) return src;
        blobUrls.push(src);
        return slot(blobUrls.length - 1);
      }),
    ),
  );
  const pieces = JSON.stringify(project).split(/"(__BLOB_\d+__)"/);
  const parts: BlobPart[] = [];
  for (let i = 0; i < pieces.length; i++) {
    if (i % 2 === 0) parts.push(pieces[i]);
    else parts.push(...(await dataUrlJsonParts(await (await fetch(blobUrls[Number(/\d+/.exec(pieces[i])![0])])).blob())));
  }
  return new Blob(parts, { type: "application/json" });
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
  if (!picker) return download(await toBlob(), `${name}${PROJECT_EXT}`);

  try {
    if (!fileHandle || saveAs) {
      fileHandle = await picker({
        suggestedName: `${name}${PROJECT_EXT}`,
        types: [{ description: "Studio project", accept: { "application/json": [".json"] } }],
      });
      useEditorStore.getState().setProjectName(fileHandle.name.replace(/(\.studio)?\.json$/i, ""));
    }
    const w = await fileHandle.createWritable();
    await w.write(await toBlob());
    await w.close();
  } catch (err) {
    if ((err as DOMException)?.name !== "AbortError") throw err; // user cancelled the dialog
  }
}

/** Ask for a project file and open it. Resolves false if the user cancelled. */
export function openProjectFile(): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const input = Object.assign(document.createElement("input"), { type: "file", accept: ".json" });
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return resolve(false);
      try {
        applyProject(file.size > LARGE_PROJECT_BYTES ? await readLargeProjectFile(file) : JSON.parse(await file.text()));
        fileHandle = null;
        resolve(true);
      } catch (err) {
        reject(err instanceof SyntaxError ? new Error("The file is damaged (not valid JSON).") : err);
      }
    };
    input.click();
  });
}

// ---------- autosave (IndexedDB: has room for models, unlike localStorage) ----------

const DB = "studio-autosave", STORE = "projects", KEY = "last", BLOBS = "blobs";
const IDB_PREFIX = "idb:";

/** blob: URL of a model file → its key in the BLOBS store, so it is written only once. */
const savedBlobKeys = new Map<string, string>();

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 2);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
      if (!req.result.objectStoreNames.contains(BLOBS)) req.result.createObjectStore(BLOBS);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });

export async function autosave() {
  const project = serializeProject();
  // Model files are stored as Blobs in their own store (written once, not on every edit).
  const fresh: { key: string; blob: Blob }[] = [];
  const keep = new Set<string>();
  // New model objects: serializeProject hands out the store's own assets, and
  // changing them would leave "idb:" URLs in the live editor (the bone studio
  // and re-rigged models then fail to load the file).
  project.assets.models = await Promise.all(
    project.assets.models.map((m) =>
      mapModelFiles(m, async (src) => {
        if (!src.startsWith("blob:")) return src;
        let key = savedBlobKeys.get(src);
        if (!key) {
          key = crypto.randomUUID();
          fresh.push({ key, blob: await (await fetch(src)).blob() });
          savedBlobKeys.set(src, key);
        }
        keep.add(key);
        return IDB_PREFIX + key;
      }),
    ),
  );

  const d = await db();
  try {
    const tx = d.transaction([STORE, BLOBS], "readwrite");
    const blobs = tx.objectStore(BLOBS);
    for (const f of fresh) blobs.put(f.blob, f.key);
    tx.objectStore(STORE).put(project, KEY);
    // Drop model files no longer used by the project.
    blobs.getAllKeys().onsuccess = (e) => {
      for (const k of (e.target as IDBRequest<IDBValidKey[]>).result) if (!keep.has(String(k))) blobs.delete(k);
    };
    await done(tx);
  } catch (err) {
    for (const f of fresh) for (const [url, key] of savedBlobKeys) if (key === f.key) savedBlobKeys.delete(url);
    throw err;
  } finally {
    d.close();
  }
}

export async function loadAutosave(): Promise<ProjectFile | null> {
  const d = await db();
  try {
    const project = await new Promise<ProjectFile | null>((resolve, reject) => {
      const req = d.transaction(STORE).objectStore(STORE).get(KEY);
      req.onsuccess = () => resolve((req.result as ProjectFile) ?? null);
      req.onerror = () => reject(req.error);
    });
    if (!project) return null;
    // Turn stored model files (and saved weight repairs) back into object URLs.
    if (project.assets?.models)
      project.assets.models = await Promise.all(
        project.assets.models.map((m) =>
          mapModelFiles(m, async (src, kind) => {
            if (!src.startsWith(IDB_PREFIX)) return src;
            const key = src.slice(IDB_PREFIX.length);
            const blob = await new Promise<Blob | undefined>((resolve, reject) => {
              const req = d.transaction(BLOBS).objectStore(BLOBS).get(key);
              req.onsuccess = () => resolve(req.result as Blob | undefined);
              req.onerror = () => reject(req.error);
            });
            if (!blob) {
              // A missing model file is fatal; missing repairs only mean the repairs are not applied (the loader says why).
              if (kind === "override") return "missing:" + key;
              throw new Error("A saved model file is missing.");
            }
            const url = URL.createObjectURL(blob);
            savedBlobKeys.set(url, key);
            return url;
          }),
        ),
      );
    return project;
  } finally {
    d.close();
  }
}
