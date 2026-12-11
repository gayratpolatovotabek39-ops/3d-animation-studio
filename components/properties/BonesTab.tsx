"use client";

import { useSyncExternalStore } from "react";
import { Bone } from "lucide-react";
import { getOverrideStatus, subscribeOverrideStatus } from "@/lib/animation/weights/override";
import { RigSection } from "@/components/rig/RigSection";
import { BoneSection } from "@/components/rig/BoneSection";
import { FingerSection } from "@/components/rig/FingerSection";
import { LookSection } from "@/components/rig/LookSection";
import { useAssetStore } from "@/store/assetStore";
import { useChainStore } from "@/store/chainStore";
import { useRigStore } from "@/store/rigStore";
import type { ModelObject } from "@/types/scene";

/**
 * 🦴 Suyaklar tab (Blender's Armature properties): the bone studio first, then
 * the bone setup, hand-placed bones, fingers and looking.
 */
/** What the scene's loader did with the model's saved weight repairs. */
function RepairStatus({ assetId, vertices }: { assetId: string; vertices: number }) {
  const st = useSyncExternalStore(
    subscribeOverrideStatus,
    () => getOverrideStatus(assetId),
    () => getOverrideStatus(assetId),
  );
  if (st.state === "applied")
    return <p className="text-[10px] text-[#9be22d]">🔧 Og&apos;irlik tuzatishlari qo&apos;llandi ({vertices.toLocaleString("en-US")} cho&apos;qqi).</p>;
  if (st.state === "skipped")
    return (
      <p className="text-[10px] leading-snug text-ed-orange" title={st.reason}>
        🔧 Og&apos;irlik tuzatishlari qo&apos;llanmadi: {st.stale ? "eskirgan" : "mos emas"} — Suyak muharriri → Tuzatish.
      </p>
    );
  return null;
}

export function BonesTab({ obj }: { obj: ModelObject }) {
  const asset = useAssetStore((s) => s.models[obj.modelId]);
  if (!asset) return <p className="p-3 text-[11px] text-ed-muted">Model file is missing.</p>;
  return (
    <div className="flex flex-col gap-2 p-2">
      <button
        type="button"
        onClick={() => {
          useChainStore.getState().stop();
          useRigStore.getState().openStudio(obj.id);
        }}
        title="To'liq ekranli muharrir: suyak qo'shish, Tahrir / Og'irlik bo'yash / Poza (Blender kabi)"
        className="flex h-9 items-center justify-center gap-1.5 rounded bg-ed-accent text-[12px] font-semibold text-white hover:bg-ed-accent/80"
      >
        <Bone size={14} /> 🦴 Suyak muharriri (Blender kabi)
      </button>
      <p className="text-[10px] leading-snug text-ed-muted">
        Muharrirda: bo&apos;g&apos;imlarni joylash, <b>Shift+A</b> — suyak qo&apos;shish, <b>E</b> — cho&apos;zish, og&apos;irlik bo&apos;yash va pozani
        sinash.
      </p>
      {asset.weightOverride && <RepairStatus assetId={asset.id} vertices={asset.weightOverride.meshes.reduce((a, m) => a + m.deltaVertices, 0)} />}
      <RigSection obj={obj} asset={asset} />
      <BoneSection obj={obj} />
      <FingerSection obj={obj} asset={asset} />
      <LookSection obj={obj} asset={asset} />
    </div>
  );
}
