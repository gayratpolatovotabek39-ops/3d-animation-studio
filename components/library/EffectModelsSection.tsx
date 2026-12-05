"use client";

import { addEffectModel, EFFECT_GROUPS, EFFECT_MODELS, effectThumb } from "@/lib/models/effectLibrary";
import { ModelGridSection } from "./ModelGridSection";

/** Animated effects (fire, smoke, explosions); they attach to the selected character. */
export function EffectModelsSection() {
  return (
    <ModelGridSection
      title="Effects (fire, smoke)"
      groups={EFFECT_GROUPS}
      items={EFFECT_MODELS}
      thumb={effectThumb}
      add={addEffectModel}
      note="Personaj tanlangan bo'lsa, effekt unga bog'lanadi. Qayerda va qachon chiqishini 🔗 Tugunlar panelida belgilang."
    />
  );
}
