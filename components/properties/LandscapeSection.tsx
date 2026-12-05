"use client";

import { ColorField } from "@/components/ui/ColorField";
import { NumberField } from "@/components/ui/NumberField";
import { Checkbox, Section } from "@/components/ui/Section";
import { DEFAULT_GRADE, LANDSCAPE_LOOKS, lookPatch } from "@/lib/environment/landscape";
import { useSceneStore } from "@/store/sceneStore";
import type { GradeSettings, LandscapeSettings } from "@/types/scene";

const btn = "h-6 rounded bg-ed-field px-1 text-[11px] text-ed-text hover:bg-ed-hover";
const on = "bg-ed-accent/60 text-white hover:bg-ed-accent/70";

/** Turn on a landscape look (sky, grass, haze, ambient light and grading together). */
export function applyLandscapeLook(id: string) {
  const s = useSceneStore.getState();
  s.updateWorld(lookPatch(id, s.world.landscape));
}

/** 🏞 Stylized landscape: sky, hills and wind-blown grass (World tab). */
export function LandscapeSection() {
  const L = useSceneStore((s) => s.world.landscape);
  const updateWorld = useSceneStore((s) => s.updateWorld);
  const set = (patch: Partial<LandscapeSettings>) => L && updateWorld({ landscape: { ...L, ...patch } });

  return (
    <Section title="🏞 Landshaft (stilize muhit)" defaultOpen={!!L?.enabled}>
      <p className="text-[10px] leading-snug text-ed-muted">
        Gradient osmon, bulutlar, tepaliklar va shamolda chayqaladigan o&apos;t. Bitta ko&apos;rinishni tanlang — osmon,
        tuman, yorug&apos;lik va rang ishlovi birga sozlanadi.
      </p>
      <div className="grid grid-cols-3 gap-1">
        {LANDSCAPE_LOOKS.map((l) => (
          <button
            key={l.id}
            type="button"
            className={`${btn} ${L?.enabled && L.look === l.id ? on : ""}`}
            onClick={() => applyLandscapeLook(l.id)}
          >
            {l.label}
          </button>
        ))}
      </div>
      {L && <Checkbox label="Landshaftni ko'rsatish" checked={L.enabled} onChange={(enabled) => set({ enabled })} />}
      {L?.enabled && (
        <>
          <ColorField label="Osmon tepa" value={L.skyTop} onChange={(skyTop) => set({ skyTop })} />
          <ColorField label="Ufq" value={L.skyHorizon} onChange={(skyHorizon) => set({ skyHorizon })} />
          <ColorField label="Bulut" value={L.cloudColor} onChange={(cloudColor) => set({ cloudColor })} />
          <NumberField label="Bulutlar" labelWidthClass="w-24" value={L.clouds} min={0} max={1} step={0.01} precision={2} onChange={(clouds) => set({ clouds })} />
          <NumberField label="Tepaliklar" labelWidthClass="w-24" value={L.hills} min={0} max={30} step={0.1} precision={1} suffix=" m" onChange={(hills) => set({ hills })} />
          <NumberField
            label="Tekis maydon"
            labelWidthClass="w-24"
            value={L.flatRadius}
            min={2}
            max={60}
            step={0.5}
            precision={1}
            suffix=" m"
            onChange={(flatRadius) => set({ flatRadius })}
          />
          <div className="flex gap-1">
            <button type="button" className={`${btn} flex-1`} onClick={() => set({ seed: L.seed + 1 })}>
              🎲 Boshqa tepaliklar
            </button>
          </div>
          <Checkbox label="O't" checked={L.grass} onChange={(grass) => set({ grass })} />
          {L.grass && (
            <>
              <ColorField label="O't osti" value={L.grassBase} onChange={(grassBase) => set({ grassBase })} />
              <ColorField label="O't uchi" value={L.grassTip} onChange={(grassTip) => set({ grassTip })} />
              <NumberField
                label="Zichligi"
                labelWidthClass="w-24"
                value={L.grassDensity}
                min={0}
                max={80}
                step={1}
                precision={0}
                suffix="/m²"
                onChange={(grassDensity) => set({ grassDensity: Math.max(0, grassDensity) })}
              />
              <NumberField
                label="Balandligi"
                labelWidthClass="w-24"
                value={L.grassHeight}
                min={0.05}
                max={2}
                step={0.01}
                precision={2}
                suffix=" m"
                onChange={(grassHeight) => set({ grassHeight: Math.max(0.05, grassHeight) })}
              />
              <NumberField
                label="Qamrovi"
                labelWidthClass="w-24"
                value={L.grassRadius}
                min={10}
                max={120}
                step={1}
                precision={0}
                suffix=" m"
                onChange={(grassRadius) => set({ grassRadius: Math.max(10, grassRadius) })}
              />
              <p className="text-[10px] leading-snug text-ed-muted">
                Shamol kuchi va yo&apos;nalishi Ob-havo bo&apos;limidan olinadi. Juda zich o&apos;t kuchsiz kompyuterda
                sekinlashtirishi mumkin.
              </p>
            </>
          )}
        </>
      )}
    </Section>
  );
}

/** 🎨 Final grading: vignette, grain, saturation, contrast, warmth. */
export function GradeSection() {
  const g = useSceneStore((s) => s.world.grade) ?? DEFAULT_GRADE;
  const updateWorld = useSceneStore((s) => s.updateWorld);
  const set = (patch: Partial<GradeSettings>) => updateWorld({ grade: { ...g, ...patch } });

  return (
    <Section title="🎨 Rang ishlovi (kino ko'rinishi)" defaultOpen={g.enabled}>
      <Checkbox label="Yoqish" checked={g.enabled} onChange={(enabled) => set({ enabled })} />
      {g.enabled && (
        <>
          <NumberField label="Vinyetka" labelWidthClass="w-24" value={g.vignette} min={0} max={1} step={0.01} precision={2} onChange={(vignette) => set({ vignette })} />
          <NumberField label="Donadorlik" labelWidthClass="w-24" value={g.grain} min={0} max={1} step={0.01} precision={2} onChange={(grain) => set({ grain })} />
          <NumberField label="To'yinganlik" labelWidthClass="w-24" value={g.saturation} min={0} max={2} step={0.01} precision={2} onChange={(saturation) => set({ saturation })} />
          <NumberField label="Kontrast" labelWidthClass="w-24" value={g.contrast} min={0.5} max={1.5} step={0.01} precision={2} onChange={(contrast) => set({ contrast })} />
          <NumberField label="Iliqlik" labelWidthClass="w-24" value={g.warmth} min={-1} max={1} step={0.01} precision={2} onChange={(warmth) => set({ warmth })} />
        </>
      )}
    </Section>
  );
}
