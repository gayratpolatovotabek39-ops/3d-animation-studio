"use client";

import { useState } from "react";
import { Hand, MousePointerClick, Unlink } from "lucide-react";
import { Section } from "@/components/ui/Section";
import { canLink, clearHoldTimes, detach, dropAt, grabAt, makesLoop } from "@/lib/attach/attachActions";
import { bodySpots, boneLabel } from "@/lib/attach/registry";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";
import type { ModelObject } from "@/types/scene";

const field = "h-6 min-w-0 flex-1 rounded bg-ed-field px-1.5 text-[11px] text-ed-text outline-none";
const btn =
  "flex h-6 flex-1 items-center justify-center gap-1 rounded bg-ed-field px-1.5 text-[11px] text-ed-text hover:bg-ed-hover disabled:opacity-50";
const hint = "text-[10px] leading-snug text-ed-muted";

/**
 * ✋ What the character holds (Blender: a Child Of constraint on the hand
 * bone whose influence is keyed on at the grab frame and off at the release).
 * From the character's side: pick an object, a hand, and the frames it is
 * picked up and put down. The held object moves with the hand; select it to
 * move / turn it in the hand.
 */
export function HoldSection({ obj }: { obj: ModelObject }) {
  const frame = useEditorStore((s) => s.currentFrame);
  const fps = useEditorStore((s) => s.fps);
  const order = useSceneStore((s) => s.order);
  const objects = useSceneStore((s) => s.objects);
  const [what, setWhat] = useState("");
  const [spot, setSpot] = useState("handR");
  const spots = bodySpots(obj.id);
  const held = order.filter((id) => objects[id]?.attach?.parentId === obj.id);
  // Things it could pick up: anything free that isn't a camera and wouldn't make a loop.
  const free = order.filter((id) => id !== obj.id && canLink(objects[id]) && !objects[id]?.attach && !makesLoop(id, obj.id));
  const target = what && free.includes(what) ? what : (free[0] ?? "");
  const bone = spots.find((s) => s.id === spot)?.bone ?? spots.find((s) => s.id.startsWith("hand"))?.bone ?? null;
  const t = (f: number) => `${f}-kadr (${(f / fps).toFixed(1)}s)`;

  return (
    <Section title="✋ Qo'lga olish va qo'yish" defaultOpen={held.length > 0}>
      <p className={hint}>
        Personaj narsani shu kadrda qo&apos;liga oladi va qo&apos;l bilan birga harakatlanadi; boshqa kadrda qo&apos;yib
        yuborsa — yerga tushib yotadi. Qo&apos;ldagi narsani tanlab, gizmo bilan qo&apos;lda to&apos;g&apos;rilang.
      </p>
      <div className="flex gap-1">
        <select aria-label="Nima" className={field} value={target} onChange={(e) => setWhat(e.target.value)}>
          {!free.length && <option value="">— bo&apos;sh obyekt yo&apos;q —</option>}
          {free.map((id) => (
            <option key={id} value={id}>
              {objects[id].name}
            </option>
          ))}
        </select>
        <select aria-label="Qaysi qo'l" className={field} value={spot} onChange={(e) => setSpot(e.target.value)}>
          {(spots.length ? spots : [{ id: "handR", label: "O'ng qo'l" }]).map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      <button
        type="button"
        className={btn}
        disabled={!target}
        title="Shu kadrgacha narsa hozirgi joyida yotadi, shu kadrdan personaj qo'lida"
        onClick={() => grabAt(target, obj.id, bone, frame)}
      >
        <Hand size={12} className="text-[#9be22d]" /> {frame}-kadrda qo&apos;liga olsin
      </button>

      {held.map((id) => {
        const o = objects[id];
        const a = o.attach!;
        return (
          <div key={id} className="flex flex-col gap-1 rounded border border-ed-border/60 p-1.5">
            <div className="flex items-center gap-1">
              <span className="min-w-0 flex-1 truncate text-[11px] text-ed-text">
                {o.name} · {boneLabel(obj.id, a.bone)}
              </span>
              <button
                type="button"
                title="Tanlash: qo'ldagi joyini gizmo bilan to'g'rilash"
                className="rounded p-1 text-ed-muted hover:bg-ed-hover"
                onClick={() => useSelectionStore.getState().select(id)}
              >
                <MousePointerClick size={12} />
              </button>
              <button
                type="button"
                title="Qo'ldan butunlay ajratish"
                className="rounded p-1 text-ed-muted hover:bg-red-500/20 hover:text-red-300"
                onClick={() => detach(id)}
              >
                <Unlink size={12} />
              </button>
            </div>
            <p className={hint}>
              Oladi: {a.from != null ? t(a.from) : "boshidan"} · Qo&apos;yadi: {a.to != null ? t(a.to) : "hech qachon"}
            </p>
            <div className="flex gap-1">
              <button
                type="button"
                className={btn}
                disabled={a.from != null && frame <= a.from}
                title="Shu kadrda qo'yib yuboradi: narsa yerga tushib yotadi"
                onClick={() => dropAt(id, frame)}
              >
                🫳 {frame}-kadrda qo&apos;ysin
              </button>
              <button
                type="button"
                className={btn}
                title="Olish vaqtini shu kadrga ko'chirish"
                onClick={() => grabAt(id, obj.id, a.bone, frame)}
              >
                ✋ {frame}-kadrda olsin
              </button>
            </div>
            {(a.from != null || a.to != null) && (
              <button type="button" className={btn} onClick={() => clearHoldTimes(id)}>
                Butun vaqt qo&apos;lida tursin
              </button>
            )}
          </div>
        );
      })}
    </Section>
  );
}
