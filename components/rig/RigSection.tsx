"use client";

import { useEffect, useState } from "react";
import { Bone, Check, Crosshair, FlipHorizontal2, Loader2, Trash2, Wand2, X } from "lucide-react";
import { Checkbox, Section } from "@/components/ui/Section";
import {
  estimateJoints,
  hasOwnSkeleton,
  JOINT_LABELS,
  JOINTS,
  mirrorJoints,
  type JointId,
  type RigJoints,
} from "@/lib/animation/autoRig";
import { loadBareModel, loadModelAsset } from "@/lib/models/modelLoader";
import { useAssetStore } from "@/store/assetStore";
import { useRigStore } from "@/store/rigStore";
import { useChainStore } from "@/store/chainStore";
import type { ModelAsset, ModelObject } from "@/types/scene";

const btn =
  "flex h-6 flex-1 items-center justify-center gap-1 rounded bg-ed-field px-1.5 text-[11px] text-ed-text hover:bg-ed-hover disabled:opacity-50";
const select = "h-6 min-w-0 flex-1 rounded bg-ed-field px-1.5 text-[11px] text-ed-text outline-none";

/**
 * 🦴 Bone setup (Suyak o'rnatish): give a model without a skeleton bones, so
 * motions from the Motion library move it. Joints are placed automatically
 * and can be dragged in the viewport before applying.
 */
export function RigSection({ obj, asset }: { obj: ModelObject; asset: ModelAsset }) {
  const editing = useRigStore((s) => s.objectId === obj.id);
  const [own, setOwn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Does the file come with its own skeleton? (Auto-rig bones don't count.)
  useEffect(() => {
    let alive = true;
    loadModelAsset(asset)
      .then((l) => alive && setOwn(hasOwnSkeleton(l.scene)))
      .catch(() => alive && setOwn(null));
    return () => {
      alive = false;
    };
  }, [asset]);

  // Leaving the model (deleted, other model selected…) ends the setup.
  useEffect(() => () => {
    if (useRigStore.getState().objectId === obj.id) useRigStore.getState().stop();
  }, [obj.id]);

  const begin = async (fresh: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const joints =
        !fresh && asset.autoRig ? (asset.autoRig as RigJoints) : estimateJoints(await loadBareModel(asset));
      useChainStore.getState().stop(); // one editing mode at a time
      useRigStore.getState().start(obj.id, joints);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Modelni o'qib bo'lmadi.");
    } finally {
      setBusy(false);
    }
  };

  const apply = () => {
    const { joints } = useRigStore.getState();
    if (joints) useAssetStore.getState().putModel({ ...asset, autoRig: joints });
    useRigStore.getState().stop();
  };

  const remove = () => {
    // Keep the key (undefined), so library warriors aren't rigged again automatically.
    useAssetStore.getState().putModel({ ...asset, autoRig: undefined });
  };

  if (own) {
    return (
      <Section title="Suyak o'rnatish" defaultOpen={false}>
        <p className="text-[10px] leading-snug text-ed-muted">
          Bu modelning o&apos;z skeleti bor — harakat animatsiyalari to&apos;g&apos;ridan-to&apos;g&apos;ri ishlaydi.
        </p>
      </Section>
    );
  }

  return (
    <Section title="Suyak o'rnatish">
      {editing ? (
        <RigEditor onApply={apply} onReset={() => begin(true)} busy={busy} />
      ) : asset.autoRig ? (
        <>
          <p className="flex items-center gap-1 text-[11px] text-[#9be22d]">
            <Check size={12} /> Suyaklar o&apos;rnatilgan — Motion library animatsiyalari uni harakatlantiradi.
          </p>
          <div className="flex gap-1.5">
            <button type="button" className={btn} disabled={busy} onClick={() => begin(false)}>
              <Bone size={12} /> Tahrirlash
            </button>
            <button type="button" className={`${btn} hover:bg-red-500/20 hover:text-red-300`} onClick={remove}>
              <Trash2 size={12} /> Olib tashlash
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="text-[10px] leading-snug text-ed-muted">
            Modelda skelet yo&apos;q, shuning uchun harakat animatsiyasi uni qimirlatmaydi. Suyak o&apos;rnating: bo&apos;g&apos;imlar
            avtomatik joylanadi, keyin ularni sudrab to&apos;g&apos;rilashingiz mumkin.
          </p>
          <button type="button" className={btn} disabled={busy || own === null} onClick={() => begin(true)}>
            {busy ? <Loader2 size={12} className="animate-spin" /> : <Bone size={12} />}
            Suyak o&apos;rnatish
          </button>
        </>
      )}
      {error && <p className="text-[10px] text-red-300">{error}</p>}
    </Section>
  );
}

function RigEditor({ onApply, onReset, busy }: { onApply: () => void; onReset: () => void; busy: boolean }) {
  const selected = useRigStore((s) => s.selected);
  const symmetric = useRigStore((s) => s.symmetric);
  const joints = useRigStore((s) => s.joints);
  const snapInside = useRigStore((s) => s.snapInside);
  const { select: pick, setSymmetric, setSnapInside, setJoints, stop } = useRigStore.getState();

  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-[10px] leading-snug text-ed-muted">
        Ko&apos;rish oynasidagi nuqtalarni bosing va strelkalar bilan suring: sariq — tana, ko&apos;k — chap tomon, qizil —
        o&apos;ng tomon. Old ko&apos;rinishda bo&apos;g&apos;imni tirsak/tizzaga qo&apos;ying — chuqurligi o&apos;zi to&apos;g&apos;rilanadi. Model old tomoni bilan +Z ga (old ko&apos;rinishda kameraga) qarab turishi kerak.
      </p>
      <select
        aria-label="Bo'g'im"
        className={select}
        value={selected ?? ""}
        onChange={(e) => pick((e.target.value || null) as JointId | null)}
      >
        <option value="">— bo&apos;g&apos;imni tanlang —</option>
        {JOINTS.map((id) => (
          <option key={id} value={id}>
            {JOINT_LABELS[id]}
          </option>
        ))}
      </select>
      <Checkbox label="Simmetriya (chap ↔ o'ng birga)" checked={symmetric} onChange={setSymmetric} />
      <Checkbox label="Ichiga yopishsin (qalinlik o'rtasiga)" checked={snapInside} onChange={setSnapInside} />
      <button
        type="button"
        className={btn}
        disabled={!selected}
        title="Tanlangan bo'g'imni ko'rish yo'nalishida model qalinligining o'rtasiga qo'yish"
        onClick={() => useRigStore.getState().centerSelected?.()}
      >
        <Crosshair size={12} /> Markazga (model ichiga)
      </button>
      <div className="flex gap-1.5">
        <button type="button" className={btn} disabled={busy} onClick={onReset} title="Bo'g'imlarni qaytadan avtomatik joylash">
          {busy ? <Loader2 size={12} className="animate-spin" /> : <Wand2 size={12} />}
          Avto joylash
        </button>
        <button
          type="button"
          className={btn}
          title="Chap tomonni o'ng tomonga ko'chirish (ko'zgu)"
          onClick={() => joints && setJoints(mirrorJoints(joints, "L"))}
        >
          <FlipHorizontal2 size={12} />
          Chap → o&apos;ng
        </button>
      </div>
      <div className="flex gap-1.5">
        <button type="button" className={`${btn} bg-ed-accent text-white hover:bg-ed-accent/80`} onClick={onApply}>
          <Check size={12} /> Qo&apos;llash
        </button>
        <button type="button" className={btn} onClick={stop}>
          <X size={12} /> Bekor qilish
        </button>
      </div>
    </div>
  );
}
