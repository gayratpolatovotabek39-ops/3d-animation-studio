"use client";

import { ColorField } from "@/components/ui/ColorField";
import { NumberField } from "@/components/ui/NumberField";
import { Checkbox, Section } from "@/components/ui/Section";
import { PhysicsWorldSection } from "./PhysicsSection";
import { BrushSection } from "./BrushSection";
import { GradeSection, LandscapeSection } from "./LandscapeSection";
import { useSceneStore } from "@/store/sceneStore";
import { setAllLightsOn } from "@/lib/editorActions";
import { DAYLIGHT_PRESETS } from "@/lib/lights";
import { DEFAULT_BLOOM } from "@/lib/render/bloom";
import type { BloomSettings, FogSettings, WeatherSettings, WeatherType, WorldSettings } from "@/types/scene";

const btn = "h-6 rounded bg-ed-field px-1 text-[11px] text-ed-text hover:bg-ed-hover";

/** World tab: background, ambient light, reflections and fog (scene-wide). */
export function WorldTab() {
  const world = useSceneStore((s) => s.world);
  const updateWorld = useSceneStore((s) => s.updateWorld);
  const fog = world.fog;
  const updateFog = (patch: Partial<FogSettings>) => updateWorld({ fog: { ...fog, ...patch } });

  return (
    <div className="flex flex-col gap-2 p-2">
      <BrushSection />
      <LandscapeSection />
      <Section title="Time of Day">
        <div className="grid grid-cols-4 gap-1">
          {DAYLIGHT_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() =>
                // Fog follows the background so dark scenes don't get a bright haze.
                updateWorld({ ...p.world, fog: { ...fog, color: p.world.backgroundColor ?? fog.color } })
              }
              className={btn}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-1">
          <button type="button" className={btn} onClick={() => setAllLightsOn(true)}>
            All lights on
          </button>
          <button type="button" className={btn} onClick={() => setAllLightsOn(false)}>
            All lights off
          </button>
        </div>
      </Section>

      <Section title="Background">
        <ColorField
          label="Color"
          value={world.backgroundColor}
          onChange={(backgroundColor) => updateWorld({ backgroundColor })}
        />
      </Section>

      <Section title="Ambient Light">
        <ColorField
          label="Sky"
          value={world.ambientSkyColor}
          onChange={(ambientSkyColor) => updateWorld({ ambientSkyColor })}
        />
        <ColorField
          label="Ground"
          value={world.ambientGroundColor}
          onChange={(ambientGroundColor) => updateWorld({ ambientGroundColor })}
        />
        <NumberField
          label="Strength"
          labelWidthClass="w-24"
          value={world.ambientIntensity}
          min={0}
          max={3}
          step={0.01}
          precision={2}
          onChange={(ambientIntensity) => updateWorld({ ambientIntensity })}
        />
        <NumberField
          label="Reflections"
          labelWidthClass="w-24"
          value={world.environmentIntensity}
          min={0}
          max={3}
          step={0.01}
          precision={2}
          onChange={(environmentIntensity) => updateWorld({ environmentIntensity })}
        />
      </Section>

      <Section title="Fog">
        <Checkbox label="Enable Fog" checked={fog.enabled} onChange={(enabled) => updateFog({ enabled })} />
        {fog.enabled && (
          <>
            <ColorField label="Color" value={fog.color} onChange={(color) => updateFog({ color })} />
            <button
              type="button"
              onClick={() => updateFog({ color: world.backgroundColor })}
              className="h-6 rounded bg-ed-field text-[11px] text-ed-text hover:bg-ed-hover"
            >
              Match background color
            </button>
            <NumberField
              label="Start"
              labelWidthClass="w-24"
              value={fog.near}
              min={0}
              step={0.1}
              precision={1}
              suffix=" m"
              onChange={(near) => updateFog({ near })}
            />
            <NumberField
              label="End"
              labelWidthClass="w-24"
              value={fog.far}
              min={0.1}
              step={0.1}
              precision={1}
              suffix=" m"
              onChange={(far) => updateFog({ far })}
            />
          </>
        )}
      </Section>

      <BloomSection />

      <GradeSection />

      <WeatherSection />

      <PhysicsWorldSection />
    </div>
  );
}

