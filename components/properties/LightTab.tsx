"use client";

import { MathUtils } from "three";
import { ColorField } from "@/components/ui/ColorField";
import { NumberField } from "@/components/ui/NumberField";
import { Checkbox, Section } from "@/components/ui/Section";
import { DEFAULT_INTENSITY, LIGHT_EFFECTS, LIGHT_LABELS } from "@/lib/lights";
import { LIGHT_ICONS } from "@/lib/primitiveIcons";
import { useSceneStore } from "@/store/sceneStore";
import type { LightEffect, LightKind, LightObject, LightProps } from "@/types/scene";

const KINDS: LightKind[] = ["sun", "point", "spot"];
const QUICK_COLORS = ["#ffffff", "#fff4e0", "#ffd9a0", "#ff9a40", "#ff2020", "#ff40d0", "#2050ff", "#40c8ff", "#40ff80", "#cfe8ff"];

/** Light tab: type, color, power, range/cone and shadows. */
export function LightTab({ obj }: { obj: LightObject }) {
  const updateLight = useSceneStore((s) => s.updateLight);
  const l = obj.light;
  const update = (patch: Partial<LightProps>) => updateLight(obj.id, patch);

  return (
    <div className="flex flex-col gap-2 p-2">
      <Section title="Light">
        <div className="grid grid-cols-3 gap-1" role="radiogroup" aria-label="Light type">
          {KINDS.map((kind) => {
            const Icon = LIGHT_ICONS[kind];
            const active = l.kind === kind;
            return (
              <button
                key={kind}
                type="button"
                role="radio"
                aria-checked={active}
                // Units differ between light types, so reset to that type's default power.
                onClick={() => !active && update({ kind, intensity: DEFAULT_INTENSITY[kind] })}
                className={`flex h-7 items-center justify-center gap-1.5 rounded text-[11px] ${
                  active ? "bg-ed-accent text-white" : "bg-ed-field text-ed-text hover:bg-ed-hover"
                }`}
              >
                <Icon size={13} />
                {LIGHT_LABELS[kind]}
              </button>
            );
          })}
        </div>

        <Checkbox label="On" checked={l.on} onChange={(on) => update({ on })} />
        <ColorField label="Color" value={l.color} onChange={(color) => update({ color })} />
        <div className="flex flex-wrap gap-1" aria-label="Quick colors">
          {QUICK_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              title={c}
              aria-label={`Color ${c}`}
              onClick={() => update({ color: c })}
              className="h-4 w-4 rounded-sm border border-ed-border hover:ring-1 hover:ring-ed-accent"
              style={{ background: c }}
            />
          ))}
        </div>
        <NumberField
          label={l.kind === "sun" ? "Strength" : "Power"}
          labelWidthClass="w-24"
          value={l.intensity}
          min={0}
          step={l.kind === "sun" ? 0.02 : 0.5}
          precision={2}
          onChange={(intensity) => update({ intensity })}
        />

        {l.kind !== "sun" && (
          <NumberField
            label="Range"
            labelWidthClass="w-24"
            value={l.distance}
            min={0}
            step={0.05}
            precision={2}
            suffix={l.distance === 0 ? " (∞)" : " m"}
            onChange={(distance) => update({ distance })}
          />
        )}

        {l.kind === "spot" && (
          <>
            <NumberField
              label="Cone Angle"
              labelWidthClass="w-24"
              value={MathUtils.radToDeg(l.angle * 2)}
              min={1}
              max={179}
              step={0.5}
              precision={1}
              suffix="°"
              onChange={(deg) => update({ angle: MathUtils.degToRad(deg / 2) })}
            />
            <NumberField
              label="Blend"
              labelWidthClass="w-24"
              value={l.penumbra}
              min={0}
              max={1}
              step={0.005}
              onChange={(penumbra) => update({ penumbra })}
            />
          </>
        )}

        {l.kind !== "point" && (
          <p className="text-[10px] leading-relaxed text-ed-muted">
            Shines along the dashed line. Rotate the light (R) to aim it.
          </p>
        )}
      </Section>

      <Section title="Effect">
        <div className="flex items-center gap-2">
          <span className="w-24 shrink-0 text-[11px] text-ed-muted">Effect</span>
          <select
            aria-label="Light effect"
            className="h-6 min-w-0 flex-1 rounded bg-ed-field px-1.5 text-[11px] text-ed-text outline-none ring-ed-accent focus:ring-1"
            value={l.effect}
            onChange={(e) => update({ effect: e.target.value as LightEffect })}
          >
            {LIGHT_EFFECTS.map((fx) => (
              <option key={fx.id} value={fx.id}>
                {fx.label}
              </option>
            ))}
          </select>
        </div>
        {l.effect !== "none" && (
          <NumberField
            label="Speed"
            labelWidthClass="w-24"
            value={l.speed}
            min={0.05}
            max={5}
            step={0.01}
            precision={2}
            onChange={(speed) => update({ speed })}
          />
        )}
        {l.effect === "siren" && (
          <ColorField label="Second Color" value={l.color2} onChange={(color2) => update({ color2 })} />
        )}
      </Section>

      <Section title="Shadow">
        <Checkbox label="Cast Shadows" checked={l.castShadow} onChange={(castShadow) => update({ castShadow })} />
      </Section>
    </div>
  );
}
