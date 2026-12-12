"use client";

import { useEffect, useRef, useState } from "react";
import { Folder, FolderOpen, FolderPlus, Loader2, Pencil, PersonStanding, Trash2, X } from "lucide-react";
import { addModelInstance } from "@/lib/editorActions";
import { useModelFolders } from "@/lib/models/modelFolders";
import { useAssetStore } from "@/store/assetStore";
import type { ModelAsset } from "@/types/scene";

/** Button on a model card: save the model into a folder (or a new one). */
export function SaveToFolderButton({ asset, onDone }: { asset: ModelAsset; onDone?: (msg: string, error?: boolean) => void }) {
  const { folders, items, saveToFolder, createFolder } = useModelFolders();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [open]);

  const save = async (folderId: string | null) => {
    setOpen(false);
    setBusy(true);
    try {
      let id = folderId;
      if (!id) {
        const name = window.prompt("Yangi papka nomi:", "Mening modellarim");
        if (name === null) return;
        id = await createFolder(name);
      }
      await saveToFolder(id, latest(asset));
      onDone?.(`✔ «${asset.name}» «${useModelFolders.getState().folders.find((f) => f.id === id)?.name}» papkasiga saqlandi.`);
    } catch (err) {
      onDone?.("Saqlab bo'lmadi: " + (err instanceof Error ? err.message : String(err)), true);
    } finally {
      setBusy(false);
    }
  };

  const inFolders = new Set(items.filter((i) => i.asset.id === asset.id).map((i) => i.folderId));
  return (
    <div ref={box} className="absolute right-0.5 top-0.5">
      <span
        role="button"
        tabIndex={0}
        title="Papkaga saqlash"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(!open);
        }}
        className={`flex h-5 w-5 items-center justify-center rounded hover:bg-ed-accent/60 ${inFolders.size ? "text-ed-accent" : "text-ed-muted"}`}
      >
        {busy ? <Loader2 size={11} className="animate-spin" /> : <FolderPlus size={11} />}
      </span>
      {open && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute right-0 top-6 z-30 w-40 rounded border border-ed-border bg-ed-panel p-1 text-left shadow-lg"
        >
          <div className="px-1 pb-1 text-[9px] uppercase tracking-wider text-ed-muted">Papkaga saqlash</div>
          {folders.map((f) => (
            <button key={f.id} type="button" onClick={() => save(f.id)} className="flex w-full items-center gap-1 rounded px-1 py-0.5 text-[10px] text-ed-text hover:bg-ed-hover">
              <Folder size={11} />
              <span className="flex-1 truncate">{f.name}</span>
              {inFolders.has(f.id) && <span className="text-[9px] text-ed-accent">yangilash</span>}
            </button>
          ))}
          <button type="button" onClick={() => save(null)} className="flex w-full items-center gap-1 rounded px-1 py-0.5 text-[10px] text-ed-accent hover:bg-ed-hover">
            <FolderPlus size={11} /> Yangi papka…
          </button>
        </div>
      )}
    </div>
  );
}

/** The asset as the editor has it now (bone studio edits included). */
const latest = (a: ModelAsset) => useAssetStore.getState().models[a.id] ?? a;

/** Saved folders: open one to see its models; click a model to add it to the scene. */
export function ModelFolderList({ onMessage }: { onMessage: (msg: string, error?: boolean) => void }) {
  const { folders, items, loaded, openId, setOpen, refresh, createFolder, renameFolder, deleteFolder, removeItem, materialize } = useModelFolders();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  useEffect(() => {
    if (!loaded) refresh().catch((e) => onMessage("Papkalarni o'qib bo'lmadi: " + (e instanceof Error ? e.message : e), true));
  }, [loaded, refresh, onMessage]);

  const add = async (key: string) => {
    setBusyKey(key);
    try {
      const asset = await materialize(key);
      const store = useAssetStore.getState();
      if (!store.models[asset.id]) store.putModel(asset);
      addModelInstance(asset.id);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : String(err), true);
    } finally {
      setBusyKey(null);
    }
  };

  const newFolder = async () => {
    const name = window.prompt("Yangi papka nomi:", "Mening modellarim");
    if (name !== null) setOpen(await createFolder(name));
  };

  return (
    <div className="mt-2 flex flex-col gap-1">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold text-ed-muted">📁 Papkalar</span>
        <button type="button" onClick={newFolder} title="Yangi papka" className="flex items-center gap-0.5 rounded px-1 text-[10px] text-ed-accent hover:bg-ed-hover">
          <FolderPlus size={11} /> Yangi
        </button>
      </div>
      {loaded && !folders.length && (
        <p className="text-[9px] leading-snug text-ed-muted">Papka oching va modellarni saqlang: ular har qanday loyihada shu yerda turadi.</p>
      )}
      {folders.map((f) => {
        const isOpen = openId === f.id;
        const inside = items.filter((i) => i.folderId === f.id);
        const Icon = isOpen ? FolderOpen : Folder;
        return (
          <div key={f.id} className={`rounded border ${isOpen ? "border-ed-accent/60" : "border-ed-border"} bg-ed-field/50`}>
            <div className="group flex items-center gap-1 px-1 py-0.5">
              <button type="button" onClick={() => setOpen(isOpen ? null : f.id)} className="flex flex-1 items-center gap-1 truncate text-left text-[10px] text-ed-text">
                <Icon size={12} className="shrink-0 text-ed-accent" />
                <span className="truncate">{f.name}</span>
                <span className="text-[9px] text-ed-muted">({inside.length})</span>
              </button>
              <button
                type="button"
                title="Nomini o'zgartirish"
                onClick={() => {
                  const n = window.prompt("Papka nomi:", f.name);
                  if (n) void renameFolder(f.id, n);
                }}
                className="hidden text-ed-muted hover:text-ed-text group-hover:block"
              >
                <Pencil size={10} />
              </button>
              <button
                type="button"
                title="Papkani o'chirish"
                onClick={() => window.confirm(`«${f.name}» papkasi va ichidagi ${inside.length} ta model o'chirilsinmi? (Sahnadagilar qoladi.)`) && void deleteFolder(f.id)}
                className="hidden text-ed-muted hover:text-red-300 group-hover:block"
              >
                <Trash2 size={10} />
              </button>
            </div>
            {isOpen && (
              <div className="px-1 pb-1">
                {inside.length ? (
                  <div className="grid grid-cols-3 gap-1">
                    {inside.map((i) => (
                      <div key={i.key} className="group relative">
                        <button
                          type="button"
                          onClick={() => add(i.key)}
                          title={`Sahnaga qo'shish: ${i.asset.name}`}
                          className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded border border-ed-border bg-ed-field px-1 text-ed-text hover:border-ed-accent hover:bg-ed-hover"
                        >
                          {busyKey === i.key ? <Loader2 size={16} className="animate-spin" /> : <PersonStanding size={16} strokeWidth={1.5} />}
                          <span className="w-full truncate text-center text-[9px] leading-none">{i.asset.name}</span>
                        </button>
                        <button
                          type="button"
                          title="Papkadan olib tashlash"
                          onClick={() => window.confirm(`«${i.asset.name}» papkadan olib tashlansinmi?`) && void removeItem(i.key)}
                          className="absolute right-0.5 top-0.5 hidden rounded bg-ed-panel/80 p-0.5 text-ed-muted hover:text-red-300 group-hover:block"
                        >
                          <X size={9} />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[9px] text-ed-muted">Bo&apos;sh. Model yuklang (shu papka ochiq turganda u shu yerga saqlanadi) yoki model ustidagi 📁+ ni bosing.</p>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
