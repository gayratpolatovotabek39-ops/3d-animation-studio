"use client";

import {
  Camera,
  Flame,
  Flower2,
  Layers,
  Lamp,
  Leaf,
  LampCeiling,
  Lightbulb,
  LightbulbOff,
  Loader2,
  Moon,
  Mountain,
  Palette,
  PersonStanding,
  Play,
  Upload,
  Siren,
  Sprout,
  Sun,
  Sunrise,
  Sunset,
  TreeDeciduous,
  Trees,
  X,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useRef, useState, type ChangeEvent } from "react";
import { Panel } from "@/components/ui/Panel";
import { LibrarySection } from "./LibrarySection";
import { MotionsSection } from "./MotionsSection";
import { PeopleSection } from "./PeopleSection";
import { PropsSection } from "./PropsSection";
import { MonstersSection } from "./MonstersSection";
import { EffectModelsSection } from "./EffectModelsSection";
import { VehiclesSection } from "./VehiclesSection";
import { ModelFolderList, SaveToFolderButton } from "./ModelFolders";
import { useModelFolders } from "@/lib/models/modelFolders";
import { createModelAsset, MODEL_ACCEPT } from "@/lib/models/modelLoader";
import { useAssetStore } from "@/store/assetStore";
import { ENV_ASSET_LABELS, ENV_ASSET_TYPES } from "@/lib/assets/environment";
import {
  addCamera,
  addLight,
  addLightPreset,
  addModelInstance,
  addPrimitive,
  addStrip,
  scatterEnvAsset,
} from "@/lib/editorActions";
import { useSelectedObject } from "@/hooks/useSelectedObject";
import { useSelectionStore } from "@/store/selectionStore";
import { useSceneStore } from "@/store/sceneStore";
import { LANDSCAPE_LOOKS } from "@/lib/environment/landscape";
import { applyLandscapeLook } from "@/components/properties/LandscapeSection";
import { LIGHT_LABELS, LIGHT_PRESETS } from "@/lib/lights";
import { LIGHT_ICONS, PRIMITIVE_ICONS } from "@/lib/primitiveIcons";
import type { LightKind, PrimitiveType } from "@/types/scene";

interface LibraryItem {
  id: string;
  label: string;
  icon: LucideIcon;
  /** Present when the item can be added; others arrive in later phases. */
  onAdd?: () => void;
  comingIn?: string;
}

interface LibraryCategory {
  title: string;
  items: LibraryItem[];
}

const primitive = (geometry: PrimitiveType, label: string): LibraryItem => ({
  id: geometry,
  label,
  icon: PRIMITIVE_ICONS[geometry],
  onAdd: () => addPrimitive(geometry),
});

const light = (kind: LightKind): LibraryItem => ({
  id: kind,
  label: LIGHT_LABELS[kind],
  icon: LIGHT_ICONS[kind],
  onAdd: () => addLight(kind),
});

const PRESET_ICONS: Record<string, LucideIcon> = {
  bulb: Lightbulb,
  spot: LampCeiling,
  candle: Flame,
  fire: Flame,
  siren: Siren,
  street: Lamp,
  stage: LampCeiling,
  broken: LightbulbOff,
  rgb: Palette,
};

const LOOK_ICONS: Record<string, LucideIcon> = { dusk: Sunset, morning: Sunrise, day: Sun, autumn: Leaf, night: Moon };

const categories: LibraryCategory[] = [
  {
    title: "Primitives",
    items: [
      primitive("box", "Cube"),
      primitive("sphere", "Sphere"),
      primitive("cylinder", "Cylinder"),
      primitive("cone", "Cone"),
      primitive("torus", "Torus"),
      primitive("plane", "Plane"),
      primitive("ramp", "Qiyalik"),
    ],
  },
  {
    title: "Environment",
    items: ENV_ASSET_TYPES.map((t) => primitive(t, ENV_ASSET_LABELS[t])),
  },
  {
    title: "Landshaft",
    items: [
      ...LANDSCAPE_LOOKS.map((l) => ({
        id: `land-${l.id}`,
        label: l.label,
        icon: LOOK_ICONS[l.id] ?? Mountain,
        onAdd: () => applyLandscapeLook(l.id),
      })),
      {
        id: "land-off",
        label: "O'chirish",
        icon: X,
        onAdd: () => {
          const w = useSceneStore.getState().world;
          if (w.landscape) useSceneStore.getState().updateWorld({ landscape: { ...w.landscape, enabled: false } });
        },
      },
    ],
  },
  {
    title: "Scatter",
    items: [
      { id: "scatter-forest", label: "Forest ×8", icon: Trees, onAdd: () => scatterEnvAsset("pine", 8, 7) },
      { id: "scatter-oaks", label: "Oaks ×5", icon: TreeDeciduous, onAdd: () => scatterEnvAsset("oak", 5, 7) },
      { id: "scatter-rocks", label: "Rocks ×6", icon: Mountain, onAdd: () => scatterEnvAsset("rock", 6, 5) },
      { id: "scatter-meadow", label: "Meadow ×25", icon: Sprout, onAdd: () => scatterEnvAsset("grass", 25, 4) },
      { id: "scatter-flowers", label: "Flowers ×10", icon: Flower2, onAdd: () => scatterEnvAsset("flowers", 10, 4) },
    ],
  },
  {
    title: "Lights & Cameras",
    items: [
      light("sun"),
      light("point"),
      light("spot"),
      { id: "camera", label: "Camera", icon: Camera, onAdd: addCamera },
    ],
  },
  {
    title: "Light Presets",
    items: LIGHT_PRESETS.map((p) => ({
      id: `preset-${p.id}`,
      label: p.name,
      icon: PRESET_ICONS[p.id] ?? Lightbulb,
      onAdd: () => addLightPreset(p.id),
    })),
  },
];

