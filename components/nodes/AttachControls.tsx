"use client";

import { useState } from "react";
import { Clock, Move, MapPin, Play, RotateCcw, Unlink, X } from "lucide-react";
import { NumberField } from "@/components/ui/NumberField";
import {
  attachTo,
  canLink,
  defaultShowRange,
  detach,
  makesLoop,
  setFollow,
  setShowRange,
} from "@/lib/attach/attachActions";
import { useSelectionStore } from "@/store/selectionStore";
import type { Vec3 } from "@/types/scene";
import { bodySpots, boneNames } from "@/lib/attach/registry";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import type { SceneObject } from "@/types/scene";

const field = "h-6 min-w-0 flex-1 rounded bg-ed-field px-1.5 text-[11px] text-ed-text outline-none";
const btn = "flex h-6 items-center justify-center gap-1 rounded bg-ed-field px-1.5 text-[11px] text-ed-text hover:bg-ed-hover";

/** "Where": the bone of the parent the object hangs on (or its origin). */
export function SpotPicker({ obj }: { obj: SceneObject }) {
  // Bone lists come from the loaded 3D model, so refresh when the list is opened.
  const [, setTick] = useState(0);
  const attach = obj.attach;
  if (!attach) return null;
  const spots = bodySpots(attach.parentId);
  const spotBones = new Set(spots.map((s) => s.bone));
  const others = boneNames(attach.parentId).filter((b) => !spotBones.has(b));
  const value = attach.bone ?? "";

  return (
    <label className="flex items-center gap-1.5 text-[11px] text-ed-muted">
      <MapPin size={12} className="shrink-0 text-[#7fd1ff]" />
      <select
        aria-label="Qayerga bog'langan"
        className={field}
        value={value}
        onFocus={() => setTick((t) => t + 1)}
        onMouseDown={() => setTick((t) => t + 1)}
        onChange={(e) => attachTo(obj.id, attach.parentId, e.target.value || null)}
      >
        <option value="">Markaz (butun obyekt)</option>
        {spots.map((s) => (
          <option key={s.id} value={s.bone}>
            {s.label}
          </option>
        ))}
        {/* The current bone even if the model hasn't loaded yet. */}
        {value && !spotBones.has(value) && !others.includes(value) && <option value={value}>{value}</option>}
        {others.length > 0 && (
          <optgroup label="Boshqa suyaklar">
            {others.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </optgroup>
        )}
      </select>
    </label>
  );
}

/** "When": the frames the object is shown in. */
export function ShowRangeControls({ obj }: { obj: SceneObject }) {
  const show = obj.show;
  const frame = useEditorStore((s) => s.currentFrame);
  const fps = useEditorStore((s) => s.fps);

  if (!show) {
    return (
      <button
        type="button"
        className={`${btn} w-full`}
        title="Obyekt faqat tanlangan kadrlar oralig'ida ko'rinadi"
        onClick={() => setShowRange(obj.id, defaultShowRange())}
      >
        <Clock size={12} className="text-[#f5d76e]" />
        Doim ko&apos;rinadi — vaqtini belgilash
      </button>
    );
  }

  const length = show.end - show.start;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1 text-[11px] text-ed-muted">
        <Clock size={12} className="shrink-0 text-[#f5d76e]" />
        <span className="flex-1">
          {(show.start / fps).toFixed(1)}s – {(show.end / fps).toFixed(1)}s
        </span>
        <button
          type="button"
          className={btn}
          title={`Hozirgi kadrdan (${frame}) boshlash, uzunligi o'zgarmaydi`}
          onClick={() => setShowRange(obj.id, { start: frame, end: frame + length })}
        >
          <Play size={11} />
          Hozir
        </button>
        <button
          type="button"
          className={`${btn} hover:bg-red-500/20 hover:text-red-300`}
          title="Vaqtni olib tashlash (doim ko'rinadi)"
          aria-label="Vaqtni olib tashlash"
          onClick={() => setShowRange(obj.id, null)}
        >
          <X size={11} />
        </button>
      </div>
      <NumberField
        label="Chiqadi"
        labelWidthClass="w-14"
        value={show.start}
        step={0.25}
        precision={0}
        onChange={(start) => setShowRange(obj.id, { start, end: Math.max(start, show.end) })}
      />
      <NumberField
        label="Yo'qoladi"
        labelWidthClass="w-14"
        value={show.end}
        step={0.25}
        precision={0}
        onChange={(end) => setShowRange(obj.id, { start: Math.min(show.start, end), end })}
      />
    </div>
  );
}

