"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { Loader2, Play, Upload, X } from "lucide-react";
import { addStrip } from "@/lib/editorActions";
import { createMotionAssets, motionClipFor, motionClipName, motionLoops, MOTION_ACCEPT } from "@/lib/animation/motions";
import { loadModelAsset } from "@/lib/models/modelLoader";
import { useAssetStore } from "@/store/assetStore";
import { useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";
import type { ModelObject, MotionAsset } from "@/types/scene";
import { LibrarySection } from "./LibrarySection";

/**
 * Motion Library: import animation files once (walk, jump, fall… from
 * Mixamo), then click one to play it on the selected character(s) from the
 * current frame. Works across skeletons (see lib/animation/retarget.ts).
 */
export function MotionsSection() {
  const motions = useAssetStore((s) => s.motions);
  const putMotions = useAssetStore((s) => s.putMotions);
  const removeMotion = useAssetStore((s) => s.removeMotion);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const list = Object.values(motions);

  const onFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = "";
    if (!files.length) return;
    setBusy(true);
    setMessage(null);
    const errors: string[] = [];
    let added = 0;
    for (const file of files) {
      try {
        const assets = await createMotionAssets(file);
        putMotions(assets);
        added += assets.length;
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `${file.name}: could not read it.`);
      }
    }
    setBusy(false);
    if (errors.length) setMessage({ text: errors.join(" "), error: true });
    else setMessage({ text: `${added} motion${added === 1 ? "" : "s"} added. Select a character and click one.` });
  };

  const play = async (m: MotionAsset) => {
    const { objects } = useSceneStore.getState();
    const { models } = useAssetStore.getState();
    const targets = useSelectionStore
      .getState()
      .selectedIds.map((id) => objects[id])
      .filter((o): o is ModelObject => o?.type === "model");
    if (!targets.length) return setMessage({ text: "Select a character first, then click the motion.", error: true });

    const skipped: string[] = [];
    const broken: string[] = [];
    for (const o of targets) {
      const asset = models[o.modelId];
      const loaded = asset
        ? await loadModelAsset(asset).catch((err) => {
            console.warn(`Could not load "${o.name}"`, err);
            return null;
          })
        : null;
      if (!loaded) {
        broken.push(o.name);
        continue;
      }
      // A model without a humanoid skeleton (rigid figures, props) can't play it.
      if (!motionClipFor(loaded, m)) {
        skipped.push(o.name);
        continue;
      }
      addStrip(o.id, motionClipName(m.id), { loop: motionLoops(m) });
    }
    const problems = [
      broken.length && `${broken.join(", ")}: the model file could not be loaded (import it again).`,
      skipped.length &&
        `${skipped.join(", ")}: odam skeleti topilmadi. Properties › 🦴 Suyaklar › Suyak muharriri: bo'g'imlarni joylab, "Saqlash va sahnaga qo'llash"ni bosing.`,
    ].filter(Boolean);
    setMessage(problems.length ? { text: problems.join(" "), error: true } : null);
  };

  return (
    <LibrarySection title="Motion Library">
      <button
        type="button"
        disabled={busy}
        onClick={() => fileRef.current?.click()}
        className="flex h-8 w-full items-center justify-center gap-1.5 rounded border border-dashed border-ed-accent/60 bg-ed-field text-[11px] text-ed-text hover:bg-ed-hover disabled:opacity-60"
      >
        {busy ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
        {busy ? "Reading…" : "Import motions (.fbx)"}
      </button>
      <input ref={fileRef} type="file" accept={MOTION_ACCEPT} multiple className="hidden" onChange={onFiles} />
      {message && (
        <p className={`mt-1 text-[10px] leading-snug ${message.error ? "text-red-300" : "text-emerald-300"}`}>{message.text}</p>
      )}
      {list.length > 0 && (
        <div className="mt-1.5 flex flex-col gap-1">
          {list.map((m) => (
            <div key={m.id} className="group flex items-center gap-1 rounded bg-ed-field hover:bg-ed-hover">
              <button
                type="button"
                onClick={() => play(m)}
                title={`Play "${m.name}" on the selected character from the current frame (${m.duration.toFixed(1)} s${motionLoops(m) ? ", loops" : ""})`}
                className="flex min-w-0 flex-1 items-center gap-1.5 px-1.5 py-1 text-left text-[10px] text-ed-text"
              >
                <Play size={10} className="shrink-0 text-ed-accent" />
                <span className="truncate">{m.name}</span>
                <span className="ml-auto shrink-0 text-[9px] text-ed-muted">{m.duration.toFixed(1)}s</span>
              </button>
              <button
                type="button"
                aria-label={`Remove ${m.name}`}
                title="Remove from the library"
                onClick={() => removeMotion(m.id)}
                className="mr-0.5 hidden rounded p-0.5 text-ed-muted hover:bg-red-500/20 hover:text-red-300 group-hover:block"
              >
                <X size={11} />
              </button>
            </div>
          ))}
        </div>
      )}
      <p className="mt-1 text-[9px] leading-snug text-ed-muted">
        Mixamo FBX (walk, jump, fall…) work on every character with a skeleton. Select one or more characters, then
        click a motion: it is added at the current frame.
      </p>
    </LibrarySection>
  );
}
