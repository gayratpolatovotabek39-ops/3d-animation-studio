"use client";

import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { ArrowDownToLine, ArrowUpFromLine, Box, Circle, Cylinder, MousePointerClick, Scissors, Trash2, type LucideIcon } from "lucide-react";
import { NumberField } from "@/components/ui/NumberField";
import { Checkbox, Section } from "@/components/ui/Section";
import { isCuttable } from "@/lib/modeling/cuts";
import {
  addBoolean,
  addCutter,
  addFaceSide,
  addSlice,
  clearCuts,
  FACE_SIDES,
  removeCut,
  updateCut,
  type CutterShape,
} from "@/lib/modeling/cutActions";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";
import type { BooleanOp, CutAxis, MeshObject, ShapeCut } from "@/types/scene";

const AXES: { id: CutAxis; className: string }[] = [
  { id: "x", className: "text-[#ff5a6e]" },
  { id: "y", className: "text-[#9be22d]" },
  { id: "z", className: "text-[#4f9dff]" },
];

const CUTTERS: { id: CutterShape; label: string; icon: LucideIcon }[] = [
  { id: "sphere", label: "Shar", icon: Circle },
  { id: "box", label: "Kub", icon: Box },
  { id: "cylinder", label: "Silindr", icon: Cylinder },
];

const OP_LABELS: Record<BooleanOp, string> = {
  subtract: "O'yish (ayirish)",
  union: "Qo'shish (birlashtirish)",
  intersect: "Faqat kesishgan qism",
};

const btn =
  "flex h-6 flex-1 items-center justify-center gap-1 rounded bg-ed-field px-1.5 text-[11px] text-ed-text hover:bg-ed-hover";
const select = "h-6 min-w-0 flex-1 rounded bg-ed-field px-1.5 text-[11px] text-ed-text outline-none";

/**
 * Face editing (Blender E / I on a face): pull a face of the shape out or push
 * it in, with an optional inset so only its middle moves. Plus cutting and
 * carving: cut a shape in half with a plane, or carve with another shape.
 * Steps stay editable (like Blender modifiers) and the shape stays solid.
 */
