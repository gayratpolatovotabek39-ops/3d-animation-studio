"use client";

import { useState } from "react";
import { Check, Copy, Loader2, PenLine, Route, Trash2 } from "lucide-react";
import { isTree, swapTree, TREE_MODELS, treeThumb } from "@/lib/models/treeLibrary";
import { MathUtils } from "three";
import { NumberField } from "@/components/ui/NumberField";
import { Checkbox, Section } from "@/components/ui/Section";
import { CutSection } from "./CutSection";
import { DeformSection } from "./DeformSection";
import { AttachPlacement, HoldControls, ParentPicker, ShowRangeControls, SpotPicker } from "@/components/nodes/AttachControls";
import { EffectsSection } from "./EffectsSection";
import { PhysicsSection } from "./PhysicsSection";
import { addStrip, deleteSelected, duplicateSelected } from "@/lib/editorActions";
import { createTrajectory, framesForSpeed, getPathCurve, PATH_SPEEDS } from "@/lib/trajectory";
import { useAssetStore } from "@/store/assetStore";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import type { ModelObject, PathDirection, SceneObject, Vec3 } from "@/types/scene";

const AXES = [
  { label: "X", className: "text-[#ff5a6e]" },
  { label: "Y", className: "text-[#9be22d]" },
  { label: "Z", className: "text-[#4f9dff]" },
] as const;

interface Vec3RowProps {
  title: string;
  value: Vec3;
  onChange: (v: Vec3) => void;
  step: number;
  precision: number;
  suffix?: string;
}

function Vec3Row({ title, value, onChange, step, precision, suffix }: Vec3RowProps) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[11px] text-ed-muted">{title}</span>
      {AXES.map((axis, i) => (
        <NumberField
          key={axis.label}
          label={axis.label}
          labelClassName={axis.className}
          value={value[i]}
          step={step}
          precision={precision}
          suffix={suffix}
          onChange={(n) => {
            const next: Vec3 = [...value];
            next[i] = n;
            onChange(next);
          }}
        />
      ))}
    </div>
  );
}

function NameField({ obj }: { obj: SceneObject }) {
  const renameObject = useSceneStore((s) => s.renameObject);
  const [draft, setDraft] = useState<string | null>(null);

  const commit = () => {
    const name = draft?.trim();
    if (name && name !== obj.name) renameObject(obj.id, name);
    setDraft(null);
  };

  return (
    <input
      aria-label="Object name"
      className="h-6 w-full rounded bg-ed-field px-2 text-xs text-ed-text outline-none ring-ed-accent focus:ring-1"
      value={draft ?? obj.name}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          const input = e.currentTarget;
          setDraft(null);
          // Blur after the reset renders, so commit() sees no draft.
          requestAnimationFrame(() => input.blur());
        }
      }}
    />
  );
}

const smallBtn =
  "flex h-6 flex-1 items-center justify-center gap-1 rounded bg-ed-field px-2 text-[11px] text-ed-text hover:bg-ed-hover";

/** For characters: play a (walk/run) clip in place for exactly the path's duration. */
function PathAnimation({ obj }: { obj: ModelObject }) {
  const clips = useAssetStore((s) => s.models[obj.modelId]?.clips) ?? [];
  const [clip, setClip] = useState("");
  const path = obj.path;
  if (!path || !clips.length) return null;
  const chosen = clip || (clips.find((c) => /walk|run|yur/i.test(c.name)) ?? clips[0]).name;

  return (
    <div className="flex items-center gap-1.5">
      <select
        aria-label="Animation while moving"
        className="h-6 min-w-0 flex-1 rounded bg-ed-field px-1.5 text-[11px] text-ed-text outline-none"
        value={chosen}
        onChange={(e) => setClip(e.target.value)}
      >
        {clips.map((c) => (
          <option key={c.name} value={c.name}>
            {c.name}
          </option>
        ))}
      </select>
      <button
        type="button"
        className={smallBtn}
        title="Add this animation (looping, in place) for the whole path"
        onClick={() =>
          addStrip(obj.id, chosen, {
            startFrame: path.startFrame,
            length: path.endFrame - path.startFrame,
            loop: true,
            inPlace: true,
          })
        }
      >
        Animate along
      </button>
    </div>
  );
}

