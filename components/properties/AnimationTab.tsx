"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { FilePlus2, Loader2, Plus, Trash2 } from "lucide-react";
import { NumberField } from "@/components/ui/NumberField";
import { Checkbox, Section } from "@/components/ui/Section";
import { addStrip, removeStrip, updateStrip } from "@/lib/editorActions";
import { MODEL_ACCEPT, withAnimationFile } from "@/lib/models/modelLoader";
import { motionClipName, motionIdOf, motionLoops } from "@/lib/animation/motions";
import { useAssetStore } from "@/store/assetStore";
import { useEditorStore } from "@/store/editorStore";
import { RigSection } from "@/components/rig/RigSection";
import { BoneSection } from "@/components/rig/BoneSection";
import { HoldSection } from "@/components/rig/HoldSection";
import { FingerSection } from "@/components/rig/FingerSection";
import { LookSection } from "@/components/rig/LookSection";
import { ClothSection } from "./ClothSection";
import { useSceneStore } from "@/store/sceneStore";
import type { ModelObject } from "@/types/scene";

const selectCls =
  "h-6 min-w-0 flex-1 rounded bg-ed-field px-1.5 text-[11px] text-ed-text outline-none ring-ed-accent focus:ring-1";
const btnCls =
  "flex h-6 items-center justify-center gap-1 rounded bg-ed-field px-2 text-[11px] text-ed-text hover:bg-ed-hover disabled:opacity-50";

