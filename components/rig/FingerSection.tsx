"use client";

import { useEffect, useState } from "react";
import { Hand, RotateCcw } from "lucide-react";
import { NumberField } from "@/components/ui/NumberField";
import { Checkbox, Section } from "@/components/ui/Section";
import { DEFAULT_FINGER_POSE, describeFingers } from "@/lib/animation/fingers";
import { loadModelAsset } from "@/lib/models/modelLoader";
import { useAssetStore } from "@/store/assetStore";
import { useSceneStore } from "@/store/sceneStore";
import type { FingerPose, ModelAsset, ModelObject } from "@/types/scene";

const btn =
  "flex h-6 flex-1 items-center justify-center gap-1 rounded bg-ed-field px-1.5 text-[11px] text-ed-text hover:bg-ed-hover";

/** Ready-made hand poses: [label, pose]. */
const PRESETS: [string, FingerPose][] = [
  ["✋ Ochiq", { curl: 0, spread: 0.6, thumb: 0 }],
  ["✊ Musht", { curl: 1, spread: -0.3, thumb: 0.8 }],
  ["🤏 Ushlash", { curl: 0.55, spread: 0, thumb: 0.45 }],
  ["🖐 Yumshoq", { curl: 0.25, spread: 0.15, thumb: 0.15 }],
];

/**
 * ✋ Finger bones: every character's hands get finger bones (added when the
 * model has none), and the hand pose can be set — open, fist, holding.
 */
export function FingerSection({ obj, asset }: { obj: ModelObject; asset: ModelAsset }) {
  const [info, setInfo] = useState("…");
  const pose = obj.fingers ?? DEFAULT_FINGER_POSE;
  const enabled = asset.fingerBones !== false;

  useEffect(() => {
    let alive = true;
    loadModelAsset(asset).then(
      (m) => alive && setInfo(describeFingers(m.fingers)),
      () => alive && setInfo("Model yuklanmadi"),
    );
    return () => {
      alive = false;
    };
  }, [asset]);

  const set = (p: Partial<FingerPose>) => useSceneStore.getState().setFingers(obj.id, { ...pose, ...p });
  const setEnabled = (on: boolean) => {
    const current = useAssetStore.getState().models[asset.id] ?? asset;
    useAssetStore.getState().putModel({ ...current, fingerBones: on });
  };

  return (
    <Section title="✋ Barmoq suyaklari" defaultOpen={!!obj.fingers}>
      <p className="text-[10px] leading-snug text-ed-muted">
        Qo&apos;lida barmoq suyagi yo&apos;q personajlarga 5 ta barmoq (har birida 3 tadan suyak) avtomatik qo&apos;shiladi.
        Barmoqlari bor modellar (Mixamo) o&apos;zinikini ishlatadi. Pastdagi qiymatlar barmoqlarni bukadi.
      </p>
      <div className="flex items-center gap-1.5 rounded bg-ed-field/60 px-1.5 py-1 text-[10px] text-ed-text">
        <Hand size={12} className="shrink-0 text-ed-muted" />
        <span className="min-w-0 flex-1">{info}</span>
      </div>
      <Checkbox label="Barmoqsiz qo'llarga suyak qo'shish" checked={enabled} onChange={setEnabled} />
      <div className="grid grid-cols-2 gap-1">
        {PRESETS.map(([label, p]) => (
          <button key={label} type="button" className={btn} onClick={() => useSceneStore.getState().setFingers(obj.id, p)}>
            {label}
          </button>
        ))}
      </div>
      <NumberField label="Musht" labelWidthClass="w-20" value={pose.curl} step={0.01} precision={2} min={0} max={1} onChange={(curl) => set({ curl: Math.min(1, Math.max(0, curl)) })} />
      <NumberField label="Yoyish" labelWidthClass="w-20" value={pose.spread} step={0.01} precision={2} min={-1} max={1} onChange={(spread) => set({ spread: Math.min(1, Math.max(-1, spread)) })} />
      <NumberField label="Bosh barmoq" labelWidthClass="w-20" value={pose.thumb} step={0.01} precision={2} min={0} max={1} onChange={(thumb) => set({ thumb: Math.min(1, Math.max(0, thumb)) })} />
      <button type="button" className={btn} onClick={() => useSceneStore.getState().setFingers(obj.id, null)}>
        <RotateCcw size={11} /> Dam olish holati
      </button>
    </Section>
  );
}