/** Where the model's front is, as a turn added to the travel heading. */
const HEADINGS = [
  { label: "Oldi", value: 0, title: "Model oldi bilan yuradi (odatiy)" },
  { label: "Orqa", value: Math.PI, title: "Model orqasi bilan yurayotgan bo'lsa — 180° buradi" },
  { label: "+90°", value: Math.PI / 2, title: "Yonlama yursa — 90° chapga buradi" },
  { label: "−90°", value: -Math.PI / 2, title: "Yonlama yursa — 90° o'ngga buradi" },
];

/** Which way the object goes along its path. */
const DIRECTIONS: { label: string; value: PathDirection; title: string }[] = [
  { label: "➡ Oldinga", value: "forward", title: "Boshidan (yashil nuqta) oxirigacha yuradi" },
  { label: "⬅ Orqaga", value: "backward", title: "Oxiridan boshiga qarab teskari yuradi" },
  { label: "⇄ Borib-qaytish", value: "pingpong", title: "Oxirigacha borib, burilib, boshiga qaytib keladi" },
];

const PATH_AXES: { axis: "x" | "y" | "z" | null; label: string; cls: string; title: string }[] = [
  { axis: null, label: "Erkin", cls: "", title: "Yer ustida istalgan joyga" },
  { axis: "x", label: "X", cls: "text-[#ff5a6e]", title: "Faqat X o'qi bo'ylab (X tugmasi)" },
  { axis: "y", label: "Y ↑", cls: "text-[#9be22d]", title: "Faqat tepaga / pastga — havoda uchish, sakrash (Y tugmasi)" },
  { axis: "z", label: "Z", cls: "text-[#4ea2ff]", title: "Faqat Z o'qi bo'ylab (Z tugmasi)" },
];