/** Animation tab for imported models: clips, timeline strips and shadows. */
export function AnimationTab({ obj }: { obj: ModelObject }) {
  const asset = useAssetStore((s) => s.models[obj.modelId]);
  const putModel = useAssetStore((s) => s.putModel);
  const motions = useAssetStore((s) => s.motions);
  const motionList = Object.values(motions);
  const setModelShadows = useSceneStore((s) => s.setModelShadows);
  const currentFrame = useEditorStore((s) => s.currentFrame);
  const setFrame = useEditorStore((s) => s.setFrame);
  const [clip, setClip] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  if (!asset) return <p className="p-3 text-[11px] text-ed-muted">Model file is missing.</p>;
  const chosen = clip || asset.clips[0]?.name || (motionList[0] ? motionClipName(motionList[0].id) : "");
  const chosenMotion = motions[motionIdOf(chosen) ?? ""];
  const addChosen = () => addStrip(obj.id, chosen, chosenMotion ? { loop: motionLoops(chosenMotion) } : {});

  /** Options: this model's own clips, then the Motion library (any character). */
  const clipOptions = (
    <>
      {asset.clips.length > 0 && (
        <optgroup label="This model">
          {asset.clips.map((c) => (
            <option key={c.name} value={c.name}>
              {c.name} ({c.duration.toFixed(1)}s)
            </option>
          ))}
        </optgroup>
      )}
      {motionList.length > 0 && (
        <optgroup label="Motion library">
          {motionList.map((m) => (
            <option key={m.id} value={motionClipName(m.id)}>
              {m.name} ({m.duration.toFixed(1)}s)
            </option>
          ))}
        </optgroup>
      )}
    </>
  );
  const known = (name: string) =>
    asset.clips.some((c) => c.name === name) || Boolean(motions[motionIdOf(name) ?? ""]);

  const onAnimFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      putModel(await withAnimationFile(asset, file));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read animations from that file.");
    } finally {
      setBusy(false);
    }
  };

  const strips = [...obj.strips].sort((a, b) => a.startFrame - b.startFrame);

  return (
    <div className="flex flex-col gap-2 p-2">
      <RigSection obj={obj} asset={asset} />
      <Section title="Animations">
        {asset.clips.length || motionList.length ? (
          <div className="flex items-center gap-1.5">
            <select aria-label="Animation clip" className={selectCls} value={chosen} onChange={(e) => setClip(e.target.value)}>
              {clipOptions}
            </select>
            <button
              type="button"
              className={btnCls}
              onClick={addChosen}
              title={`Play this animation from frame ${currentFrame}`}
            >
              <Plus size={13} />
              At {currentFrame}
            </button>
          </div>
        ) : (
          <p className="text-[10px] text-ed-muted">
            No animations yet. Import motions in Library → Motion Library, or add an animation file below.
          </p>
        )}
        <button type="button" className={btnCls} disabled={busy} onClick={() => fileRef.current?.click()}>
          {busy ? <Loader2 size={13} className="animate-spin" /> : <FilePlus2 size={13} />}
          Add animation file (.fbx .glb)
        </button>
        <input ref={fileRef} type="file" accept={MODEL_ACCEPT} className="hidden" onChange={onAnimFile} />
        {error && <p className="text-[10px] text-red-300">{error}</p>}
        <p className="text-[10px] leading-relaxed text-ed-muted">
          Mixamo FBX (with or without skin) works on every humanoid character: bones are matched by body part, so the
          low-poly people play them too.
        </p>
      </Section>

      <Section title={`Timeline Strips (${strips.length})`}>
        {!strips.length && (
          <p className="text-[10px] text-ed-muted">Pick an animation above and press &quot;At frame&quot; to schedule it.</p>
        )}
        {strips.map((s) => (
          <div key={s.id} className="flex flex-col gap-1 rounded border border-ed-border p-1.5">
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Strip clip"
                className={selectCls}
                value={s.clip}
                onChange={(e) => updateStrip(obj.id, s.id, { clip: e.target.value })}
              >
                {clipOptions}
                {!known(s.clip) && <option value={s.clip}>{motionIdOf(s.clip) ? "motion" : s.clip} (missing)</option>}
              </select>
              <button
                type="button"
                className="rounded px-1 text-[10px] text-ed-muted hover:bg-ed-hover hover:text-ed-text"
                onClick={() => setFrame(s.startFrame)}
                title="Jump to the start of this strip"
              >
                ⇤
              </button>
              <button
                type="button"
                aria-label="Remove strip"
                className="rounded p-1 text-ed-muted hover:bg-red-500/20 hover:text-red-300"
                onClick={() => removeStrip(obj.id, s.id)}
              >
                <Trash2 size={12} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1">
              <NumberField
                label="Start"
                value={s.startFrame}
                step={1}
                precision={0}
                onChange={(v) => updateStrip(obj.id, s.id, { startFrame: Math.round(v) })}
              />
              <NumberField
                label="Len"
                value={s.length}
                min={1}
                step={1}
                precision={0}
                onChange={(v) => updateStrip(obj.id, s.id, { length: Math.max(1, Math.round(v)) })}
              />
            </div>
            <NumberField
              label="Speed"
              value={s.speed}
              min={0.05}
              max={4}
              step={0.01}
              precision={2}
              onChange={(speed) => updateStrip(obj.id, s.id, { speed })}
            />
            <div className="flex gap-3">
              <Checkbox label="Loop" checked={s.loop} onChange={(loop) => updateStrip(obj.id, s.id, { loop })} />
              <Checkbox label="In place" checked={s.inPlace} onChange={(inPlace) => updateStrip(obj.id, s.id, { inPlace })} />
            </div>
          </div>
        ))}
      </Section>

      <BoneSection obj={obj} />
      <HoldSection obj={obj} />

      <FingerSection obj={obj} asset={asset} />
      <LookSection obj={obj} asset={asset} />

      <ClothSection obj={obj} asset={asset} />

      <Section title="Shadows" defaultOpen={false}>
        <Checkbox
          label="Cast Shadows"
          checked={obj.castShadow}
          onChange={(castShadow) => setModelShadows(obj.id, { castShadow })}
        />
        <Checkbox
          label="Receive Shadows"
          checked={obj.receiveShadow}
          onChange={(receiveShadow) => setModelShadows(obj.id, { receiveShadow })}
        />
      </Section>
    </div>
  );
}
