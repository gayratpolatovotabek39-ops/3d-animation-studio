"use client";

import { useEffect, useMemo } from "react";
import { Brush, Eraser, RotateCcw, Shuffle } from "lucide-react";
import { Vector3 } from "three";
import { NumberField } from "@/components/ui/NumberField";
import { Checkbox, Section } from "@/components/ui/Section";
import { shapeBaseGeometry } from "@/lib/modeling/cuts";
import { DEFAULT_DEFORM, DEFORM_PRESETS } from "@/lib/modeling/deform";
import { isEnvAsset } from "@/lib/assets/environment";
import { useSceneStore } from "@/store/sceneStore";
import { useSculptStore } from "@/store/sculptStore";
import type { MeshObject, ShapeDeform } from "@/types/scene";

const btn =
  "flex h-6 flex-1 items-center justify-center gap-1 rounded bg-ed-field px-1.5 text-[11px] text-ed-text hover:bg-ed-hover disabled:opacity-50";
const on = "bg-ed-accent text-white hover:bg-ed-accent/80";
const hint = "text-[10px] leading-snug text-ed-muted";
const LW = "w-24";

/** A labelled slider row with a one-line explanation under it. */
function Row({
  label,
  help,
  value,
  min,
  max,
  step,
  precision = 2,
  suffix = "",
  onChange,
}: {
  label: string;
  help: string;
  value: number;
  min: number;
  max: number;
  step: number;
  precision?: number;
  suffix?: string;
  onChange: (v: number) => void;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <NumberField
        label={label}
        labelWidthClass={LW}
        value={value}
        step={step}
        precision={precision}
        min={min}
        max={max}
        suffix={suffix}
        onChange={(v) => onChange(Math.min(max, Math.max(min, v)))}
      />
      <p className={hint}>{help}</p>
    </div>
  );
}

/**
 * 🧱 Shape changes, Blender-style, with numbers: size, taper, bulge, tilt,
 * twist, bend, inflate, a bumpy surface, and a sculpt brush that pushes the
 * surface out or in where you paint.
 */
