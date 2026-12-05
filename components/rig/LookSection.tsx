"use client";

import { useEffect, useState } from "react";
import { Eye, Plus, X } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { NumberField } from "@/components/ui/NumberField";
import { Checkbox, Section } from "@/components/ui/Section";
import { DEFAULT_LOOK, describeLook } from "@/lib/animation/lookAt";
import { loadModelAsset } from "@/lib/models/modelLoader";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import type { LookKey, LookSettings, ModelAsset, ModelObject } from "@/types/scene";

const btn =
  "flex h-6 flex-1 items-center justify-center gap-1 rounded bg-ed-field px-1.5 text-[11px] text-ed-text hover:bg-ed-hover";
const hint = "text-[10px] leading-snug text-ed-muted";
const LW = "w-24";
const AHEAD = "";

/**
 * 👀 Where the character looks: head, neck and eyes turn on top of its
 * animation — ahead while walking, at whoever it talks to, or at any object
 * from a chosen frame on the timeline.
 */
export function LookSection({ obj, asset }: { obj: ModelObject; asset: ModelAsset }) {
  const [info, setInfo] = useState("…");
  const look = obj.look ?? { ...DEFAULT_LOOK, enabled: false };
  const frame = useEditorStore((s) => s.currentFrame);
  // Everything else in the scene can be looked at.
  const choices = useSceneStore(
    useShallow((s) =>
      s.order
        .filter((id) => id !== obj.id && s.objects[id])
        .map((id) => `${id}\u0001${s.objects[id].name}`),
    ),
  ).map((x) => x.split("\u0001") as [string, string]);

  useEffect(() => {
    let alive = true;
    loadModelAsset(asset).then(
      (m) => alive && setInfo(describeLook(m.look)),
      () => alive && setInfo("Model yuklanmadi"),
    );
    return () => {
      alive = false;
    };
  }, [asset]);

  const set = (p: Partial<LookSettings>) => useSceneStore.getState().setLook(obj.id, { ...look, ...p });
  const setKey = (id: string, p: Partial<LookKey>) =>
    set({ keys: look.keys.map((k) => (k.id === id ? { ...k, ...p } : k)).sort((a, b) => a.frame - b.frame) });
  const addKey = () => {
    const existing = look.keys.find((k) => k.frame === frame);
    if (existing) return;
    const id = Math.random().toString(36).slice(2, 10);
    set({ keys: [...look.keys, { id, frame, targetId: null }].sort((a, b) => a.frame - b.frame) });
  };

  return (
    <Section title="👀 Qarash (bosh va ko'z)" defaultOpen={!!obj.look?.enabled}>
      <p className={hint}>
        Bosh, bo&apos;yin va ko&apos;zlar animatsiya ustidan tabiiy buriladi: yurganda oldinga (burilishdan oldin o&apos;sha
        tomonga), turganda yonidagi personajga, yoki vaqt chizig&apos;ida tanlangan kadrdan boshlab istalgan narsaga.
      </p>
      <div className="flex items-center gap-1.5 rounded bg-ed-field/60 px-1.5 py-1 text-[10px] text-ed-text">
        <Eye size={12} className="shrink-0 text-ed-muted" />
        <span className="min-w-0 flex-1">{info}</span>
      </div>
      <Checkbox label="Qarashni yoqish" checked={look.enabled} onChange={(enabled) => set({ enabled })} />

      {look.enabled && (
        <>
          <div className="text-[10px] font-semibold uppercase tracking-wide text-ed-muted">Qayerga qaraydi</div>
          <p className={hint}>
            Har bir qator: shu kadrdan boshlab nimaga qaraydi. &quot;Yo&apos;l bo&apos;ylab&quot; — yurgan tomoniga yoki tabiiy
            atrofga. Bosh yangi nishonga silliq buriladi.
          </p>
          {look.keys.length === 0 && <p className={hint}>Hali qator yo&apos;q — butun vaqt yo&apos;l bo&apos;ylab qaraydi.</p>}
          {look.keys.map((k) => (
            <div key={k.id} className="flex items-center gap-1">
              <div className="w-16 shrink-0">
                <NumberField
                  label="Kadr"
                  labelWidthClass="w-7"
                  value={k.frame}
                  step={1}
                  precision={0}
                  min={0}
                  onChange={(v) => setKey(k.id, { frame: Math.max(0, Math.round(v)) })}
                />
              </div>
              <select
                className="h-6 min-w-0 flex-1 rounded bg-ed-field px-1 text-[11px] text-ed-text"
                value={k.targetId ?? AHEAD}
                onChange={(e) => setKey(k.id, { targetId: e.target.value || null })}
              >
                <option value={AHEAD}>🚶 Yo&apos;l bo&apos;ylab / tabiiy</option>
                {choices.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
                {k.targetId && !choices.some(([id]) => id === k.targetId) && <option value={k.targetId}>(o&apos;chirilgan)</option>}
              </select>
              <button
                type="button"
                title="Qatorni o'chirish"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-ed-muted hover:bg-ed-hover hover:text-ed-text"
                onClick={() => set({ keys: look.keys.filter((x) => x.id !== k.id) })}
              >
                <X size={12} />
              </button>
            </div>
          ))}
          <button type="button" className={btn} onClick={addKey} disabled={look.keys.some((k) => k.frame === frame)}>
            <Plus size={11} /> {frame}-kadrdan qarashni qo&apos;shish
          </button>

          <div className="text-[10px] font-semibold uppercase tracking-wide text-ed-muted">Qanday qaraydi</div>
          <NumberField label="Bosh kuchi" labelWidthClass={LW} value={look.strength} step={0.01} precision={2} min={0} max={1} onChange={(v) => set({ strength: Math.min(1, Math.max(0, v)) })} />
          <p className={hint}>1 — bosh to&apos;liq buriladi; 0.5 — yarmini bosh, qolganini ko&apos;z bajaradi.</p>
          <NumberField label="Silliqlik" labelWidthClass={LW} value={look.smoothing} step={0.01} precision={2} min={0.05} max={2} suffix=" s" onChange={(v) => set({ smoothing: Math.min(2, Math.max(0.05, v)) })} />
          <p className={hint}>Bosh yangi tomonga necha soniyada buriladi. 0.2 — tez, 0.5 — tabiiy, 1+ — sekin, o&apos;ychan.</p>
          <NumberField label="Chap-o'ng chegara" labelWidthClass={LW} value={look.maxYaw} step={1} precision={0} min={0} max={120} suffix="°" onChange={(v) => set({ maxYaw: Math.min(120, Math.max(0, v)) })} />
          <NumberField label="Tepa-past chegara" labelWidthClass={LW} value={look.maxPitch} step={1} precision={0} min={0} max={80} suffix="°" onChange={(v) => set({ maxPitch: Math.min(80, Math.max(0, v)) })} />
          <p className={hint}>Bosh bundan ortiq burilmaydi (odamda ~75° va ~35°); nishon orqada qolsa faqat ko&apos;z qaraydi.</p>
          <NumberField label="Jonlilik" labelWidthClass={LW} value={look.life} step={0.01} precision={2} min={0} max={1} onChange={(v) => set({ life: Math.min(1, Math.max(0, v)) })} />
          <p className={hint}>Mayda bosh harakatlari, atrofga qarab qo&apos;yish va ko&apos;z sakrashlari. 0 — qotgan, 0.5 — tabiiy.</p>
          <Checkbox label="Ko'zlar ham qarasin" checked={look.eyes} onChange={(eyes) => set({ eyes })} />
          <Checkbox label="Turganda yonidagi personajga qarasin (suhbat)" checked={look.autoNearby} onChange={(autoNearby) => set({ autoNearby })} />
        </>
      )}
    </Section>
  );
}
