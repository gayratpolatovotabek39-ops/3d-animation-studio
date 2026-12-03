"use client";

import {
  Camera,
  Flame,
  Flower2,
  Layers,
  Lamp,
  LampCeiling,
  Lightbulb,
  LightbulbOff,
  Loader2,
  Mountain,
  Palette,
  PersonStanding,
  Play,
  Upload,
  Siren,
  Sprout,
  TreeDeciduous,
  Trees,
  type LucideIcon,
} from "lucide-react";
import { useRef, useState, type ChangeEvent } from "react";
import { Panel } from "@/components/ui/Panel";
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
import { addTreeModel, TREE_MODELS, treeThumb } from "@/lib/models/treeLibrary";
import { useSelectedObject } from "@/hooks/useSelectedObject";
import { useSelectionStore } from "@/store/selectionStore";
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
    ],
  },
  {
    title: "Environment",
    items: ENV_ASSET_TYPES.map((t) => primitive(t, ENV_ASSET_LABELS[t])),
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
  const mine = Object.values(models).filter((m) => !m.id.startsWith("tree:")); // trees have their own section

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
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load that model.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <h3 className="mb-1.5 px-0.5 text-[10px] font-semibold uppercase tracking-wider text-ed-muted">My Models</h3>
      <button
        type="button"
        disabled={busy}
        onClick={() => fileRef.current?.click()}
        className="flex h-8 w-full items-center justify-center gap-1.5 rounded border border-dashed border-ed-accent/60 bg-ed-field text-[11px] text-ed-text hover:bg-ed-hover disabled:opacity-60"
      >
        {busy ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
        {busy ? "Loading…" : "Import model (.glb .gltf .fbx)"}
      </button>
      <input ref={fileRef} type="file" accept={MODEL_ACCEPT} className="hidden" onChange={onFile} />
      {error && <p className="mt-1 text-[10px] text-red-300">{error}</p>}
      {mine.length > 0 && (
        <div className="mt-1.5 grid grid-cols-3 gap-1.5">
          {mine.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => addModelInstance(m.id)}
              title={`Add ${m.name} (${m.clips.length} animations)`}
              className="flex aspect-square flex-col items-center justify-center gap-1 rounded border border-ed-border bg-ed-field px-1 text-ed-text hover:border-ed-accent hover:bg-ed-hover"
            >
              <PersonStanding size={18} strokeWidth={1.5} />
              <span className="w-full truncate text-center text-[10px] leading-none">{m.name}</span>
              <span className="text-[9px] leading-none text-ed-muted">{m.clips.length} anim</span>
            </button>
          ))}
        </div>
      )}
    </div>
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
    <div>
      <h3 className="mb-1.5 px-0.5 text-[10px] font-semibold uppercase tracking-wider text-ed-muted">
        Model Animations
      </h3>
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
    </div>
  );
}

/** Ready-made tree models, shown with thumbnails like the material presets. */
function TreeModels() {
  const [loading, setLoading] = useState<string | null>(null);
  return (
    <div>
      <h3 className="mb-1.5 px-0.5 text-[10px] font-semibold uppercase tracking-wider text-ed-muted">Trees</h3>
      <div className="grid grid-cols-3 gap-1.5">
        {TREE_MODELS.map((t) => (
          <button
            key={t.id}
            type="button"
            disabled={loading !== null}
            title={`Add ${t.name} tree`}
            onClick={async () => {
              setLoading(t.id);
              try {
                await addTreeModel(t);
              } finally {
                setLoading(null);
              }
            }}
            className="group flex aspect-square flex-col items-center justify-center gap-1 rounded border border-ed-border bg-ed-field p-1 text-ed-text hover:border-ed-accent hover:bg-ed-hover disabled:opacity-60"
          >
            {loading === t.id ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={treeThumb(t.id)} alt="" className="h-10 w-10 object-contain" />
            )}
            <span className="w-full truncate text-center text-[10px] leading-none">{t.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Left panel: asset library. Click an item to add it to the scene. */
export function LibraryPanel() {
  return (
    <Panel title="Library" icon={Layers}>
      <div className="flex flex-col gap-3 p-2">
        <MyModels />
        <ModelAnimations />
        <TreeModels />
        {categories.map((cat) => (
          <div key={cat.title}>
            <h3 className="mb-1.5 px-0.5 text-[10px] font-semibold uppercase tracking-wider text-ed-muted">
              {cat.title}
            </h3>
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
          </div>
        ))}
      </div>
    </Panel>
  );
}
