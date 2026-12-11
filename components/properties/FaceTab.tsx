"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Copy, Download, Plus, RotateCcw, Smile, Trash2, Upload, X } from "lucide-react";
import { NumberField } from "@/components/ui/NumberField";
import { Checkbox, Section } from "@/components/ui/Section";
import { CHANNEL_GROUPS, FACE_CHANNELS } from "@/lib/face/channels";
import { DEFAULT_FACE, mixAt } from "@/lib/face/evaluate";
import { allExpressions, BUILTIN_EXPRESSIONS, BUILTIN_IDS, findExpression } from "@/lib/face/expressions";
import { describeFace, type FaceReport } from "@/lib/face/faceRig";
import { loadModelAsset } from "@/lib/models/modelLoader";
import { useAssetStore } from "@/store/assetStore";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import type { FaceExpression, FaceKey, FaceSettings, ModelObject } from "@/types/scene";

const btn =
  "flex h-6 items-center justify-center gap-1 rounded bg-ed-field px-1.5 text-[11px] text-ed-text hover:bg-ed-hover disabled:opacity-40";
const hint = "text-[10px] leading-snug text-ed-muted";
const sub = "text-[10px] font-semibold uppercase tracking-wide text-ed-muted";
const newId = () => Math.random().toString(36).slice(2, 10);
const pct = (v: number) => Math.round(v * 100);

/** One 0–100 % slider row. */
function Slider({ label, value, onChange, onRemove }: { label: string; value: number; onChange: (v: number) => void; onRemove?: () => void }) {
  return (
    <div className="flex items-center gap-1.5 text-[11px] text-ed-text">
      <span className="w-24 shrink-0 truncate" title={label}>
        {label}
      </span>
      <input
        type="range"
        min={0}
        max={100}
        value={pct(value)}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        className="h-3 min-w-0 flex-1 accent-ed-accent"
        aria-label={label}
      />
      <span className="w-8 text-right tabular-nums text-ed-muted">{pct(value)}%</span>
      {onRemove && (
        <button type="button" onClick={onRemove} className="text-ed-muted hover:text-ed-text" aria-label={`${label} olib tashlash`}>
          <X size={12} />
        </button>
      )}
    </div>
  );
}

/**
 * 🙂 Face tab: compatibility report, expression keys on the timeline (blend
 * several, 0–100 %), automatic blinking and the expression editor.
 */