export function DeformSection({ obj }: { obj: MeshObject }) {
  const d = obj.deform ?? DEFAULT_DEFORM;
  const sculpting = useSculptStore((s) => s.objectId === obj.id);
  const brush = useSculptStore();
  const set = (p: Partial<ShapeDeform>) => useSceneStore.getState().setDeform(obj.id, { ...d, ...p });

  // Size of the plain shape, so width / height / depth read in metres.
  const baseSize = useMemo(() => {
    const g = shapeBaseGeometry(obj.geometry);
    if (!g) return new Vector3(1, 1, 1);
    g.computeBoundingBox();
    return g.boundingBox!.getSize(new Vector3());
  }, [obj.geometry]);

  // Leaving the object (deleted, another one selected) ends the brush.
  useEffect(
    () => () => {
      if (useSculptStore.getState().objectId === obj.id) useSculptStore.getState().stop();
    },
    [obj.id],
  );

  if (isEnvAsset(obj.geometry)) return null;

  const dims = [0, 1, 2].map((i) => baseSize.getComponent(i) * obj.scale[i]);
  const setDim = (i: number, metres: number) => {
    const base = baseSize.getComponent(i) || 1;
    const scale = [...obj.scale] as [number, number, number];
    scale[i] = Math.max(0.001, metres) / base;
    useSceneStore.getState().updateTransform(obj.id, { scale });
  };

  return (
    <Section title="🧱 Shaklni o'zgartirish" defaultOpen={!!obj.deform || sculpting}>
      <p className={hint}>
        Har bir qiymatni yozib yoki nomini chapga-o&apos;ngga sudrab o&apos;zgartiring. 0 — o&apos;zgarishsiz. Ctrl+Z bilan
        ortga qaytariladi.
      </p>

      <div className="text-[10px] font-semibold uppercase tracking-wide text-ed-muted">O&apos;lcham (metr)</div>
      {["Eni (X)", "Balandligi (Y)", "Chuqurligi (Z)"].map((label, i) => (
        <NumberField key={label} label={label} labelWidthClass={LW} value={dims[i]} step={0.01} precision={3} suffix=" m" onChange={(v) => setDim(i, v)} />
      ))}

      <div className="text-[10px] font-semibold uppercase tracking-wide text-ed-muted">Tayyor shakllar</div>
      <div className="grid grid-cols-2 gap-1">
        {DEFORM_PRESETS.map(([label, p]) => (
          <button key={label} type="button" className={btn} onClick={() => set({ ...DEFAULT_DEFORM, stamps: d.stamps, ...p })}>
            {label}
          </button>
        ))}
      </div>

      <div className="text-[10px] font-semibold uppercase tracking-wide text-ed-muted">Shakl</div>
      <Row label="Torayish" help="Tepasi ingichkalashadi (+) yoki kengayadi (−). 1 = uchli (piramida/konus)." value={d.taper} min={-1} max={1} step={0.01} onChange={(taper) => set({ taper })} />
      <Row label="O'rta bo'rtishi" help="O'rtasi bo'rtadi (+, bochka) yoki ichiga kiradi (−, qum soat). 0.2–0.4 tabiiy." value={d.bulge} min={-1} max={1} step={0.01} onChange={(bulge) => set({ bulge })} />
      <Row label="Qiyalik X" help="Tepasi X tomonga og'adi (gradus). 10–20° — qiya minora." value={d.tiltX} min={-75} max={75} step={0.5} precision={1} suffix="°" onChange={(tiltX) => set({ tiltX })} />
      <Row label="Qiyalik Z" help="Tepasi Z tomonga og'adi (gradus)." value={d.tiltZ} min={-75} max={75} step={0.5} precision={1} suffix="°" onChange={(tiltZ) => set({ tiltZ })} />
      <Row label="Buralish" help="Tepasi aylanib buraladi (gradus). 90° — vint, 360° — kuchli buram." value={d.twist} min={-720} max={720} step={1} precision={0} suffix="°" onChange={(twist) => set({ twist })} />
      <Row label="Egilish" help="Butun shakl X tomonga yoy bo'lib egiladi (gradus). 90° — chorak doira." value={d.bend} min={-360} max={360} step={1} precision={0} suffix="°" onChange={(bend) => set({ bend })} />
      <Row label="Shishirish" help="Burchaklar yumaloqlanib sharga yaqinlashadi (+) yoki uchlari tortiladi (−). 1 = shar." value={d.inflate} min={-1} max={1} step={0.01} onChange={(inflate) => set({ inflate })} />

      <div className="text-[10px] font-semibold uppercase tracking-wide text-ed-muted">Yuza</div>
      <Row label="Notekislik" help="Yuzadagi bo'rtiqlar balandligi (shakl birligida). 0.03–0.1 — tosh, daraxt po'stlog'i." value={d.noise} min={0} max={1} step={0.002} precision={3} onChange={(noise) => set({ noise })} />
      <Row label="Bo'rtiq soni" help="Kichik qiymat — katta, kam bo'rtiq; katta qiymat — mayda, ko'p bo'rtiq." value={d.noiseScale} min={0.2} max={20} step={0.05} onChange={(noiseScale) => set({ noiseScale })} />
      <div className="flex gap-1.5">
        <button type="button" className={btn} onClick={() => set({ seed: (d.seed % 997) + 1 + Math.floor(Math.random() * 50) })}>
          <Shuffle size={11} /> Boshqa naqsh
        </button>
      </div>
      <Row label="Aniqlik" help="Shakl nechta mayda bo'lakka bo'linadi. Ko'proq — silliqroq egiladi, lekin og'irroq (8–24 yetarli)." value={d.segments} min={1} max={48} step={0.2} precision={0} onChange={(segments) => set({ segments: Math.round(segments) })} />
      <Checkbox label="Silliq yuza (yumshoq soya)" checked={d.smooth} onChange={(smooth) => set({ smooth })} />

      <div className="text-[10px] font-semibold uppercase tracking-wide text-ed-muted">🖌 Cho&apos;tka (bo&apos;rtirish / botirish)</div>
      <p className={hint}>
        Yoqing, keyin shakl ustida sichqonchaning chap tugmasini bosib torting. Aylanish — o&apos;ng / o&apos;rta tugma.
      </p>
      <button
        type="button"
        className={`${btn} ${sculpting ? on : ""}`}
        onClick={() => (sculpting ? brush.stop() : brush.start(obj.id))}
      >
        <Brush size={12} /> {sculpting ? "Cho'tkani o'chirish" : "Cho'tkani yoqish"}
      </button>
      <div className="grid grid-cols-3 gap-1">
        {(
          [
            ["up", "⬆ Bo'rtirish"],
            ["down", "⬇ Botirish"],
            ["flat", "▭ Tekislash"],
          ] as const
        ).map(([mode, label]) => (
          <button key={mode} type="button" className={`${btn} ${brush.mode === mode ? on : ""}`} onClick={() => brush.set({ mode })}>
            {label}
          </button>
        ))}
      </div>
      <Row label="Radius" help="Cho'tka doirasi (shakl birligida; 1 m kub uchun metr)." value={brush.radius} min={0.01} max={5} step={0.005} precision={3} onChange={(radius) => brush.set({ radius })} />
      <Row label="Kuchi" help="Har bir bosishda qancha chiqadi / botadi. 0.01–0.05 — nozik, 0.1+ — keskin." value={brush.strength} min={0.001} max={0.5} step={0.001} precision={3} onChange={(strength) => brush.set({ strength })} />
      <div className="flex gap-1.5">
        <button type="button" className={btn} disabled={!d.stamps.length} onClick={() => set({ stamps: [] })}>
          <Eraser size={11} /> Cho&apos;tka izlari ({d.stamps.length})
        </button>
        <button type="button" className={btn} disabled={!obj.deform} onClick={() => useSceneStore.getState().setDeform(obj.id, null)}>
          <RotateCcw size={11} /> Hammasini tiklash
        </button>
      </div>
    </Section>
  );
}
