"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { ImageUp } from "lucide-react";
import { ColorField } from "@/components/ui/ColorField";
import { NumberField } from "@/components/ui/NumberField";
import { Checkbox, Section } from "@/components/ui/Section";
import { MATERIAL_PRESETS } from "@/lib/materials/presets";
import { useAssetStore } from "@/store/assetStore";
import { useSceneStore } from "@/store/sceneStore";
import type { MaterialProps, MeshObject } from "@/types/scene";

const MAX_TEXTURE_BYTES = 15 * 1024 * 1024;

function PresetGrid({ objectId }: { objectId: string }) {
  const setMaterial = useSceneStore((s) => s.setMaterial);
  const groups = [...new Set(MATERIAL_PRESETS.map((p) => p.group))];

  return (
    <div className="flex flex-col gap-2">
      {groups.map((g) => (
        <div key={g}>
          <div className="mb-1 text-[10px] uppercase tracking-wide text-ed-muted">{g}</div>
          <div className="grid grid-cols-5 gap-1.5">
      {MATERIAL_PRESETS.filter((p) => p.group === g).map((p) => (
        <button
          key={p.id}
          type="button"
          title={p.name}
          aria-label={`Apply ${p.name} material`}
          onClick={() => setMaterial(objectId, structuredClone(p.material))}
          className="group flex flex-col items-center gap-1 rounded p-1 hover:bg-ed-hover"
        >
          <span
            className="h-8 w-8 rounded-full border border-ed-border shadow-inner ring-ed-accent group-hover:ring-1"
            style={{
              // Fake a shaded sphere so presets read as materials, not flat colors.
              background: `radial-gradient(circle at 35% 30%, rgba(255,255,255,${
                p.material.metalness > 0.5 ? 0.85 : 0.45
              }), transparent 45%), ${p.thumb ? `center / 220% url(${p.thumb})` : p.swatch}`,
              opacity: p.material.opacity < 1 ? 0.6 : 1,
              boxShadow: p.material.emissiveIntensity > 1 ? `0 0 10px ${p.material.emissive}` : undefined,
            }}
          />
          <span className="w-full truncate text-center text-[9px] leading-none text-ed-muted">{p.name}</span>
        </button>
      ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function TextureSection({ obj, update }: { obj: MeshObject; update: (p: Partial<MaterialProps>) => void }) {
  const textures = useAssetStore((s) => s.textures);
  const addImageTexture = useAssetStore((s) => s.addImageTexture);
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const map = obj.material.map;

  const onUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-selecting the same file
    if (!file) return;
    if (!file.type.startsWith("image/")) return setError("Please choose an image file.");
    if (file.size > MAX_TEXTURE_BYTES) return setError("Image is larger than 15 MB.");
    setError(null);

    // Data URL keeps the texture inside the project file (needed for save/load later).
    const reader = new FileReader();
    reader.onload = () => {
      const id = addImageTexture(file.name.replace(/\.[^.]+$/, ""), String(reader.result));
      update({ map: { textureId: id, repeat: map?.repeat ?? [1, 1] } });
    };
    reader.onerror = () => setError("Could not read that file.");
    reader.readAsDataURL(file);
  };

  return (
    <Section title="Texture">
      <div className="flex items-center gap-1.5">
        <select
          aria-label="Base color texture"
          className="h-6 min-w-0 flex-1 rounded bg-ed-field px-1.5 text-[11px] text-ed-text outline-none ring-ed-accent focus:ring-1"
          value={map?.textureId ?? ""}
          onChange={(e) =>
            // A different color map means the scan's normal/roughness maps no longer match.
            update({
              map: e.target.value ? { textureId: e.target.value, repeat: map?.repeat ?? [1, 1] } : null,
              normalMap: null,
              roughnessMap: null,
            })
          }
        >
          <option value="">None</option>
          {Object.values(textures).filter((t) => !t.data).map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
              {t.kind === "image" ? " (image)" : ""}
            </option>
          ))}
        </select>
        <button
          type="button"
          title="Upload image texture"
          aria-label="Upload image texture"
          onClick={() => fileRef.current?.click()}
          className="flex h-6 items-center gap-1 rounded bg-ed-field px-2 text-[11px] text-ed-text hover:bg-ed-hover"
        >
          <ImageUp size={13} />
          Upload
        </button>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onUpload} />
      </div>
      {error && <p className="text-[10px] text-red-300">{error}</p>}
      {map && (
        <div className="grid grid-cols-2 gap-1.5">
          <NumberField
            label="U"
            value={map.repeat[0]}
            min={0.01}
            step={0.02}
            precision={2}
            onChange={(u) => update({ map: { ...map, repeat: [u, map.repeat[1]] } })}
          />
          <NumberField
            label="V"
            value={map.repeat[1]}
            min={0.01}
            step={0.02}
            precision={2}
            onChange={(v) => update({ map: { ...map, repeat: [map.repeat[0], v] } })}
          />
        </div>
      )}
      {map && <p className="text-[10px] text-ed-muted">The texture is tinted by Base Color — use white for original colors.</p>}
    </Section>
  );
}

/** Material tab: presets plus PBR surface, emission, transparency and texture settings. */
export function MaterialTab({ obj }: { obj: MeshObject }) {
  const updateMaterial = useSceneStore((s) => s.updateMaterial);
  const m = obj.material;
  const update = (patch: Partial<MaterialProps>) => updateMaterial(obj.id, patch);

  return (
    <div className="flex flex-col gap-2 p-2">
      <Section title="Presets">
        <PresetGrid objectId={obj.id} />
      </Section>

      <Section title="Surface">
        <ColorField label="Base Color" value={m.color} onChange={(color) => update({ color })} />
        <NumberField
          label="Roughness"
          labelWidthClass="w-24"
          value={m.roughness}
          min={0}
          max={1}
          step={0.005}
          onChange={(roughness) => update({ roughness })}
        />
        <NumberField
          label="Metallic"
          labelWidthClass="w-24"
          value={m.metalness}
          min={0}
          max={1}
          step={0.005}
          onChange={(metalness) => update({ metalness })}
        />
        <NumberField
          label="Opacity"
          labelWidthClass="w-24"
          value={m.opacity}
          min={0}
          max={1}
          step={0.005}
          onChange={(opacity) => update({ opacity })}
        />
      </Section>

      <Section title="Emission" defaultOpen={m.emissive !== "#000000"}>
        <ColorField label="Color" value={m.emissive} onChange={(emissive) => update({ emissive })} />
        <NumberField
          label="Strength"
          labelWidthClass="w-24"
          value={m.emissiveIntensity}
          min={0}
          max={10}
          step={0.02}
          precision={2}
          onChange={(emissiveIntensity) => update({ emissiveIntensity })}
        />
      </Section>

      <TextureSection obj={obj} update={update} />

      <Section title="Viewport Display" defaultOpen={false}>
        <Checkbox label="Wireframe" checked={m.wireframe} onChange={(wireframe) => update({ wireframe })} />
      </Section>
    </div>
  );
}