export function FaceTab({ obj }: { obj: ModelObject }) {
  const asset = useAssetStore((s) => s.models[obj.modelId]);
  const frame = useEditorStore((s) => s.currentFrame);
  const [report, setReport] = useState<FaceReport | null>(null);
  const face: FaceSettings = obj.face ?? { ...DEFAULT_FACE, enabled: false };
  const set = (p: Partial<FaceSettings>) => useSceneStore.getState().setFace(obj.id, { ...face, ...p });
  const expressions = useMemo(() => allExpressions(face.library), [face.library]);
  const nameOf = (id: string) => findExpression(id, face.library)?.name ?? id;

  useEffect(() => {
    if (!asset) return;
    let alive = true;
    loadModelAsset(asset).then(
      (m) => alive && setReport(describeFace(m.face, m.clips.size)),
      () => alive && setReport(describeFace(null)),
    );
    return () => {
      alive = false;
    };
  }, [asset]);

  // ── Expression keys ──
  const keyHere = face.keys.find((k) => k.frame === frame);
  const mixHere = keyHere?.mix ?? mixAt(face.keys, frame);
  const putKey = (mix: Record<string, number>) => {
    const key: FaceKey = { id: keyHere?.id ?? newId(), frame, mix };
    set({ enabled: true, keys: [...face.keys.filter((k) => k.frame !== frame), key].sort((a, b) => a.frame - b.frame) });
  };
  const toggleExpression = (id: string) => {
    const mix = { ...mixHere };
    if (mix[id]) delete mix[id];
    else mix[id] = 1;
    putKey(mix);
  };

  // ── Expression editor ──
  const [editId, setEditId] = useState("happy");
  const editing = findExpression(editId, face.library) ?? BUILTIN_EXPRESSIONS[1];
  const saveExpression = (e: FaceExpression) => set({ library: [...face.library.filter((x) => x.id !== e.id), e] });
  const setChannel = (c: string, v: number) => {
    const values = { ...editing.values };
    if (v > 0) values[c] = v;
    else delete values[c];
    saveExpression({ ...editing, values });
  };
  const copyExpression = () => {
    const e = { id: newId(), name: `${editing.name} (nusxa)`, values: { ...editing.values } };
    saveExpression(e);
    setEditId(e.id);
  };
  const removeOrReset = () => {
    set({ library: face.library.filter((x) => x.id !== editing.id), keys: BUILTIN_IDS.has(editing.id) ? face.keys : face.keys.map((k) => {
      const mix = { ...k.mix };
      delete mix[editing.id];
      return { ...k, mix };
    }) });
    if (!BUILTIN_IDS.has(editing.id)) setEditId("happy");
  };
  // Save / load presets as a .json file.
  const fileRef = useRef<HTMLInputElement>(null);
  const exportPresets = () => {
    const blob = new Blob([JSON.stringify({ format: "face-expressions", version: 1, expressions: face.library }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "yuz-ifodalari.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const importPresets = async (file: File) => {
    try {
      const data = JSON.parse(await file.text());
      const list: FaceExpression[] = (Array.isArray(data?.expressions) ? data.expressions : []).filter(
        (e: FaceExpression) => e && typeof e.id === "string" && typeof e.name === "string" && e.values && typeof e.values === "object",
      );
      const ids = new Set(list.map((e) => e.id));
      set({ library: [...face.library.filter((e) => !ids.has(e.id)), ...list] });
    } catch {
      alert("Fayl o'qilmadi: yuz ifodalari JSON fayli kerak.");
    }
  };

  const supported = report && report.level !== "none";

  return (
    <div className="flex flex-col gap-2 p-2">
      <Section title="🙂 Yuz rigi (moslik)">
        <div className="flex flex-col gap-0.5 rounded bg-ed-field/60 px-1.5 py-1 text-[10px] text-ed-text">
          {(report?.lines ?? ["Tekshirilmoqda…"]).map((l, i) => (
            <span key={i}>{l}</span>
          ))}
        </div>
        <Checkbox label="Yuz animatsiyasini yoqish" checked={face.enabled} onChange={(enabled) => set({ enabled })} />
        <NumberField label="Kuchi" value={pct(face.strength)} min={0} max={100} step={5} suffix="%" onChange={(v) => set({ strength: v / 100 })} />
      </Section>

      <Section title="Ifodalar (vaqt chizig'ida)">
        <p className={hint}>
          Kadr {frame}: ifodani bosing — shu kadrga kalit qo&apos;yiladi. Bir nechtasini aralashtirish mumkin; kalitlar
          orasida yuz silliq o&apos;tadi.
          {!supported && report && " (Bu modelda yuz rigi yo'q — o'zgarish ko'rinmaydi.)"}
        </p>
        <div className="grid grid-cols-3 gap-1">
          {expressions.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => toggleExpression(e.id)}
              className={`${btn} ${mixHere[e.id] ? "bg-ed-accent text-white hover:bg-ed-accent" : ""}`}
            >
              {e.name}
            </button>
          ))}
        </div>
        {Object.keys(mixHere).length > 0 && (
          <div className="flex flex-col gap-1">
            <div className={sub}>{keyHere ? `Kalit ${frame}-kadrda` : "Shu kadrda (kalitlar orasida)"}</div>
            {Object.entries(mixHere).map(([id, w]) => (
              <Slider
                key={id}
                label={nameOf(id)}
                value={w}
                onChange={(v) => putKey({ ...mixHere, [id]: v })}
                onRemove={() => {
                  const mix = { ...mixHere };
                  delete mix[id];
                  putKey(mix);
                }}
              />
            ))}
          </div>
        )}
        <div className={sub}>Kalitlar</div>
        {face.keys.length === 0 && <p className={hint}>Hali kalit yo&apos;q.</p>}
        {face.keys.map((k) => (
          <div key={k.id} className={`flex items-center gap-1 rounded px-1 text-[11px] ${k.frame === frame ? "bg-ed-field" : ""}`}>
            <button type="button" className="w-12 text-left tabular-nums text-ed-accent hover:underline" onClick={() => useEditorStore.getState().setFrame(k.frame)}>
              #{k.frame}
            </button>
            <span className="min-w-0 flex-1 truncate text-ed-text">
              {Object.entries(k.mix).map(([id, w]) => `${nameOf(id)} ${pct(w)}%`).join(", ") || "Neytral"}
            </span>
            <button type="button" aria-label="Kalitni o'chirish" className="text-ed-muted hover:text-ed-text" onClick={() => set({ keys: face.keys.filter((x) => x.id !== k.id) })}>
              <Trash2 size={12} />
            </button>
          </div>
        ))}
      </Section>

      <Section title="👁 Avtomatik ko'z pirpiratish">
        <Checkbox label="Pirpiratish" checked={face.blink.enabled} onChange={(enabled) => set({ enabled: true, blink: { ...face.blink, enabled } })} />
        <NumberField label="Daqiqasiga" value={face.blink.perMinute} min={1} max={60} step={1} onChange={(perMinute) => set({ blink: { ...face.blink, perMinute } })} />
        <NumberField label="Davomiyligi" value={face.blink.duration} min={0.05} max={0.6} step={0.01} precision={2} suffix=" s" onChange={(duration) => set({ blink: { ...face.blink, duration } })} />
      </Section>

      <Section title="Ifoda muharriri" defaultOpen={false}>
        <div className="flex items-center gap-1">
          <select
            value={editing.id}
            onChange={(e) => setEditId(e.target.value)}
            className="h-6 min-w-0 flex-1 rounded bg-ed-field px-1 text-[11px] text-ed-text"
            aria-label="Ifoda"
          >
            {expressions.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
                {BUILTIN_IDS.has(e.id) && face.library.some((x) => x.id === e.id) ? " *" : ""}
              </option>
            ))}
          </select>
          <button type="button" className={btn} onClick={copyExpression} title="Nusxa olib yangi ifoda yaratish">
            <Copy size={12} />
          </button>
          <button type="button" className={btn} onClick={removeOrReset} title={BUILTIN_IDS.has(editing.id) ? "Asl holiga qaytarish" : "O'chirish"}>
            {BUILTIN_IDS.has(editing.id) ? <RotateCcw size={12} /> : <Trash2 size={12} />}
          </button>
        </div>
        {!BUILTIN_IDS.has(editing.id) && (
          <input
            value={editing.name}
            onChange={(e) => saveExpression({ ...editing, name: e.target.value })}
            className="h-6 rounded bg-ed-field px-1.5 text-[11px] text-ed-text"
            aria-label="Ifoda nomi"
          />
        )}
        <p className={hint}>
          Slayderlar yuz kanallari (ARKit nomlari). Ifoda shu kadrda ishlatilsa, o&apos;zgarish darhol ko&apos;rinadi.
          {report && report.level !== "none" && report.level !== "full" && " Kulrang kanallar bu modelda yo'q."}
        </p>
        {CHANNEL_GROUPS.map((g) => (
          <div key={g.label} className="flex flex-col gap-0.5">
            <div className={sub}>{g.label}</div>
            {FACE_CHANNELS.filter((c) => g.prefix.test(c)).map((c) => (
              <Slider key={c} label={c} value={editing.values[c] ?? 0} onChange={(v) => setChannel(c, v)} />
            ))}
          </div>
        ))}
        <div className="flex gap-1">
          <button type="button" className={`${btn} flex-1`} onClick={() => {
            const e = { id: newId(), name: "Yangi ifoda", values: {} };
            saveExpression(e);
            setEditId(e.id);
          }}>
            <Plus size={12} /> Yangi
          </button>
          <button type="button" className={`${btn} flex-1`} onClick={exportPresets} disabled={!face.library.length}>
            <Download size={12} /> Saqlash
          </button>
          <button type="button" className={`${btn} flex-1`} onClick={() => fileRef.current?.click()}>
            <Upload size={12} /> Yuklash
          </button>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void importPresets(f);
            e.target.value = "";
          }} />
        </div>
      </Section>
    </div>
  );
}

export const FaceTabIcon = Smile;
