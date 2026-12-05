"use client";

import { useEffect, useState } from "react";
import { Wind } from "lucide-react";
import { NumberField } from "@/components/ui/NumberField";
import { Checkbox, Section } from "@/components/ui/Section";
import { clothParts, DEFAULT_CLOTH } from "@/lib/effects/cloth";
import { loadModelAsset } from "@/lib/models/modelLoader";
import { useSceneStore } from "@/store/sceneStore";
import type { ClothSettings, ModelAsset, ModelObject } from "@/types/scene";

/**
 * 🧥 Cloth physics: pick the parts of the model that are fabric (cape, skirt,
 * coat, flag…). They sway in the wind (World → Weather) and swing behind the
 * character when it moves or walks.
 */
export function ClothSection({ obj, asset }: { obj: ModelObject; asset: ModelAsset }) {
  const setCloth = useSceneStore((s) => s.setCloth);
  const [parts, setParts] = useState<{ name: string; tris: number }[] | null>(null);
  useEffect(() => {
    let alive = true;
    loadModelAsset(asset)
      .then((l) => alive && setParts(clothParts(l.scene)))
      .catch(() => alive && setParts([]));
    return () => {
      alive = false;
    };
  }, [asset]);

  const cloth = obj.cloth ?? null;
  const c: ClothSettings = cloth ?? DEFAULT_CLOTH;
  const update = (patch: Partial<ClothSettings>) => setCloth(obj.id, { ...c, ...patch });
  const toggle = (name: string, on: boolean) =>
    update({ parts: on ? [...c.parts, name] : c.parts.filter((p) => p !== name) });

  return (
    <Section title="Kiyim fizikasi (shamol, yurish)" defaultOpen={!!cloth?.parts.length}>
      <p className="text-[10px] leading-snug text-ed-muted">
        Qaysi qismlar mato ekanini belgilang (plash, yubka, kiyim, bayroq…). Ular shamolda tebranadi va personaj
        yurganda / harakatlanganda orqaga silkinadi. Shamolni World → Weather da sozlang.
      </p>
      {parts === null ? (
        <p className="text-[10px] text-ed-muted">Yuklanmoqda…</p>
      ) : (
        <div className="flex max-h-40 flex-col gap-0.5 overflow-y-auto rounded border border-ed-border p-1">
          {parts.map((p) => (
            <Checkbox
              key={p.name}
              label={`${p.name} (${Math.round(p.tris).toLocaleString()} uchb.)`}
              checked={c.parts.includes(p.name)}
              onChange={(on) => toggle(p.name, on)}
            />
          ))}
          {!parts.length && <p className="text-[10px] text-ed-muted">Bu modelda qism yo&apos;q.</p>}
        </div>
      )}
      {c.parts.length > 0 && (
        <>
          <NumberField
            label="Kuchi"
            labelWidthClass="w-20"
            value={c.strength}
            min={0}
            max={2}
            step={0.05}
            precision={2}
            onChange={(strength) => update({ strength })}
          />
          <NumberField
            label="Qattiqligi"
            labelWidthClass="w-20"
            value={c.stiffness}
            min={0}
            max={1}
            step={0.05}
            precision={2}
            onChange={(stiffness) => update({ stiffness })}
          />
          <NumberField
            label="Tikilgan joy"
            labelWidthClass="w-20"
            value={c.pin}
            min={0}
            max={0.9}
            step={0.05}
            precision={2}
            onChange={(pin) => update({ pin })}
          />
          <Checkbox
            label="Yuzalarni maydalash (silliq egiladi)"
            checked={c.subdivide}
            onChange={(subdivide) => update({ subdivide })}
          />
          <button
            type="button"
            className="flex h-6 items-center justify-center gap-1 rounded bg-ed-field text-[11px] text-ed-text hover:bg-red-500/20 hover:text-red-300"
            onClick={() => setCloth(obj.id, null)}
          >
            <Wind size={12} /> Kiyim fizikasini o&apos;chirish
          </button>
          <p className="text-[10px] leading-snug text-ed-muted">
            Qattiqlik: 0 — yengil ipak, 1 — qalin charm. Tikilgan joy: har qismning yuqori ulushi qimirlamaydi (yelka,
            bel).
          </p>
        </>
      )}
    </Section>
  );
}
