"use client";

import { Brush } from "lucide-react";
import { NumberField } from "@/components/ui/NumberField";
import { Section } from "@/components/ui/Section";
import { BRUSH_KINDS } from "@/lib/brush";
import { useBrushStore } from "@/store/brushStore";

/** 🖌 Plant brush settings (what, how many, how wide) and the on / off switch. */
export function BrushSection() {
  const b = useBrushStore();

  return (
    <Section title="Mo'yqalam (daraxt, o't, gul ekish)">
      <label className="flex items-center gap-1.5 text-[11px] text-ed-muted">
        <span className="w-14 shrink-0">Nima</span>
        <select
          aria-label="Mo'yqalam bilan nima ekiladi"
          className="h-6 min-w-0 flex-1 rounded bg-ed-field px-1.5 text-[11px] text-ed-text outline-none"
          value={b.kind}
          onChange={(e) => b.set({ kind: e.target.value })}
        >
          {BRUSH_KINDS.map((k) => (
            <option key={k.id} value={k.id}>
              {k.label}
            </option>
          ))}
        </select>
      </label>
      <NumberField
        label="Soni"
        labelWidthClass="w-14"
        value={b.count}
        min={1}
        max={100}
        step={1}
        precision={0}
        onChange={(count) => b.set({ count: Math.max(1, Math.round(count)) })}
      />
      <NumberField
        label="Radius (m)"
        labelWidthClass="w-14"
        value={b.radius}
        min={0.2}
        max={50}
        step={0.1}
        precision={1}
        onChange={(radius) => b.set({ radius: Math.max(0.2, radius) })}
      />
      <NumberField
        label="O'lcham farqi"
        labelWidthClass="w-14"
        value={b.sizeJitter}
        min={0}
        max={0.8}
        step={0.05}
        precision={2}
        onChange={(sizeJitter) => b.set({ sizeJitter })}
      />
      <button
        type="button"
        onClick={() => b.set({ active: !b.active })}
        className={`flex h-7 items-center justify-center gap-1.5 rounded text-[11px] ${
          b.active ? "bg-ed-accent text-white hover:bg-ed-accent/80" : "bg-ed-field text-ed-text hover:bg-ed-hover"
        }`}
      >
        <Brush size={13} />
        {b.active ? "Mo'yqalam yoqilgan — o'chirish" : "Mo'yqalamni yoqish"}
      </button>
      <p className="text-[10px] leading-snug text-ed-muted">
        Yoqilganda yerni bosing — tanlangan joyga belgilangan soni ekiladi. Bosib turib sursangiz — yo&apos;l bo&apos;ylab ekiladi.
        Kamerani o&apos;ng tugma bilan aylantiring.
      </p>
    </Section>
  );
}
