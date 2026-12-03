"use client";

import { useState } from "react";
import { Crosshair, Eye, Plus, Trash2, Video } from "lucide-react";
import { NumberField } from "@/components/ui/NumberField";
import { Checkbox, Section } from "@/components/ui/Section";
import { fovToLens, lensToFov } from "@/lib/camera";
import { addAimKey } from "@/lib/editorActions";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import type { AimKey, CameraObject } from "@/types/scene";

const btn =
  "flex h-6 flex-1 items-center justify-center gap-1 rounded bg-ed-field px-2 text-[11px] text-ed-text hover:bg-ed-hover";
const selectCls =
  "h-6 min-w-0 flex-1 rounded bg-ed-field px-1.5 text-[11px] text-ed-text outline-none ring-ed-accent focus:ring-1";

/** Camera tab: lens, render camera, look-through and "where to look when" aim keys. */
export function CameraTab({ obj }: { obj: CameraObject }) {
  const updateCamera = useSceneStore((s) => s.updateCamera);
  const updateWorld = useSceneStore((s) => s.updateWorld);
  const isActive = useSceneStore((s) => s.world.activeCamera === obj.id);
  const objects = useSceneStore((s) => s.objects);
  const order = useSceneStore((s) => s.order);
  const lookThrough = useEditorStore((s) => s.lookThrough);
  const setLookThrough = useEditorStore((s) => s.setLookThrough);
  const currentFrame = useEditorStore((s) => s.currentFrame);
  const setFrame = useEditorStore((s) => s.setFrame);
  const [target, setTarget] = useState<string>("");

  const targets = order.filter((id) => id !== obj.id && objects[id] && objects[id].type !== "light");
  const setAim = (aim: AimKey, patch: Partial<AimKey>) =>
    updateCamera(obj.id, {
      aims: obj.aims.map((a) => (a.id === aim.id ? { ...a, ...patch } : a)).sort((a, b) => a.frame - b.frame),
    });

  return (
    <div className="flex flex-col gap-2 p-2">
      <Section title="Camera">
        <NumberField
          label="Lens"
          labelWidthClass="w-24"
          value={fovToLens(obj.fov)}
          min={8}
          max={300}
          step={0.5}
          precision={0}
          suffix=" mm"
          onChange={(mm) => updateCamera(obj.id, { fov: lensToFov(mm) })}
        />
        <p className="text-[10px] text-ed-muted">18 mm = wide · 35–50 mm = normal · 85+ mm = close-up</p>
        <div className="flex gap-1.5">
          <button
            type="button"
            className={`${btn} ${isActive ? "bg-ed-accent text-white hover:bg-ed-accent" : ""}`}
            onClick={() => updateWorld({ activeCamera: isActive ? null : obj.id })}
            title="The render uses this camera"
          >
            <Video size={13} />
            {isActive ? "Render camera" : "Use for render"}
          </button>
          <button
            type="button"
            className={`${btn} ${lookThrough && isActive ? "bg-ed-accent text-white hover:bg-ed-accent" : ""}`}
            onClick={() => {
              if (!isActive) updateWorld({ activeCamera: obj.id });
              setLookThrough(!(lookThrough && isActive));
            }}
            title="See through this camera (Numpad 0)"
          >
            <Eye size={13} />
            Look through
          </button>
        </div>
      </Section>

      <Section title={`Look At (${obj.aims.length})`}>
        <p className="text-[10px] leading-relaxed text-ed-muted">
          Decide <b>when</b> the camera looks <b>where</b>: pick a target, go to a frame and add a key. Between keys the
          camera turns smoothly from one target to the next. Without keys it looks where you rotate it (or along its
          trajectory).
        </p>
        <div className="flex items-center gap-1.5">
          <select aria-label="Look at target" className={selectCls} value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">Point straight ahead (fixed)</option>
            {targets.map((id) => (
              <option key={id} value={id}>
                {objects[id].name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="flex h-6 items-center gap-1 rounded bg-ed-field px-2 text-[11px] text-ed-text hover:bg-ed-hover"
            onClick={() => addAimKey(obj.id, target || null)}
            title={`Look at this from frame ${currentFrame}`}
          >
            <Plus size={13} />
            At {currentFrame}
          </button>
        </div>

        {obj.aims.map((a) => (
          <div key={a.id} className="flex flex-col gap-1 rounded border border-ed-border p-1.5">
            <div className="flex items-center gap-1.5">
              <Crosshair size={12} className="shrink-0 text-[#f5d76e]" />
              <select
                aria-label="Aim target"
                className={selectCls}
                value={a.targetId ?? ""}
                onChange={(e) => setAim(a, { targetId: e.target.value || null })}
              >
                <option value="">Fixed point</option>
                {targets.map((id) => (
                  <option key={id} value={id}>
                    {objects[id].name}
                  </option>
                ))}
                {a.targetId && !objects[a.targetId] && <option value={a.targetId}>(deleted)</option>}
              </select>
              <button
                type="button"
                className="rounded px-1 text-[10px] text-ed-muted hover:bg-ed-hover hover:text-ed-text"
                onClick={() => setFrame(a.frame)}
                title="Go to this frame"
              >
                ⇤
              </button>
              <button
                type="button"
                aria-label="Remove look-at key"
                className="rounded p-1 text-ed-muted hover:bg-red-500/20 hover:text-red-300"
                onClick={() => updateCamera(obj.id, { aims: obj.aims.filter((x) => x.id !== a.id) })}
              >
                <Trash2 size={12} />
              </button>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-24">
                <NumberField
                  label="Frame"
                  value={a.frame}
                  step={1}
                  precision={0}
                  onChange={(f) => setAim(a, { frame: Math.round(f) })}
                />
              </div>
              <Checkbox label="Smooth turn" checked={a.ease} onChange={(ease) => setAim(a, { ease })} />
            </div>
          </div>
        ))}
      </Section>
    </div>
  );
}