/** Axis lock for placing / dragging path points (Blender: G then X / Y / Z). */
function PathAxisPicker() {
  const axis = useEditorStore((s) => s.pathAxis);
  const setAxis = useEditorStore((s) => s.setPathAxis);
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[10px] text-ed-muted">Chizish yo&apos;nalishi (o&apos;q)</span>
      <div className="grid grid-cols-4 gap-1">
        {PATH_AXES.map((a) => (
          <button
            key={a.label}
            type="button"
            title={a.title}
            onClick={() => setAxis(a.axis)}
            className={`h-6 rounded text-[10px] font-medium ${axis === a.axis ? "bg-ed-accent text-white" : `bg-ed-field hover:bg-ed-hover ${a.cls || "text-ed-text"}`}`}
          >
            {a.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Every path point with its X / Y / Z (height) as numbers: exact placing. */
function PathPointsTable({ obj }: { obj: SceneObject }) {
  const setPath = useSceneStore((s) => s.setPath);
  const [open, setOpen] = useState(false);
  const path = obj.path;
  if (!path?.points.length) return null;
  const setPoint = (i: number, k: number, v: number) =>
    setPath(obj.id, { ...path, points: path.points.map((p, j) => (j === i ? (p.map((c, n) => (n === k ? (k === 1 ? Math.max(0, v) : v) : c)) as Vec3) : p)) });
  return (
    <div className="flex flex-col gap-1">
      <button type="button" onClick={() => setOpen(!open)} className="text-left text-[10px] text-ed-muted hover:text-ed-text">
        {open ? "▾" : "▸"} Nuqtalar (X · Y balandlik · Z)
      </button>
      {open &&
        path.points.map((p, i) => (
          <div key={i} className="grid grid-cols-[18px_1fr_1fr_1fr] items-center gap-1">
            <span className={`text-[10px] ${i === 0 ? "text-[#2c8a57]" : "text-ed-muted"}`}>{i + 1}</span>
            <NumberField label="X" labelClassName="text-[#ff5a6e]" value={p[0]} step={0.05} precision={2} onChange={(v) => setPoint(i, 0, v)} />
            <NumberField label="Y" labelClassName="text-[#9be22d]" value={p[1]} step={0.05} precision={2} min={0} max={500} onChange={(v) => setPoint(i, 1, v)} />
            <NumberField label="Z" labelClassName="text-[#4ea2ff]" value={p[2]} step={0.05} precision={2} onChange={(v) => setPoint(i, 2, v)} />
          </div>
        ))}
    </div>
  );
}

/** Trajectory: draw a path on the ground that the object follows over the timeline. */
function PathSection({ obj }: { obj: SceneObject }) {
  const setPath = useSceneStore((s) => s.setPath);
  const drawing = useEditorStore((s) => s.drawingPathFor === obj.id);
  const setDrawingPathFor = useEditorStore((s) => s.setDrawingPathFor);
  const path = obj.path;
  const curve = path ? getPathCurve(path) : null;

  const startDrawing = (tool: "points" | "freehand") => {
    const ed = useEditorStore.getState();
    const fresh = createTrajectory(ed.frameStart, Math.min(ed.frameEnd, ed.frameStart + 5 * ed.fps));
    // A new freehand stroke replaces the old path (keeping its timing settings).
    if (!path) setPath(obj.id, fresh);
    else if (tool === "freehand") setPath(obj.id, { ...path, points: [] });
    setDrawingPathFor(obj.id, tool);
  };
  const tool = useEditorStore((s) => s.pathTool);

  return (
    <Section title="Trajectory" defaultOpen={!!path}>
      <div className="flex gap-1.5">
        {drawing ? (
          <button
            type="button"
            onClick={() => setDrawingPathFor(null)}
            className={`${smallBtn} bg-ed-accent text-white hover:bg-ed-accent`}
          >
            <Check size={13} />
            Finish
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => startDrawing("freehand")}
              className={smallBtn}
              title="Hold the left mouse button and draw the path on the ground"
            >
              <PenLine size={13} />
              Draw
            </button>
            <button
              type="button"
              onClick={() => startDrawing("points")}
              className={smallBtn}
              title="Click the ground to place points; drag points to adjust"
            >
              <Route size={13} />
              {path?.points.length ? "Edit points" : "Points"}
            </button>
          </>
        )}
        {path && (
          <button
            type="button"
            title="Remove path"
            aria-label="Remove path"
            onClick={() => {
              if (drawing) setDrawingPathFor(null);
              setPath(obj.id, null);
            }}
            className="rounded px-1.5 text-ed-muted hover:bg-red-500/20 hover:text-red-300"
          >
            <Trash2 size={13} />
          </button>
        )}
      </div>
      {drawing && tool === "freehand" && (
        <p className="text-[10px] leading-relaxed text-ed-muted">
          Hold the left mouse button and draw on the ground. Releasing finishes the path and adds keyframes to the
          timeline.
        </p>
      )}
      {drawing && tool === "points" && (
        <>
          <PathAxisPicker />
          <p className="text-[10px] leading-relaxed text-ed-muted">
            Yerni bosing — tanlangan nuqtadan keyin yangi nuqta qo&apos;shiladi (yashil = boshi, to&apos;q sariq = tanlangan).
            Nuqtalarni sudrab suring. <b>X / Y / Z</b> — faqat shu o&apos;q bo&apos;ylab (Y — havoga ko&apos;tarish, uchish),
            yana bossangiz erkin. Delete — nuqtani o&apos;chiradi, Enter — tugatish.
          </p>
        </>
      )}
      {path && (
        <>
          <p className="text-[10px] text-ed-muted">
            {path.points.length} points · {curve ? curve.getLength().toFixed(1) : "0"} m
          </p>
          <PathPointsTable obj={obj} />
          <div className="grid grid-cols-2 gap-1.5">
            <NumberField
              label="Start"
              value={path.startFrame}
              step={1}
              precision={0}
              onChange={(f) => setPath(obj.id, { ...path, startFrame: Math.round(f) })}
            />
            <NumberField
              label="End"
              value={path.endFrame}
              step={1}
              precision={0}
              onChange={(f) => setPath(obj.id, { ...path, endFrame: Math.max(path.startFrame + 1, Math.round(f)) })}
            />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[10px] text-ed-muted">Harakat yo&apos;nalishi</span>
            <div className="grid grid-cols-3 gap-1">
              {DIRECTIONS.map((d) => (
                <button
                  key={d.value}
                  type="button"
                  title={d.title}
                  onClick={() => setPath(obj.id, { ...path, direction: d.value })}
                  className={`h-6 rounded text-[10px] ${
                    (path.direction ?? "forward") === d.value
                      ? "bg-ed-accent text-white"
                      : "bg-ed-field text-ed-text hover:bg-ed-hover"
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
            <Checkbox
              label="Orqasi bilan yursin (orqaga tisarilib)"
              checked={!!path.backwards}
              onChange={(backwards) => setPath(obj.id, { ...path, backwards })}
            />
            <Checkbox
              label="Qattiq jismlar ustiga chiqsin (qiyalik, quti)"
              checked={path.followGround !== false}
              onChange={(followGround) => setPath(obj.id, { ...path, followGround })}
            />
          </div>
          <Checkbox
            label="Yo'nalish bo'yicha oldinga qarab yursin"
            checked={path.faceDirection}
            onChange={(faceDirection) => setPath(obj.id, { ...path, faceDirection })}
          />
          {path.faceDirection && (
            <div className="flex flex-col gap-1">
              <span className="text-[10px] leading-snug text-ed-muted">
                Yonlama yoki orqasi bilan yursa — modelning oldi qayerdaligini tanlang:
              </span>
              <div className="grid grid-cols-4 gap-1">
                {HEADINGS.map((h) => (
                  <button
                    key={h.label}
                    type="button"
                    title={h.title}
                    onClick={() => setPath(obj.id, { ...path, headingOffset: h.value })}
                    className={`h-6 rounded text-[10px] ${
                      Math.abs((path.headingOffset ?? 0) - h.value) < 1e-3
                        ? "bg-ed-accent text-white"
                        : "bg-ed-field text-ed-text hover:bg-ed-hover"
                    }`}
                  >
                    {h.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className={smallBtn}
                title="Traektoriyasi bor barcha obyektlar yo'nalish bo'yicha oldinga qarab harakatlanadi"
                onClick={() => {
                  const scene = useSceneStore.getState();
                  for (const o of Object.values(scene.objects))
                    if (o.path && !o.path.faceDirection) scene.setPath(o.id, { ...o.path, faceDirection: true });
                }}
              >
                Hammasi oldinga qarab yursin
              </button>
            </div>
          )}
          <Checkbox
            label="Auto keyframes on timeline"
            checked={path.autoKeys !== false}
            onChange={(autoKeys) => setPath(obj.id, { ...path, autoKeys })}
          />
          <Checkbox
            label="Ease in / out"
            checked={!!path.ease}
            onChange={(ease) => setPath(obj.id, { ...path, ease })}
          />
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-ed-muted">Time it:</span>
            {(["walk", "run"] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                className={smallBtn}
                disabled={!curve}
                title={`${PATH_SPEEDS[kind]} m/s`}
                onClick={() => {
                  const fps = useEditorStore.getState().fps;
                  setPath(obj.id, { ...path, endFrame: path.startFrame + framesForSpeed(path, PATH_SPEEDS[kind], fps) });
                }}
              >
                {kind === "walk" ? "Walk" : "Run"}
              </button>
            ))}
          </div>
          {obj.type === "model" && <PathAnimation obj={obj} />}
        </>
      )}
    </Section>
  );
}

/** 🧱 Solid surface: characters walking a path climb onto it instead of passing through. */
function SolidSection({ obj }: { obj: SceneObject }) {
  const setSolid = useSceneStore((s) => s.setSolid);
  const staticBody = obj.physics?.body === "static";
  return (
    <Section title="Qattiq yuza (ustida yurish)" defaultOpen={!!obj.solid}>
      <Checkbox
        label="Qattiq: personajlar ustiga chiqib yursin"
        checked={!!obj.solid || staticBody}
        onChange={(solid) => setSolid(obj.id, solid)}
      />
      <p className="text-[10px] leading-snug text-ed-muted">
        Traektoriya bo&apos;yicha yurgan personaj bu jism ustidan o&apos;tganda unga chiqadi: qiyalikdan ko&apos;tariladi,
        qutiga chiqadi, chetidan tushadi. 45 sm dan baland pog&apos;onaga (devorga) chiqmaydi.
        {staticBody && " Fizikada «static» bo'lgani uchun ham qattiq."}
      </p>
    </Section>
  );
}

/** Tree Presets: turn the selected tree into any bundled tree model (like material presets). */
function TreePresets({ obj }: { obj: SceneObject }) {
  const [loading, setLoading] = useState<string | null>(null);
  const current = obj.type === "model" ? obj.modelId.replace("tree:", "") : null;

  return (
    <Section title="Tree Presets">
      <div className="grid grid-cols-4 gap-1.5">
        {TREE_MODELS.map((t) => (
          <button
            key={t.id}
            type="button"
            title={`Make this a ${t.name} tree`}
            disabled={loading !== null}
            onClick={async () => {
              setLoading(t.id);
              try {
                await swapTree(obj.id, t);
              } finally {
                setLoading(null);
              }
            }}
            className={`flex flex-col items-center gap-1 rounded p-1 hover:bg-ed-hover disabled:opacity-60 ${
              current === t.id ? "bg-ed-accent/40" : ""
            }`}
          >
            <span className="flex h-10 w-10 items-center justify-center rounded border border-ed-border bg-ed-field">
              {loading === t.id ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={treeThumb(t.id)} alt="" className="h-9 w-9 object-contain" />
              )}
            </span>
            <span className="w-full truncate text-center text-[9px] leading-none text-ed-muted">{t.name}</span>
          </button>
        ))}
      </div>
    </Section>
  );
}

/** Object tab: name, duplicate/delete and transform. */
export function ObjectTab({ obj }: { obj: SceneObject }) {
  const updateTransform = useSceneStore((s) => s.updateTransform);
  const setShadowFlags = useSceneStore((s) => s.setShadowFlags);
  const rotationDeg = obj.rotation.map((r) => MathUtils.radToDeg(r)) as Vec3;

  return (
    <div className="flex flex-col gap-2 p-2">
      <div className="flex items-center gap-1.5 px-0.5 pb-1">
        <NameField obj={obj} />
        <button
          type="button"
          title="Duplicate (Shift+D)"
          aria-label="Duplicate"
          onClick={duplicateSelected}
          className="rounded p-1 text-ed-muted hover:bg-ed-hover hover:text-ed-text"
        >
          <Copy size={14} />
        </button>
        <button
          type="button"
          title="Delete (X)"
          aria-label="Delete"
          onClick={deleteSelected}
          className="rounded p-1 text-ed-muted hover:bg-red-500/20 hover:text-red-300"
        >
          <Trash2 size={14} />
        </button>
      </div>

      {isTree(obj) && <TreePresets obj={obj} />}

      <Section title="Transform">
        <Vec3Row
          title="Location"
          value={obj.position}
          step={0.01}
          precision={3}
          suffix=" m"
          onChange={(position) => updateTransform(obj.id, { position })}
        />
        <Vec3Row
          title="Rotation"
          value={rotationDeg}
          step={0.5}
          precision={1}
          suffix="°"
          onChange={(deg) => updateTransform(obj.id, { rotation: deg.map((d) => MathUtils.degToRad(d)) as Vec3 })}
        />
        {/* Scale has no effect on lights and cameras */}
        {obj.type !== "light" && obj.type !== "camera" && (
          <Vec3Row
            title="Scale"
            value={obj.scale}
            step={0.01}
            precision={3}
            onChange={(scale) => updateTransform(obj.id, { scale })}
          />
        )}
      </Section>

      {obj.type === "mesh" && <DeformSection obj={obj} />}

      {obj.type === "mesh" && <CutSection obj={obj} />}

      {obj.type !== "camera" && (
        <Section title="Bog'lanish (qayerda, qachon)" defaultOpen={!!obj.attach || !!obj.show}>
          <ParentPicker obj={obj} />
          <SpotPicker obj={obj} />
          <AttachPlacement obj={obj} />
          <HoldControls obj={obj} />
          <ShowRangeControls obj={obj} />
          {obj.attach && (
            <p className="text-[10px] leading-snug text-ed-muted">
              Bog&apos;langan obyektning joyi (Location) endi ota obyektga nisbatan: uni surib, qo&apos;ldan qanchalik
              uzoqda chiqishini sozlang.
            </p>
          )}
        </Section>
      )}

      <PathSection obj={obj} />

      {(obj.type === "mesh" || obj.type === "model") && <EffectsSection obj={obj} />}

      {(obj.type === "mesh" || obj.type === "model") && <SolidSection obj={obj} />}

      {(obj.type === "mesh" || obj.type === "model") && <PhysicsSection obj={obj} />}

      {obj.type === "mesh" && (
        <Section title="Shadows">
          <Checkbox
            label="Cast Shadows"
            checked={obj.castShadow}
            onChange={(castShadow) => setShadowFlags(obj.id, { castShadow })}
          />
          <Checkbox
            label="Receive Shadows"
            checked={obj.receiveShadow}
            onChange={(receiveShadow) => setShadowFlags(obj.id, { receiveShadow })}
          />
        </Section>
      )}
    </div>
  );
}
