"use client";

import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { NumberField } from "@/components/ui/NumberField";
import { vcount, type SelectMode } from "@/lib/modeling/editMesh";
import {
  adjustLast,
  deleteSelectedElements,
  duplicateSelectedFaces,
  exitEditMode,
  extrude,
  fillSelected,
  flipSelected,
  inset,
  invertSelection,
  mergeDistance,
  mergeSelected,
  resetEditMesh,
  selectAllElements,
  selectLinked,
  setSelectMode,
  setShading,
  smoothSelected,
  subdivideSelected,
} from "@/lib/modeling/meshEditActions";
import { useMeshEditStore, type MeshOpName } from "@/store/meshEditStore";
import { useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";
import { reportMeshMessage, useMeshMessage } from "./MeshEditOverlay";
import type { EditMesh } from "@/types/scene";

const tool =
  "flex h-6 w-full items-center justify-between gap-2 rounded px-1.5 text-left text-[11px] text-ed-text hover:bg-ed-hover";
const kbd = "text-[10px] text-ed-muted";
const SELECT_MODES: { mode: SelectMode; label: string; key: string }[] = [
  { mode: "vert", label: "Nuqta", key: "1" },
  { mode: "edge", label: "Qirra", key: "2" },
  { mode: "face", label: "Yuz", key: "3" },
];

const OP_LABELS: Record<MeshOpName, string> = {
  extrude: "Extrude (cho'zish)",
  inset: "Inset (ichiga yuz)",
  loopcut: "Loop cut (halqa kesish)",
  subdivide: "Subdivide (bo'lish)",
  smooth: "Silliqlash",
  mergeDist: "Yaqinlarni birlashtirish",
};
/** Numbers of each operator shown in "Oxirgi amal": label, step, min, max, precision. */
const OP_FIELDS: Record<MeshOpName, [string, string, number, number, number, number][]> = {
  extrude: [["distance", "Masofa", 0.01, -100, 100, 3]],
  inset: [
    ["thickness", "Qalinlik", 0.005, 0.01, 0.99, 3],
    ["depth", "Chuqurlik", 0.005, -100, 100, 3],
  ],
  loopcut: [
    ["cuts", "Kesimlar soni", 0.05, 1, 32, 0],
    ["factor", "Siljitish", 0.005, 0.02, 0.98, 3],
  ],
  subdivide: [["smooth", "Silliqlik", 0.01, 0, 2, 2]],
  smooth: [
    ["factor", "Kuch", 0.005, 0, 1, 2],
    ["repeat", "Takror", 0.05, 1, 50, 0],
  ],
  mergeDist: [["distance", "Masofa", 0.0005, 0, 10, 4]],
};

/**
 * ✏️ Edit Mode tools on the viewport (Blender's T toolbar + header + the
 * "Adjust Last Operation" box), with the keys shown next to each tool.
 */
export function MeshEditToolbar() {
  const objectId = useMeshEditStore((s) => s.objectId);
  const { mode, sel, toolOn, cuts, proportional, radius, xray, last } = useMeshEditStore(
    useShallow((s) => ({
      mode: s.selectMode,
      sel: s.sel,
      toolOn: s.tool,
      cuts: s.cuts,
      proportional: s.proportional,
      radius: s.radius,
      xray: s.xray,
      last: s.last,
    })),
  );
  const mesh = useSceneStore((s) => {
    const o = objectId ? s.objects[objectId] : null;
    return o?.type === "mesh" ? (o.editMesh ?? null) : null;
  });
  const selectedId = useSelectionStore((s) => s.selectedId);
  const [msg, setMsg] = useMeshMessage();
  // The tool column folds away to see more of the viewport.
  const [open, setOpen] = useState(true);
  useEffect(() => void reportMeshMessage(setMsg), [setMsg]);

  // Leave Edit Mode when the object is gone or another one was picked (Outliner).
  useEffect(() => {
    if (objectId && (!mesh || selectedId !== objectId)) exitEditMode();
  }, [objectId, mesh, selectedId]);

  if (!objectId || !mesh) return null;
  const run = (fn: () => string | null | void) => () => setMsg(fn() || null);
  const st = useMeshEditStore.getState();

  return (
    <>
      {/* Header: select modes and options (Blender: 1 / 2 / 3, X-ray, proportional editing). */}
      <div className="absolute left-1/2 top-10 flex -translate-x-1/2 items-center gap-1 rounded bg-ed-header/90 p-0.5 text-[11px] shadow">
        {SELECT_MODES.map((m) => (
          <button
            key={m.mode}
            type="button"
            title={`${m.label} tanlash (${m.key})`}
            onClick={() => setSelectMode(m.mode)}
            className={`h-6 rounded px-2 ${mode === m.mode ? "bg-ed-accent text-white" : "text-ed-text hover:bg-ed-hover"}`}
          >
            {m.key} {m.label}
          </button>
        ))}
        <span className="mx-1 h-4 w-px bg-ed-border" />
        <button
          type="button"
          title="Ko'rinmas tomondagilarni ham tanlash (Alt+Z)"
          onClick={() => st.setXray(!xray)}
          className={`h-6 rounded px-2 ${xray ? "bg-ed-accent text-white" : "text-ed-text hover:bg-ed-hover"}`}
        >
          X-ray
        </button>
        <button
          type="button"
          title="Proportional editing (O): surganda atrofdagi nuqtalar ham yumshoq ergashadi"
          onClick={() => st.setProportional(!proportional)}
          className={`h-6 rounded px-2 ${proportional ? "bg-ed-accent text-white" : "text-ed-text hover:bg-ed-hover"}`}
        >
          ◎ Yumshoq
        </button>
        {proportional && (
          <div className="w-28">
            <NumberField label="R" value={radius} step={0.01} min={0.01} max={20} precision={2} onChange={st.setRadius} />
          </div>
        )}
        <span className="px-1 text-ed-muted">
          {sel.verts.length}/{vcount(mesh)} nuqta · {sel.faces.length}/{mesh.f.length} yuz
        </span>
      </div>

      {/* Tool column (left). */}
      <div className="absolute left-12 top-12 flex max-h-[calc(100%-4rem)] w-48 flex-col gap-0.5 overflow-y-auto rounded bg-ed-panel/95 p-1 shadow">
        <button type="button" className={`${tool} font-medium`} onClick={() => setOpen(!open)} title="Asboblar panelini yig'ish / ochish">
          ✏️ Edit asboblari <span className={kbd}>{open ? "▾" : "▸"}</span>
        </button>
        {open && (
        <>
        <span className="px-1 text-[10px] uppercase tracking-wide text-ed-muted">Tanlash</span>
        <button type="button" className={tool} onClick={selectAllElements}>
          Hammasi / hech biri <span className={kbd}>A</span>
        </button>
        <button type="button" className={tool} onClick={invertSelection}>
          Teskari tanlash <span className={kbd}>Ctrl+I</span>
        </button>
        <button type="button" className={tool} onClick={selectLinked}>
          Ulanganlarni tanlash <span className={kbd}>Ctrl+L</span>
        </button>
        <span className={`${kbd} px-1 leading-snug`}>Alt+klik — butun halqa · B/Q+sudrash — to&apos;rtburchak</span>
        <span className="mt-1 px-1 text-[10px] uppercase tracking-wide text-ed-muted">Asboblar</span>
        <button type="button" className={tool} onClick={run(() => extrude())} title="Tanlangan yuzlarni normal bo'yicha tashqariga cho'zadi">
          Extrude <span className={kbd}>E</span>
        </button>
        <button type="button" className={tool} onClick={run(() => extrude(true))} title="Har bir yuz alohida o'z yo'nalishida">
          Extrude (alohida) <span className={kbd}>Alt+E</span>
        </button>
        <button type="button" className={tool} onClick={run(inset)} title="Yuz ichida kichikroq yuz va hoshiya">
          Inset <span className={kbd}>I</span>
        </button>
        <button
          type="button"
          className={`${tool} ${toolOn === "loopcut" ? "bg-ed-accent text-white" : ""}`}
          onClick={() => st.setTool(toolOn === "loopcut" ? null : "loopcut")}
          title="Qirra ustiga olib boring (sariq chiziq), g'ildirak — kesimlar soni, bosing — kesadi"
        >
          Loop cut ({cuts}) <span className={kbd}>Ctrl+R</span>
        </button>
        <button type="button" className={tool} onClick={run(subdivideSelected)}>
          Subdivide <span className={kbd}>W</span>
        </button>
        <button type="button" className={tool} onClick={run(mergeSelected)}>
          Birlashtirish (markazda) <span className={kbd}>M</span>
        </button>
        <button type="button" className={tool} onClick={run(mergeDistance)}>
          Yaqinlarni birlashtirish
        </button>
        <button type="button" className={tool} onClick={run(fillSelected)}>
          Yuz yasash (to&apos;ldirish) <span className={kbd}>F</span>
        </button>
        <button type="button" className={tool} onClick={run(duplicateSelectedFaces)}>
          Nusxa (yuzlar) <span className={kbd}>Shift+D</span>
        </button>
        <button type="button" className={tool} onClick={run(smoothSelected)}>
          Silliqlash (nuqtalar)
        </button>
        <button type="button" className={tool} onClick={run(flipSelected)}>
          Normallarni aylantirish <span className={kbd}>Alt+N</span>
        </button>
        <button type="button" className={`${tool} hover:bg-red-500/20`} onClick={run(() => deleteSelectedElements())}>
          O&apos;chirish <span className={kbd}>X</span>
        </button>
        <span className="mt-1 px-1 text-[10px] uppercase tracking-wide text-ed-muted">Ko&apos;rinish</span>
        <div className="grid grid-cols-3 gap-0.5">
          {(["auto", "flat", "smooth"] as NonNullable<EditMesh["shade"]>[]).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setShading(s)}
              className={`h-6 rounded text-[10px] ${(mesh.shade ?? "auto") === s ? "bg-ed-accent text-white" : "bg-ed-field text-ed-text hover:bg-ed-hover"}`}
            >
              {s === "auto" ? "Avto" : s === "flat" ? "Qirrali" : "Silliq"}
            </button>
          ))}
        </div>
        <button type="button" className={tool} onClick={() => confirm("Shakl asl holiga qaytsinmi?") && resetEditMesh(objectId)}>
          Asl shaklga qaytarish
        </button>
        <button type="button" className={`${tool} mt-1 justify-center bg-ed-accent text-white hover:bg-ed-accent/80`} onClick={exitEditMode}>
          Chiqish (Object Mode) <span className="text-[10px] text-white/70">Tab</span>
        </button>
        <span className={`${kbd} px-1 leading-snug`}>G / R / S — surish, burish, o&apos;lcham · Ctrl — qadam bilan</span>
        </>
        )}
      </div>

      {/* Adjust Last Operation (bottom left). */}
      {last && (
        <div className="absolute bottom-2 left-2 flex w-56 flex-col gap-1 rounded bg-ed-panel/95 p-2 shadow">
          <span className="text-[11px] font-medium text-ed-text">Oxirgi amal: {OP_LABELS[last.op]}</span>
          {OP_FIELDS[last.op]
            .filter(([k]) => !(last.op === "loopcut" && k === "factor" && Number(last.params.cuts) > 1))
            .map(([k, label, step, min, max, precision]) => (
              <NumberField
                key={k}
                label={label}
                labelWidthClass="w-24"
                value={Number(last.params[k] ?? 0)}
                step={step}
                min={min}
                max={max}
                precision={precision}
                onChange={(v) => adjustLast({ [k]: precision === 0 ? Math.round(v) : v })}
              />
            ))}
          {last.op === "extrude" && (
            <label className="flex items-center gap-1.5 text-[11px] text-ed-text">
              <input type="checkbox" checked={!!last.params.individual} onChange={(e) => adjustLast({ individual: e.target.checked })} />
              Har bir yuz alohida
            </label>
          )}
        </div>
      )}

      {toolOn === "loopcut" && (
        <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded bg-black/70 px-2 py-1 text-[11px] text-ed-text">
          Loop cut: qirra ustiga olib boring · g&apos;ildirak yoki +/− — kesimlar ({cuts}) · bosing — kesish · Esc — bekor
        </div>
      )}
      {msg && (
        <div className="pointer-events-none absolute bottom-10 left-1/2 -translate-x-1/2 rounded bg-red-900/80 px-2 py-1 text-[11px] text-white">
          {msg}
        </div>
      )}
    </>
  );
}
