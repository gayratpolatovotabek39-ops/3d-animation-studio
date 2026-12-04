"use client";

import { Section } from "@/components/ui/Section";
import { EFFECT_INFO } from "@/lib/effects/characterEffects";
import { selectedObjectIds } from "@/lib/editorActions";
import { useSceneStore } from "@/store/sceneStore";
import type { CharacterEffect, SceneObject } from "@/types/scene";

const KINDS = Object.keys(EFFECT_INFO) as CharacterEffect[];

/**
 * ✨ Effects (from Chizma Sahna): pick one effect for the object, or none.
 * With several objects selected, the choice goes to every selected mesh/model.
 */
export function EffectsSection({ obj }: { obj: SceneObject }) {
  const current = obj.effect ?? null;

  const apply = (effect: CharacterEffect | null) => {
    const { objects, setEffect } = useSceneStore.getState();
    const ids = selectedObjectIds().filter((id) => objects[id]?.type === "mesh" || objects[id]?.type === "model");
    for (const id of ids.includes(obj.id) ? ids : [obj.id]) setEffect(id, effect);
  };

  return (
    <Section title="Effects" defaultOpen={!!current}>
      <div className="grid grid-cols-2 gap-1.5">
        <EffectButton label="Yo'q" icon="⊘" active={!current} onClick={() => apply(null)} title="Effektni olib tashlash" />
        {KINDS.map((k) => (
          <EffectButton
            key={k}
            label={EFFECT_INFO[k].name}
            icon={EFFECT_INFO[k].icon}
            active={current === k}
            title={EFFECT_INFO[k].desc}
            onClick={() => apply(current === k ? null : k)}
          />
        ))}
      </div>
      <p className="text-[10px] leading-snug text-ed-muted">
        {current ? EFFECT_INFO[current].desc : "Personajga yoki obyektga effekt biriktiring."} Videoga ham yoziladi.
      </p>
    </Section>
  );
}

function EffectButton({
  label,
  icon,
  active,
  title,
  onClick,
}: {
  label: string;
  icon: string;
  active: boolean;
  title: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-pressed={active}
      onClick={onClick}
      className={`flex h-7 items-center gap-1.5 rounded border px-2 text-[11px] ${
        active ? "border-ed-accent bg-ed-accent/40 text-white" : "border-ed-border bg-ed-field text-ed-text hover:bg-ed-hover"
      }`}
    >
      <span className="text-[13px] leading-none">{icon}</span>
      <span className="truncate">{label}</span>
    </button>
  );
}
