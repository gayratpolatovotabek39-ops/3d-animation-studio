import { create } from "zustand";
import { mapModelFiles } from "@/lib/modelFiles";
import type { ModelAsset } from "@/types/scene";

/**
 * Model folders: a personal library of imported models, kept in the browser
 * (IndexedDB) apart from projects, so a model imported once can be added to
 * any later project. Folders hold copies of the model asset (with its bone
 * studio edits as they were when saved); the model files are stored as Blobs.
 */

export interface ModelFolder {
  id: string;
  name: string;
  created: number;
}

/** A model saved in a folder; its file URLs are "lib:<key>" Blob keys. */
export interface FolderItem {
  /** `${folderId}/${asset.id}`: the same model saved again in a folder replaces the old copy. */
  key: string;
  folderId: string;
  asset: ModelAsset;
  saved: number;
}

const DB = "studio-model-folders", FOLDERS = "folders", ITEMS = "items", BLOBS = "blobs";
const PREFIX = "lib:";

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      for (const s of [FOLDERS, ITEMS, BLOBS]) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error("Saving was cancelled (is the disk full?)."));
  });

function getAll<T>(d: IDBDatabase, store: string) {
  return new Promise<T[]>((resolve, reject) => {
    const req = d.transaction(store).objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error);
  });
}

async function withDb<T>(fn: (d: IDBDatabase) => Promise<T>) {
  const d = await db();
  try {
    return await fn(d);
  } finally {
    d.close();
  }
}

/** Blob keys a stored asset uses. */
function blobKeys(a: ModelAsset) {
  const srcs = [...a.sources.map((s) => s.src), a.weightOverride?.src ?? ""];
  return srcs.filter((s) => s.startsWith(PREFIX)).map((s) => s.slice(PREFIX.length));
}

/** Remove Blobs no item uses any more. */
function dropUnused(tx: IDBTransaction) {
  const items = tx.objectStore(ITEMS), blobs = tx.objectStore(BLOBS);
  items.getAll().onsuccess = (e) => {
    const used = new Set((e.target as IDBRequest<FolderItem[]>).result.flatMap((i) => blobKeys(i.asset)));
    blobs.getAllKeys().onsuccess = (ev) => {
      for (const k of (ev.target as IDBRequest<IDBValidKey[]>).result) if (!used.has(String(k))) blobs.delete(k);
    };
  };
}

/** Object URLs already made for stored Blobs (so a model added twice shares one file). */
const urlOfKey = new Map<string, string>();

interface FolderState {
  folders: ModelFolder[];
  items: FolderItem[];
  loaded: boolean;
  /** The open folder: new imports are saved into it. */
  openId: string | null;
  setOpen: (id: string | null) => void;
  refresh: () => Promise<void>;
  createFolder: (name: string) => Promise<string>;
  renameFolder: (id: string, name: string) => Promise<void>;
  deleteFolder: (id: string) => Promise<void>;
  saveToFolder: (folderId: string, asset: ModelAsset) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
  /** The saved model ready for the editor (file URLs are object URLs). */
  materialize: (key: string) => Promise<ModelAsset>;
}

export const useModelFolders = create<FolderState>()((set, get) => ({
  folders: [],
  items: [],
  loaded: false,
  openId: null,
  setOpen: (openId) => set({ openId }),

  refresh: async () => {
    const [folders, items] = await withDb((d) => Promise.all([getAll<ModelFolder>(d, FOLDERS), getAll<FolderItem>(d, ITEMS)]));
    folders.sort((a, b) => a.created - b.created);
    items.sort((a, b) => a.saved - b.saved);
    set({ folders, items, loaded: true });
  },

  createFolder: async (name) => {
    const f: ModelFolder = { id: `folder-${crypto.randomUUID().slice(0, 8)}`, name: name.trim() || "Yangi papka", created: Date.now() };
    await withDb(async (d) => {
      const tx = d.transaction(FOLDERS, "readwrite");
      tx.objectStore(FOLDERS).put(f, f.id);
      await done(tx);
    });
    await get().refresh();
    return f.id;
  },

  renameFolder: async (id, name) => {
    const f = get().folders.find((x) => x.id === id);
    if (!f || !name.trim()) return;
    await withDb(async (d) => {
      const tx = d.transaction(FOLDERS, "readwrite");
      tx.objectStore(FOLDERS).put({ ...f, name: name.trim() }, id);
      await done(tx);
    });
    await get().refresh();
  },

  deleteFolder: async (id) => {
    await withDb(async (d) => {
      const tx = d.transaction([FOLDERS, ITEMS, BLOBS], "readwrite");
      tx.objectStore(FOLDERS).delete(id);
      for (const i of get().items) if (i.folderId === id) tx.objectStore(ITEMS).delete(i.key);
      dropUnused(tx);
      await done(tx);
    });
    if (get().openId === id) set({ openId: null });
    await get().refresh();
  },

  saveToFolder: async (folderId, asset) => {
    // Read every file first: a transaction closes while it waits on fetch().
    const blobs: { key: string; blob: Blob }[] = [];
    const stored = await mapModelFiles(asset, async (src) => {
      if (src.startsWith("missing:")) return src;
      const known = [...urlOfKey].find(([, url]) => url === src)?.[0];
      if (known) return PREFIX + known;
      const blob = await (await fetch(src)).blob();
      const key = crypto.randomUUID();
      blobs.push({ key, blob });
      urlOfKey.set(key, src);
      return PREFIX + key;
    });
    const item: FolderItem = { key: `${folderId}/${asset.id}`, folderId, asset: stored, saved: Date.now() };
    await withDb(async (d) => {
      const tx = d.transaction([ITEMS, BLOBS], "readwrite");
      for (const b of blobs) tx.objectStore(BLOBS).put(b.blob, b.key);
      tx.objectStore(ITEMS).put(item, item.key);
      dropUnused(tx);
      await done(tx);
    });
    await get().refresh();
  },

  removeItem: async (key) => {
    await withDb(async (d) => {
      const tx = d.transaction([ITEMS, BLOBS], "readwrite");
      tx.objectStore(ITEMS).delete(key);
      dropUnused(tx);
      await done(tx);
    });
    await get().refresh();
  },

  materialize: async (key) => {
    const item = get().items.find((i) => i.key === key);
    if (!item) throw new Error("This model is no longer in the folder.");
    return withDb((d) =>
      mapModelFiles(item.asset, async (src, kind) => {
        if (!src.startsWith(PREFIX)) return src;
        const k = src.slice(PREFIX.length);
        const known = urlOfKey.get(k);
        if (known) return known;
        const blob = await new Promise<Blob | undefined>((resolve, reject) => {
          const req = d.transaction(BLOBS).objectStore(BLOBS).get(k);
          req.onsuccess = () => resolve(req.result as Blob | undefined);
          req.onerror = () => reject(req.error);
        });
        if (!blob) {
          if (kind === "override") return "missing:" + k;
          throw new Error("The saved model file is missing.");
        }
        const url = URL.createObjectURL(blob);
        urlOfKey.set(k, url);
        return url;
      }),
    );
  },
}));