export function CutSection({ obj }: { obj: MeshObject }) {
  const cuts = obj.cuts ?? [];
  const picking = useEditorStore((s) => s.facePickFor === obj.id);
  const setFacePickFor = useEditorStore((s) => s.setFacePickFor);
  if (!isCuttable(obj.geometry)) return null;

  return (
    <Section title="Yuzalarni tahrirlash (Face Editing)" defaultOpen>
      <div className="flex flex-col gap-1">
        <span className="text-[11px] text-ed-muted">Yuzani chiqarish / kiritish — qaysi yuza:</span>
        <div className="grid grid-cols-3 gap-1">
          {FACE_SIDES.map((f) => (
            <button
              key={f.label}
              type="button"
              className={btn}
              title={`${f.label} yuzani tashqariga chiqarish (keyin masofani o'zgartiring, minus — ichkariga)`}
              onClick={() => addFaceSide(obj.id, f.dir, f.label)}
            >
              {f.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={`${btn} ${picking ? "bg-ed-accent text-white hover:bg-ed-accent/80" : ""}`}
          title="Ko'rish oynasida shakl yuzasini bosing — o'sha yuza tanlanadi"
          onClick={() => setFacePickFor(picking ? null : obj.id)}
        >
          <MousePointerClick size={12} />
          {picking ? "Endi shakl yuzasini bosing… (bekor qilish)" : "Yuzani bosib tanlash"}
        </button>
      </div>
      <div className="flex flex-col gap-1">
        <span className="mt-1 border-t border-ed-border pt-1.5 text-[11px] text-ed-muted">Yarmini kesib tashlash (o&apos;q bo&apos;yicha)</span>
        <div className="flex gap-1.5">
          {AXES.map((a) => (
            <button
              key={a.id}
              type="button"
              className={btn}
              title={`${a.id.toUpperCase()} o'qi bo'yicha teng ikkiga kesish`}
              onClick={() => addSlice(obj.id, a.id)}
            >
              <Scissors size={12} className={a.className} />
              {a.id.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-[11px] text-ed-muted">Shakl bilan o&apos;yish (kesgich)</span>
        <div className="flex gap-1.5">
          {CUTTERS.map((c) => (
            <button
              key={c.id}
              type="button"
              className={btn}
              title={`${c.label} kesgich qo'shish: uni surib, burab, kattalashtirib o'yiladigan joyni tanlang`}
              onClick={() => addCutter(obj.id, c.id)}
            >
              <c.icon size={12} />
              {c.label}
            </button>
          ))}
        </div>
      </div>

      <ExistingCutter obj={obj} />

      {cuts.length > 0 && (
        <div className="flex flex-col gap-1.5">
          {cuts.map((cut, i) => (
            <CutRow key={cut.id} obj={obj} cut={cut} index={i} />
          ))}
          <button
            type="button"
            className={`${btn} hover:bg-red-500/20 hover:text-red-300`}
            onClick={() => clearCuts(obj.id)}
          >
            <Trash2 size={12} />
            Hammasini olib tashlash
          </button>
        </div>
      )}

      <p className="text-[10px] leading-snug text-ed-muted">
        Kesgich ko&apos;k sim ko&apos;rinishida turadi va videoga chiqmaydi. Uni tanlab Gizmo bilan suring — o&apos;yilgan joy
        darhol yangilanadi.
      </p>
    </Section>
  );
}

/** Use another shape that is already in the scene as the cutter. */
function ExistingCutter({ obj }: { obj: MeshObject }) {
  const others = useSceneStore(
    useShallow((s) =>
      s.order.flatMap((id) => {
        const o = s.objects[id];
        return o && o.id !== obj.id && o.type === "mesh" && isCuttable(o.geometry) ? [o] : [];
      }),
    ),
  );
  const [target, setTarget] = useState("");
  const [op, setOp] = useState<BooleanOp>("subtract");
  if (!others.length) return null;
  const chosen = others.some((o) => o.id === target) ? target : others[0].id;

  return (
    <div className="flex flex-col gap-1">
      <span className="text-[11px] text-ed-muted">Sahnadagi boshqa shakl bilan</span>
      <div className="flex gap-1.5">
        <select aria-label="Kesgich shakl" className={select} value={chosen} onChange={(e) => setTarget(e.target.value)}>
          {others.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
        <select aria-label="Amal" className={select} value={op} onChange={(e) => setOp(e.target.value as BooleanOp)}>
          {(Object.keys(OP_LABELS) as BooleanOp[]).map((k) => (
            <option key={k} value={k}>
              {OP_LABELS[k]}
            </option>
          ))}
        </select>
      </div>
      <button type="button" className={btn} onClick={() => addBoolean(obj.id, chosen, op)}>
        Qo&apos;llash
      </button>
    </div>
  );
}

function CutRow({ obj, cut, index }: { obj: MeshObject; cut: ShapeCut; index: number }) {
  const cutter = useSceneStore((s) => (cut.kind === "boolean" ? s.objects[cut.targetId] : undefined));
  const remove = (
    <button
      type="button"
      title="Bu qadamni olib tashlash"
      aria-label="Olib tashlash"
      onClick={() => removeCut(obj.id, cut.id)}
      className="rounded px-1 text-ed-muted hover:bg-red-500/20 hover:text-red-300"
    >
      <Trash2 size={12} />
    </button>
  );

  if (cut.kind === "face") {
    const out = cut.distance >= 0;
    return (
      <div className="flex flex-col gap-1 rounded border border-ed-border p-1.5">
        <div className="flex items-center gap-1.5">
          <span className="min-w-0 flex-1 truncate text-[11px] text-ed-text">
            {index + 1}. {cut.label} yuza
          </span>
          <button
            type="button"
            title="Tashqariga chiqarish"
            onClick={() => updateCut(obj.id, cut.id, { distance: Math.abs(cut.distance) || 0.2 })}
            className={`flex h-5 items-center gap-0.5 rounded px-1.5 text-[10px] ${out ? "bg-ed-accent text-white" : "bg-ed-field text-ed-text hover:bg-ed-hover"}`}
          >
            <ArrowUpFromLine size={11} /> Chiqarish
          </button>
          <button
            type="button"
            title="Ichkariga kiritish (chuqurcha)"
            onClick={() => updateCut(obj.id, cut.id, { distance: -Math.abs(cut.distance) || -0.2, inset: cut.inset || 0.2 })}
            className={`flex h-5 items-center gap-0.5 rounded px-1.5 text-[10px] ${!out ? "bg-ed-accent text-white" : "bg-ed-field text-ed-text hover:bg-ed-hover"}`}
          >
            <ArrowDownToLine size={11} /> Kiritish
          </button>
          {remove}
        </div>
        <NumberField
          label="Masofa"
          labelWidthClass="w-14"
          value={cut.distance}
          step={0.01}
          precision={3}
          min={-0.95}
          max={5}
          onChange={(distance) => updateCut(obj.id, cut.id, { distance })}
        />
        <NumberField
          label="Ichki hoshiya"
          labelWidthClass="w-14"
          value={cut.inset}
          step={0.01}
          precision={2}
          min={0}
          max={0.95}
          onChange={(inset) => updateCut(obj.id, cut.id, { inset })}
        />
      </div>
    );
  }

  if (cut.kind === "slice") {
    return (
      <div className="flex flex-col gap-1 rounded border border-ed-border p-1.5">
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-ed-text">
            {index + 1}. Kesim
          </span>
          <div className="flex flex-1 gap-1">
            {AXES.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => updateCut(obj.id, cut.id, { axis: a.id })}
                className={`h-5 flex-1 rounded text-[10px] ${cut.axis === a.id ? "bg-ed-accent text-white" : "bg-ed-field text-ed-text hover:bg-ed-hover"}`}
              >
                {a.id.toUpperCase()}
              </button>
            ))}
          </div>
          {remove}
        </div>
        <NumberField
          label="Joyi"
          labelWidthClass="w-10"
          value={cut.offset}
          step={0.005}
          precision={3}
          min={-0.6}
          max={0.6}
          onChange={(offset) => updateCut(obj.id, cut.id, { offset })}
        />
        <Checkbox
          label="Boshqa tomonini qoldirish"
          checked={cut.flip}
          onChange={(flip) => updateCut(obj.id, cut.id, { flip })}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1 rounded border border-ed-border p-1.5">
      <div className="flex items-center gap-1.5">
        <span className="text-[11px] text-ed-text">{index + 1}.</span>
        <button
          type="button"
          title="Kesgichni tanlash (surish uchun)"
          onClick={() => cutter && useSelectionStore.getState().select(cutter.id)}
          className="h-5 min-w-0 flex-1 truncate rounded bg-ed-field px-1.5 text-left text-[11px] text-[#7fd1ff] hover:bg-ed-hover"
        >
          {cutter ? cutter.name : "(kesgich o'chirilgan)"}
        </button>
        {remove}
      </div>
      <select
        aria-label="Amal"
        className={select}
        value={cut.op}
        onChange={(e) => updateCut(obj.id, cut.id, { op: e.target.value as BooleanOp })}
      >
        {(Object.keys(OP_LABELS) as BooleanOp[]).map((k) => (
          <option key={k} value={k}>
            {OP_LABELS[k]}
          </option>
        ))}
      </select>
    </div>
  );
}