/** Pick the parent from a list (Properties panel; the node editor uses wires). */
export function ParentPicker({ obj }: { obj: SceneObject }) {
  const order = useSceneStore((s) => s.order);
  const objects = useSceneStore((s) => s.objects);
  const options = order.filter((id) => id !== obj.id && canLink(objects[id]) && !makesLoop(obj.id, id));

  return (
    <div className="flex items-center gap-1.5">
      <select
        aria-label="Kimga bog'lash"
        className={field}
        value={obj.attach?.parentId ?? ""}
        onChange={(e) => (e.target.value ? attachTo(obj.id, e.target.value) : detach(obj.id))}
      >
        <option value="">— hech kimga (erkin) —</option>
        {options.map((id) => (
          <option key={id} value={id}>
            {objects[id].name}
          </option>
        ))}
      </select>
      {obj.attach && (
        <button type="button" className={btn} title="Bog'lanishni uzish" onClick={() => detach(obj.id)}>
          <Unlink size={12} />
        </button>
      )}
    </div>
  );
}

const DEG = 180 / Math.PI;

/**
 * "How": where exactly the attached object sits on its spot (an offset from
 * the hand, head…) and whether it turns with it. Drag it with the gizmo too.
 */
export function AttachPlacement({ obj, compact = false }: { obj: SceneObject; compact?: boolean }) {
  const updateTransform = useSceneStore((s) => s.updateTransform);
  const attach = obj.attach;
  if (!attach) return null;
  const setPos = (i: number, v: number) => {
    const position = [...obj.position] as Vec3;
    position[i] = v;
    updateTransform(obj.id, { position });
  };
  const setRot = (i: number, deg: number) => {
    const rotation = [...obj.rotation] as Vec3;
    rotation[i] = deg / DEG;
    updateTransform(obj.id, { rotation });
  };
  const axes = ["X", "Y", "Z"];

  return (
    <div className="flex flex-col gap-1">
      <label className="flex items-center gap-1.5 text-[11px] text-ed-muted">
        <span className="w-14 shrink-0">Harakat</span>
        <select
          aria-label="Qanday ergashadi"
          className={field}
          value={attach.follow ?? "all"}
          onChange={(e) => setFollow(obj.id, e.target.value as "all" | "position")}
        >
          <option value="all">Joyi va burilishi bilan</option>
          <option value="position">Faqat joyi bilan (o&apos;z yo&apos;nalishida)</option>
        </select>
      </label>
      {!compact && <span className="text-[10px] text-ed-muted">Joyi (bog&apos;langan nuqtaga nisbatan, m)</span>}
      <div className="grid grid-cols-3 gap-1">
        {axes.map((a, i) => (
          <NumberField key={a} label={a} labelWidthClass="w-3" value={obj.position[i]} step={0.01} precision={2} onChange={(v) => setPos(i, v)} />
        ))}
      </div>
      {!compact && <span className="text-[10px] text-ed-muted">Burilishi (°)</span>}
      <div className="grid grid-cols-3 gap-1">
        {axes.map((a, i) => (
          <NumberField key={a} label={a} labelWidthClass="w-3" value={obj.rotation[i] * DEG} step={1} precision={0} onChange={(v) => setRot(i, v)} />
        ))}
      </div>
      <div className="flex gap-1">
        <button
          type="button"
          className={`${btn} flex-1`}
          title="Obyektni tanlab, ko'rish oynasida gizmo bilan suring"
          onClick={() => {
            useSelectionStore.getState().select(obj.id);
            useSelectionStore.getState().setTransformMode("translate");
          }}
        >
          <Move size={11} /> Gizmo bilan surish
        </button>
        <button
          type="button"
          className={`${btn} flex-1`}
          title="Bog'langan nuqtaning o'ziga qaytarish"
          onClick={() => updateTransform(obj.id, { position: [0, 0, 0], rotation: [0, 0, 0] })}
        >
          <RotateCcw size={11} /> Nuqtaga qaytarish
        </button>
      </div>
      <button
        type="button"
        className={`${btn} hover:bg-red-500/20 hover:text-red-300`}
        title="Bog'lanishni uzib, obyektni erkin qoldirish (joyi o'zgarmaydi)"
        onClick={() => detach(obj.id)}
      >
        <Unlink size={11} /> Erkin qilish
      </button>
    </div>
  );
}