const WEATHER_PRESETS: { type: WeatherType; label: string; look?: Partial<WorldSettings> }[] = [
  { type: "clear", label: "☀ Clear" },
  {
    type: "rain",
    label: "🌧 Rain",
    look: { backgroundColor: "#5b6470", fog: { enabled: true, color: "#5b6470", near: 6, far: 45 } },
  },
  {
    type: "storm",
    label: "⛈ Storm",
    look: { backgroundColor: "#262b33", ambientIntensity: 0.35, fog: { enabled: true, color: "#262b33", near: 4, far: 35 } },
  },
  {
    type: "snow",
    label: "❄ Snow",
    look: { backgroundColor: "#c9d2db", fog: { enabled: true, color: "#c9d2db", near: 5, far: 40 } },
  },
];

/** Weather (from Chizma Sahna): rain, storm with lightning, snow, wind. */
function WeatherSection() {
  const world = useSceneStore((s) => s.world);
  const updateWorld = useSceneStore((s) => s.updateWorld);
  const w: WeatherSettings = world.weather ?? { type: "clear", intensity: 0.6, wind: 0.5, windDirection: 45 };
  const set = (patch: Partial<WeatherSettings>) => updateWorld({ weather: { ...w, ...patch } });

  return (
    <Section title="Weather">
      <div className="grid grid-cols-4 gap-1">
        {WEATHER_PRESETS.map((p) => (
          <button
            key={p.type}
            type="button"
            onClick={() => updateWorld({ ...p.look, weather: { ...w, type: p.type } })}
            className={`h-7 rounded text-[10px] ${
              w.type === p.type ? "bg-ed-accent text-white" : "bg-ed-field text-ed-text hover:bg-ed-hover"
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
      {w.type !== "clear" && (
        <NumberField label="Intensity" labelWidthClass="w-24" value={w.intensity} min={0.05} max={1} step={0.01} onChange={(intensity) => set({ intensity })} />
      )}
      {/* Wind works in every weather: it sways trees and grass. */}
      <>
          <NumberField label="Wind" labelWidthClass="w-24" value={w.wind} min={0} max={3} step={0.02} onChange={(wind) => set({ wind })} />
          <NumberField label="Direction" labelWidthClass="w-24" value={w.windDirection} step={1} precision={0} suffix="°" onChange={(windDirection) => set({ windDirection })} />
          <Checkbox label="🍂 Flying leaves" checked={!!w.leaves} onChange={(leaves) => set({ leaves })} />
          <p className="text-[10px] leading-relaxed text-ed-muted">
            Wind sways trees, bushes and grass. Rain, snow, leaves and sway move with the timeline: press Play (or
            render) to see them. Presets also set sky color and fog.
          </p>
        </>
    </Section>
  );
}

/** Bloom: glow around bright pixels (neon / emissive materials, lamps). Applies to renders too. */
function BloomSection() {
  const bloom = useSceneStore((s) => s.world.bloom) ?? DEFAULT_BLOOM;
  const updateWorld = useSceneStore((s) => s.updateWorld);
  const set = (patch: Partial<BloomSettings>) => updateWorld({ bloom: { ...bloom, ...patch } });

  return (
    <Section title="Bloom (Glow)">
      <Checkbox label="Enable Bloom" checked={bloom.enabled} onChange={(enabled) => set({ enabled })} />
      {bloom.enabled && (
        <>
          <NumberField label="Strength" labelWidthClass="w-24" value={bloom.strength} min={0} max={3} step={0.01} precision={2} onChange={(strength) => set({ strength })} />
          <NumberField label="Radius" labelWidthClass="w-24" value={bloom.radius} min={0} max={1} step={0.01} precision={2} onChange={(radius) => set({ radius })} />
          <NumberField label="Threshold" labelWidthClass="w-24" value={bloom.threshold} min={0} max={2} step={0.01} precision={2} onChange={(threshold) => set({ threshold })} />
          <p className="text-[10px] leading-relaxed text-ed-muted">
            Bright things glow: Neon / Cyber materials (Emission strength above 1) and lights. Lower the threshold
            to make more of the scene glow. Works best on a dark background.
          </p>
        </>
      )}
    </Section>
  );
}
