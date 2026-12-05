"use client";

import { useEffect } from "react";
import { Bone, Check, FlipHorizontal2, Pencil, Trash2, Undo2, X } from "lucide-react";
import { NumberField } from "@/components/ui/NumberField";
import { Checkbox, Section } from "@/components/ui/Section";
import { CHAIN_KIND_LABELS, chainLength, newChain } from "@/lib/animation/boneChains";
import { useAssetStore } from "@/store/assetStore";
import { useChainStore } from "@/store/chainStore";
import { useRigStore } from "@/store/rigStore";
import type { BoneChain, ChainKind, ModelAsset, ModelObject } from "@/types/scene";

const btn =
  "flex h-6 flex-1 items-center justify-center gap-1 rounded bg-ed-field px-1.5 text-[11px] text-ed-text hover:bg-ed-hover disabled:opacity-50";
const select = "h-6 min-w-0 flex-1 rounded bg-ed-field px-1.5 text-[11px] text-ed-text outline-none";
const KINDS: ChainKind[] = ["wing", "tail", "free"];

/**
 * 🦴 Wing / tail bones: draw a chain of joints on the model (wing root →
 * tip), and it flaps, sways and swings with the character's movement.
 */
export function ChainSection({ obj, asset }: { obj: ModelObject; asset: ModelAsset }) {
  const drawing = useChainStore((s) => s.objectId === obj.id);
  const draft = useChainStore((s) => (s.objectId === obj.id ? s.draft : null));
  const chains = asset.boneChains ?? [];

  // Leaving the model (deleted, another one selected) ends the drawing.
  useEffect(
    () => () => {
      if (useChainStore.getState().objectId === obj.id) useChainStore.getState().stop();
    },
    [obj.id],
  );

  const save = (next: BoneChain[]) => {
    const current = useAssetStore.getState().models[asset.id] ?? asset;
    useAssetStore.getState().putModel({ ...current, boneChains: next });
  };
  const patch = (id: string, p: Partial<BoneChain>) => save(chains.map((c) => (c.id === id ? { ...c, ...p } : c)));

  const start = (kind: ChainKind, redraw?: BoneChain) => {
    useRigStore.getState().stop();
    useChainStore.getState().start(obj.id, redraw ? { ...redraw, points: [] } : newChain(kind, chains.length + 1));
  };
  const finish = () => {
    const d = useChainStore.getState().draft;
    if (d && d.points.length > 1) save(chains.some((c) => c.id === d.id) ? chains.map((c) => (c.id === d.id ? d : c)) : [...chains, d]);
    useChainStore.getState().stop();
  };
  /** The same chain on the other side of the body (second wing / ear). */
  const mirror = (c: BoneChain) =>
    save([
      ...chains,
      { ...c, id: crypto.randomUUID().slice(0, 6), name: `${c.name} (ko'zgu)`, parent: null, points: c.points.map(([x, y, z]) => [-x, y, z]) },
    ]);

  return (
    <Section title="🦴 Qanot / dum suyaklari" defaultOpen={chains.length > 0 || drawing}>
      {drawing && draft ? (
        <div className="flex flex-col gap-1.5">
          <p className="text-[10px] leading-snug text-ed-muted">
            Modelning ustiga ketma-ket bosing: avval ildizi (orqaga yopishgan joyi — yashil nuqta), keyin o&apos;rtasi va
            uchigacha. Model dam olish holatida ko&apos;rsatiladi. Nuqtalar: {draft.points.length}
          </p>
          <div className="flex gap-1.5">
            <button type="button" className={btn} disabled={!draft.points.length} onClick={() => useChainStore.getState().undoPoint()}>
              <Undo2 size={12} /> Oxirgisini o&apos;chirish
            </button>
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              className={`${btn} bg-ed-accent text-white hover:bg-ed-accent/80`}
              disabled={draft.points.length < 2}
              onClick={finish}
            >
              <Check size={12} /> Tugatish
            </button>
            <button type="button" className={btn} onClick={() => useChainStore.getState().stop()}>
              <X size={12} /> Bekor qilish
            </button>
          </div>
        </div>
      ) : (
        <>
          <p className="text-[10px] leading-snug text-ed-muted">
            Orqadagi qanot, dum, quloq, plash kabi qismlarga suyak chizing — ular harakatga mos qoqiladi, tebranadi va
            yurganda orqada silkinadi.
          </p>
          <div className="grid grid-cols-3 gap-1">
            {KINDS.map((k) => (
              <button key={k} type="button" className={btn} title={CHAIN_KIND_LABELS[k]} onClick={() => start(k)}>
                <Bone size={11} /> {k === "wing" ? "Qanot" : k === "tail" ? "Dum" : "Erkin"}
              </button>
            ))}
          </div>
        </>
      )}

      {chains.map((c) => (
        <div key={c.id} className="flex flex-col gap-1 rounded border border-ed-border/60 p-1.5">
          <div className="flex items-center gap-1">
            <span className="min-w-0 flex-1 truncate text-[11px] text-ed-text">
              {c.name} · {c.points.length} nuqta
            </span>
            <button type="button" title="Qayta chizish" className="rounded p-1 text-ed-muted hover:bg-ed-hover" onClick={() => start(c.kind, c)}>
              <Pencil size={11} />
            </button>
            <button type="button" title="Ko'zgu nusxa (ikkinchi qanot / quloq)" className="rounded p-1 text-ed-muted hover:bg-ed-hover" onClick={() => mirror(c)}>
              <FlipHorizontal2 size={11} />
            </button>
            <button
              type="button"
              title="O'chirish"
              className="rounded p-1 text-ed-muted hover:bg-red-500/20 hover:text-red-300"
              onClick={() => save(chains.filter((x) => x.id !== c.id))}
            >
              <Trash2 size={11} />
            </button>
          </div>
          <select aria-label="Harakat turi" className={select} value={c.kind} onChange={(e) => patch(c.id, { kind: e.target.value as ChainKind })}>
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {CHAIN_KIND_LABELS[k]}
              </option>
            ))}
          </select>
          <NumberField label="Kuchi" labelWidthClass="w-16" value={c.amplitude} step={0.5} precision={0} min={0} max={90} suffix="°" onChange={(amplitude) => patch(c.id, { amplitude: Math.max(0, amplitude) })} />
          <NumberField label="Tezligi" labelWidthClass="w-16" value={c.speed} step={0.02} precision={2} min={0} max={6} suffix="/s" onChange={(speed) => patch(c.id, { speed: Math.max(0, speed) })} />
          <NumberField label="Silkinish" labelWidthClass="w-16" value={c.inertia} step={0.02} precision={2} min={0} max={2} onChange={(inertia) => patch(c.id, { inertia: Math.max(0, inertia) })} />
          <NumberField
            label="Qamrovi"
            labelWidthClass="w-16"
            value={c.radius > 0 ? c.radius : chainLength(c.points) * 0.2}
            step={chainLength(c.points) * 0.005}
            precision={3}
            onChange={(radius) => patch(c.id, { radius: Math.max(1e-4, radius) })}
          />
          <Checkbox label="Harakatga moslash (yurganda kuchliroq)" checked={c.matchMotion} onChange={(matchMotion) => patch(c.id, { matchMotion })} />
        </div>
      ))}
    </Section>
  );
}
