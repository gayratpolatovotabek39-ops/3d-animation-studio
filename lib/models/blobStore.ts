/**
 * Big model files live here as Blobs (IndexedDB keeps them on disk), not as
 * data URLs in the project JSON. A 1 GB file as a data URL would be a 1.3 GB
 * string, more than the browser allows, and every autosave would copy it.
 * Projects only store the blob id.
 */

const DB = "studio-blobs", STORE = "blobs";

/** Fallback when the browser refuses to store a blob (e.g. disk full): keeps it for this session. */
const memory = new Map<string, Blob>();

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = d.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error ?? req.error);
      tx.onabort = () => reject(tx.error ?? new Error("Storage transaction aborted."));
    });
  } finally {
    d.close();
  }
}

let persistAsked = false;

/** Store a blob and return its id (pass `id` to keep one from a project bundle). */
export async function putBlob(blob: Blob, id = `blob-${crypto.randomUUID()}`): Promise<string> {
  if (!persistAsked) {
    persistAsked = true;
    // Ask the browser not to evict big models when the disk gets low.
    navigator.storage?.persist?.().catch(() => {});
  }
  try {
    await run("readwrite", (s) => s.put(blob, id));
  } catch (err) {
    console.warn("Model kept in memory only (browser storage refused it):", err);
    memory.set(id, blob);
  }
  return id;
}

/** True when a blob could not be written to disk and will be gone after a reload. */
export const isMemoryOnly = (id: string | undefined) => !!id && memory.has(id);

export async function getBlob(id: string): Promise<Blob> {
  const mem = memory.get(id);
  if (mem) return mem;
  const blob = await run("readonly", (s) => s.get(id) as IDBRequest<Blob | undefined>).catch(() => undefined);
  if (!blob) throw new Error("Model file is missing from this browser's storage. Open the project file again.");
  return blob;
}

/** Delete stored blobs no project references any more. */
export async function pruneBlobs(keep: Set<string>) {
  const keys = await run("readonly", (s) => s.getAllKeys());
  const stale = keys.filter((k) => typeof k === "string" && !keep.has(k));
  if (stale.length) await run("readwrite", (s) => {
    let last: IDBRequest = s.count();
    for (const k of stale) last = s.delete(k);
    return last;
  });
  for (const k of memory.keys()) if (!keep.has(k)) memory.delete(k);
}