/** Import your own 3D models (GLB / GLTF / FBX) and add them to the scene. */
function MyModels() {
  const models = useAssetStore((s) => s.models);
  const putModel = useAssetStore((s) => s.putModel);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const message = useCallback((msg: string, isError?: boolean) => {
    if (isError) {
      setError(msg);
      setNote(null);
    } else {
      setNote(msg);
      setError(null);
    }
  }, []);
  const mine = Object.values(models).filter((m) => !m.id.startsWith("tree:") && !m.id.startsWith("person:") && !m.id.startsWith("vehicle:")); // trees have their own section

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const asset = await createModelAsset(file);
      putModel(asset);
      addModelInstance(asset.id);
      // A folder is open: the new model is saved into it too.
      const folders = useModelFolders.getState();
      if (folders.openId) {
        await folders.saveToFolder(folders.openId, asset);
        message(`✔ «${asset.name}» «${folders.folders.find((f) => f.id === folders.openId)?.name}» papkasiga saqlandi.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load that model.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <LibrarySection title="My Models">
      <button
        type="button"
        disabled={busy}
        onClick={() => fileRef.current?.click()}
        className="flex h-8 w-full items-center justify-center gap-1.5 rounded border border-dashed border-ed-accent/60 bg-ed-field text-[11px] text-ed-text hover:bg-ed-hover disabled:opacity-60"
      >
        {busy ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
        {busy ? "Loading…" : "Import model (.glb .gltf .fbx)"}
      </button>
      <p className="mt-0.5 text-center text-[10px] text-ed-muted">Up to 1 GB · big files take a while</p>
      <input ref={fileRef} type="file" accept={MODEL_ACCEPT} className="hidden" onChange={onFile} />
      {error && <p className="mt-1 text-[10px] text-red-300">{error}</p>}
      {note && <p className="mt-1 text-[10px] text-green-300">{note}</p>}
      {mine.length > 0 && (
        <div className="mt-1.5 grid grid-cols-3 gap-1.5">
          {mine.map((m) => (
            <div key={m.id} className="relative">
              <button
                type="button"
                onClick={() => addModelInstance(m.id)}
                title={`Add ${m.name} (${m.clips.length} animations)`}
                className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded border border-ed-border bg-ed-field px-1 text-ed-text hover:border-ed-accent hover:bg-ed-hover"
              >
                <PersonStanding size={18} strokeWidth={1.5} />
                <span className="w-full truncate text-center text-[10px] leading-none">{m.name}</span>
                <span className="text-[9px] leading-none text-ed-muted">{m.clips.length} anim</span>
              </button>
              {!m.id.includes(":") && <SaveToFolderButton asset={m} onDone={message} />}
            </div>
          ))}
        </div>
      )}
      <ModelFolderList onMessage={message} />
    </LibrarySection>
  );
}

/**
 * Model animations: every clip of every imported model. Clicking one adds it
 * at the current frame to the selected instance (or a new instance).
 */
function ModelAnimations() {
  const models = useAssetStore((s) => s.models);
  const selected = useSelectedObject();
  const animated = Object.values(models).filter((m) => m.clips.length > 0);
  if (!animated.length) return null;

  const play = (modelId: string, clip: string) => {
    let id = selected?.type === "model" && selected.modelId === modelId ? selected.id : null;
    if (!id) {
      addModelInstance(modelId);
      id = useSelectionStore.getState().selectedId;
    }
    if (id) addStrip(id, clip);
  };

  return (
    <LibrarySection title="Model Animations">
      <div className="flex flex-col gap-1.5">
        {animated.map((m) => (
          <div key={m.id} className="rounded border border-ed-border bg-ed-field/50 p-1">
            <div className="mb-1 truncate px-0.5 text-[10px] text-ed-text">{m.name}</div>
            <div className="flex flex-wrap gap-1">
              {m.clips.map((c) => (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => play(m.id, c.name)}
                  title={`Play "${c.name}" from the current frame (${c.duration.toFixed(1)} s)`}
                  className="flex max-w-full items-center gap-1 rounded bg-ed-field px-1.5 py-0.5 text-[10px] text-ed-text hover:bg-ed-accent/50"
                >
                  <Play size={10} />
                  <span className="truncate">{c.name}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-1 text-[9px] leading-snug text-ed-muted">
        Click a clip: it is added at the current frame to the selected character&apos;s timeline.
      </p>
    </LibrarySection>
  );
}

/** Left panel: asset library. Click an item to add it to the scene. */
export function LibraryPanel() {
  return (
    <Panel title="Library" icon={Layers}>
      <div className="flex flex-col gap-3 p-2">
        <MyModels />
        <MotionsSection />
        <ModelAnimations />
        <PeopleSection />
        <MonstersSection />
        <EffectModelsSection />
        <VehiclesSection />
        <PropsSection />
        {categories.map((cat) => (
          <LibrarySection key={cat.title} title={cat.title}>
            <div className="grid grid-cols-3 gap-1.5">
              {cat.items.map(({ id, label, icon: Icon, onAdd, comingIn }) => (
                <button
                  key={id}
                  type="button"
                  disabled={!onAdd}
                  onClick={onAdd}
                  title={onAdd ? `Add ${label}` : `${label} — available in ${comingIn}`}
                  className="flex aspect-square flex-col items-center justify-center gap-1 rounded border border-ed-border bg-ed-field text-ed-text transition-colors enabled:hover:border-ed-accent enabled:hover:bg-ed-hover enabled:active:bg-ed-accent/40 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Icon size={18} strokeWidth={1.5} />
                  <span className="text-[10px] leading-none">{label}</span>
                </button>
              ))}
            </div>
          </LibrarySection>
        ))}
      </div>
    </Panel>
  );
}
