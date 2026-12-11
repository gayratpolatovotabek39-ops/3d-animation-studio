"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import {
  Bone,
  Copy,
  Crosshair,
  Eye,
  FlipHorizontal2,
  Footprints,
  Hand,
  Loader2,
  PaintBucket,
  PenTool,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  Undo2,
  Wand2,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import { WeightRepairLegend, WeightRepairPanel } from "@/components/rig/WeightRepairPanel";
import { acceptCurrentBase } from "@/lib/animation/weights/override";
import { JOINT_LABELS, JOINTS, type RigJoints, type RigPaintStroke } from "@/lib/animation/autoRig";
import { CHAIN_KIND_LABELS } from "@/lib/animation/boneChains";
import { RigStudio as Studio, type StudioMode, type WalkKind } from "@/lib/animation/rigStudio";
import { loadBareModel } from "@/lib/models/modelLoader";
import { useAssetStore } from "@/store/assetStore";
import { useRigStore } from "@/store/rigStore";
import { useSceneStore } from "@/store/sceneStore";
import type { BoneChain, ChainKind, ModelAsset } from "@/types/scene";

const btn =
  "flex h-7 items-center justify-center gap-1 rounded bg-ed-field px-2 text-[11px] text-ed-text hover:bg-ed-hover disabled:opacity-50";
const on = "!bg-ed-accent !text-white";
const head = "text-[10px] font-semibold uppercase tracking-wider text-ed-muted";
const field = "h-6 min-w-0 flex-1 rounded bg-ed-field px-1.5 text-[11px] text-ed-text outline-none ring-ed-accent focus:ring-1";
const KINDS: ChainKind[] = ["manual", "wing", "tail", "free"];
/** Own bone names without the Mixamo prefix. */
const boneLabel = (name: string) => name.replace(/^mixamorig:?/, "");

/**
 * 🦴 Suyak muharriri: the full-screen, Blender-like bone studio for the model
 * of the scene object in `useRigStore.studio`. Opened from the Properties
 * "Suyaklar" tab; "Saqlash" writes the joints, added bones and brush dabs into
 * the model asset, so every copy in the scene is re-skinned.
 */
export function RigStudio() {
  const objectId = useRigStore((s) => s.studio);
  const assetId = useSceneStore((s) => {
    const o = objectId ? s.objects[objectId] : null;
    return o && o.type === "model" ? o.modelId : null;
  });
  const asset = useAssetStore((s) => (assetId ? s.models[assetId] : null));
  if (!objectId || !asset) return null;
  return <StudioWindow key={`${objectId}:${asset.id}`} objectId={objectId} asset={asset} />;
}

/** The asset as the store holds it now (the prop may be older). */
const latestAsset = (asset: ModelAsset) => useAssetStore.getState().models[asset.id] ?? asset;

function StudioWindow({ objectId, asset }: { objectId: string; asset: ModelAsset }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const [s, setStudio] = useState<Studio | null>(null);
  const [, refresh] = useReducer((x: number) => x + 1, 0);
  const [busy, setBusy] = useState<string | null>("Model yuklanmoqda…");
  const [msg, setMsg] = useState<{ text: string; error?: boolean }>({ text: "" });

  // The studio is built once per asset id: saving repairs from the Repair tab updates the asset
  // without rebuilding the studio (and its repair session).
  const assetId = asset.id;
  useEffect(() => {
    if (!canvas.current) return;
    const asset = useAssetStore.getState().models[assetId];
    if (!asset) return;
    // Joints being placed in the side panel (the older editor) win over the saved ones.
    const rig = useRigStore.getState();
    const joints = (rig.objectId === objectId && rig.joints) || (asset.autoRig as RigJoints | undefined) || null;
    const st = new Studio(
      canvas.current,
      () => loadBareModel(asset),
      joints,
      asset.autoRigPaint as RigPaintStroke[] | undefined,
      asset.boneChains,
      {
        onChange: refresh,
        onMessage: (text: string, error?: boolean) => setMsg({ text, error }),
        onBusy: setBusy,
      },
      asset.forwardYaw ?? 0,
      asset.boneMoves,
      asset.weightOverride,
    );
    // The panel appears once the model is loaded (and only for the live studio: React may mount twice).
    void st.init().then(() => {
      if (st.alive) setStudio(st);
    });
    const move = () => {
      const el = ring.current, r = st.brushRing();
      if (!el) return;
      if (!r) {
        el.style.display = "none";
        return;
      }
      Object.assign(el.style, { display: "block", left: `${r.x - r.r}px`, top: `${r.y - r.r}px`, width: `${2 * r.r}px`, height: `${2 * r.r}px` });
    };
    window.addEventListener("pointermove", move);
    return () => {
      window.removeEventListener("pointermove", move);
      st.dispose();
    };
  }, [assetId, objectId]);

  const close = () => useRigStore.getState().openStudio(null);
  const save = async () => {
    if (!s) return;
    const latest = latestAsset(asset);
    // Unsaved weight repairs go in with everything else.
    let weightOverride = latest.weightOverride;
    if (s.repair?.state.persistence === "unsaved") {
      try {
        weightOverride = await s.repair.buildSave();
      } catch (e) {
        setMsg({ text: "Tuzatishlarni saqlab bo'lmadi: " + (e instanceof Error ? e.message : String(e)), error: true });
        return;
      }
    }
    useAssetStore.getState().putModel({
      ...latest,
      weightOverride,
      ...(s.own ? {} : { autoRig: { ...s.joints }, autoRigPaint: s.strokes.length ? s.strokes.map((x) => ({ ...x, p: [...x.p] as [number, number, number] })) : undefined }),
      boneChains: s.chains.map((c) => ({ ...c, points: c.points.map((p) => [...p] as [number, number, number]) })),
      // Moved joints of the model's own skeleton.
      boneMoves: s.own && Object.keys(s.moves).length ? JSON.parse(JSON.stringify(s.moves)) : undefined,
    });
    if (useRigStore.getState().objectId === objectId) useRigStore.getState().stop();
    close();
  };
  // Weight Repair tab: save the repairs into the asset (the studio stays open).
  const saveRepairs = async () => {
    if (!s?.repair) return;
    try {
      const ref = await s.repair.buildSave();
      // The repairs were made on these base weights: save the rig settings they come from too,
      // so the scene's loader builds the same base and applies them (bone chains stay as they are).
      useAssetStore.getState().putModel({
        ...latestAsset(asset),
        ...(s.own
          ? { boneMoves: Object.keys(s.moves).length ? JSON.parse(JSON.stringify(s.moves)) : undefined }
          : { autoRig: { ...s.joints }, autoRigPaint: s.strokes.length ? s.strokes.map((x) => ({ ...x, p: [...x.p] as [number, number, number] })) : undefined }),
        weightOverride: ref,
      });
      s.setWeightOverride(ref);
      s.repair.markSaved(ref);
      setMsg({ text: ref ? `✔ Tuzatishlar saqlandi (${ref.meshes.reduce((a, m) => a + m.deltaVertices, 0)} cho'qqi).` : "✔ Tuzatishlar yo'q — saqlangan tuzatish olib tashlandi." });
    } catch (e) {
      setMsg({ text: "Tuzatishlarni saqlab bo'lmadi: " + (e instanceof Error ? e.message : String(e)), error: true });
    }
  };
  // The user confirmed "apply anyway" for repairs made on other base weights.
  const applyAnyway = async () => {
    const r = s?.repair;
    const latest = latestAsset(asset);
    if (!s || !r || !latest.weightOverride) return;
    try {
      const ref = acceptCurrentBase(latest.weightOverride, r.overrideStatus);
      useAssetStore.getState().putModel({ ...latest, weightOverride: ref });
      s.setWeightOverride(ref);
      await s.reloadRepair();
    } catch (e) {
      setMsg({ text: "Qo'llab bo'lmadi: " + (e instanceof Error ? e.message : String(e)), error: true });
    }
  };

  const mode = s?.mode ?? "edit";
  const setMode = (m: StudioMode) => void s?.setMode(m);
  const walk = (k: WalkKind) => s?.setWalk(k);
  const sel = s?.sel ?? null;
  const point = s?.pointOf(sel) ?? null;
  const chain: BoneChain | undefined = sel?.kind === "cp" ? s?.chains.find((c) => c.id === sel.chain) : undefined;
  const selName = !sel
    ? "—"
    : sel.kind === "joint"
      ? JOINT_LABELS[sel.id]
      : sel.kind === "own"
        ? boneLabel(sel.name)
        : chain
          ? `${chain.name} · ${sel.i + 1}-bo'g'im`
          : "—";
  const movedCount = s ? Object.keys(s.moves).length : 0;

  return (
    <div className="fixed inset-0 z-50 grid grid-cols-[minmax(0,1fr)_310px] grid-rows-[auto_minmax(0,1fr)_auto] bg-ed-bg text-ed-text">
      {/* top bar */}
      <div className="col-span-2 flex flex-wrap items-center gap-1.5 border-b border-ed-border bg-ed-header px-3 py-1.5">
        <span className="mr-2 flex items-center gap-1 text-[12px] font-semibold">
          <Bone size={14} /> Suyak muharriri — {asset.name}
        </span>
        <button type="button" className={`${btn} ${mode === "edit" ? on : ""}`} onClick={() => setMode("edit")} title="Tab — Tahrir / Poza">
          <PenTool size={12} /> Tahrir
        </button>
        <button type="button" className={`${btn} ${mode === "weight" ? on : ""}`} onClick={() => setMode("weight")}>
          <PaintBucket size={12} /> Og&apos;irlik
        </button>
        <button type="button" className={`${btn} ${mode === "repair" ? on : ""}`} onClick={() => setMode("repair")} title="Og'irliklarni tekshirish va tuzatish">
          <Wrench size={12} /> Tuzatish
        </button>
        <button type="button" className={`${btn} ${mode === "pose" ? on : ""}`} onClick={() => setMode("pose")} title="Tab">
          <Hand size={12} /> Poza
        </button>
        <span className="mx-1 h-5 w-px bg-ed-border" />
        <button type="button" className={btn} onClick={() => s?.view("1")} title="1">Old (1)</button>
        <button type="button" className={btn} onClick={() => s?.view("3")} title="3">Yon (3)</button>
        <button type="button" className={btn} onClick={() => s?.view("7")} title="7">Tepa (7)</button>
        <button type="button" className={`${btn} ${s?.xray ? on : ""}`} onClick={() => s?.setXray(!s.xray)} title="Model shaffof — suyaklar ko'rinadi">
          <Eye size={12} /> Rentgen
        </button>
        <span className="flex-1" />
        <button type="button" className={`${btn} !bg-[#2f8a4a] !text-white`} onClick={() => void save()} disabled={!!busy || !s || !!s.repair?.state.job || !!s.repair?.state.saving}>
          <Save size={12} /> Saqlash va sahnaga qo&apos;llash
        </button>
        <button type="button" className={btn} onClick={close}>
          <X size={12} /> Yopish
        </button>
      </div>

      {/* viewport */}
      <div className="relative min-h-0 min-w-0">
        <canvas ref={canvas} tabIndex={0} className="block h-full w-full outline-none" />
        <div ref={ring} className="pointer-events-none absolute hidden rounded-full border-[1.5px] border-white/90 shadow-[0_0_0_1px_rgba(0,0,0,.5)]" />
        {mode === "weight" && (
          <div className="pointer-events-none absolute bottom-2 left-2 flex items-center gap-1.5 rounded bg-black/50 px-2 py-1 text-[10px]">
            0 <i className="inline-block h-2 w-28 rounded-sm bg-[linear-gradient(90deg,#00f,#0ff,#0f0,#ff0,#f00)]" /> 1 og&apos;irlik
          </div>
        )}
        {mode === "repair" && s?.repair && <WeightRepairLegend session={s.repair} />}
        {busy && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 bg-black/45 text-sm">
            <Loader2 size={16} className="animate-spin" /> {busy}
          </div>
        )}
      </div>

      {/* side panel */}
      <div className="row-span-2 flex min-h-0 flex-col gap-2 overflow-y-auto border-l border-ed-border bg-ed-panel p-2.5 text-[11px]">
        {msg.text && <p className={msg.error ? "text-red-300" : "text-[#9be22d]"}>{msg.text}</p>}

        {s && mode === "edit" && (
          <>
            <h3 className={head}>Suyak qo&apos;shish</h3>
            <div className="grid grid-cols-2 gap-1">
              <button type="button" className={`${btn} ${on}`} onClick={() => s.addBone()} title="Shift+A — tanlangan bo'g'imdan yangi suyak">
                <Plus size={12} /> Suyak qo&apos;shish
              </button>
              <button type="button" className={btn} onClick={() => s.extrude()} disabled={!sel} title="E — tanlangan uchdan cho'zish">
                <Bone size={12} /> E Cho&apos;zish
              </button>
              {sel?.kind === "own" ? (
                <button type="button" className={btn} onClick={() => s.deleteSelected()} disabled={!s.isMoved(sel.name)} title="X — bo'g'imni asl joyiga qaytarish">
                  <RotateCcw size={12} /> X Joyiga qaytarish
                </button>
              ) : (
                <button type="button" className={btn} onClick={() => s.deleteSelected()} disabled={sel?.kind !== "cp"} title="X / Delete">
                  <Trash2 size={12} /> X O&apos;chirish
                </button>
              )}
              <button type="button" className={btn} onClick={() => s.symmetrize()} disabled={sel?.kind !== "cp"} title="Shift+M — ko'zgu nusxa">
                <Copy size={12} /> Simmetrik nusxa
              </button>
            </div>
            <p className="leading-snug text-ed-muted">
              Bo&apos;g&apos;imni tanlab <b>Shift+A</b> — undan yangi suyak chiqadi va sichqonchaga ergashadi. <b>E</b> — suyak uchidan davom ettirish.{" "}
              <b>Ctrl+bosish</b> modelda — o&apos;sha joygacha cho&apos;zish.
              {s.own && (
                <>
                  {" "}
                  Modelning o&apos;z suyaklari ham o&apos;zgaradi: bo&apos;g&apos;imni sudrang yoki <b>G</b> — suyak joyi ko&apos;chadi (to&apos;q sariq =
                  ko&apos;chirilgan), <b>X</b> — asl joyiga.
                </>
              )}
            </p>

            <h3 className={head}>Suyaklar</h3>
            <div className="max-h-56 overflow-y-auto rounded bg-ed-field">
              {!s.own &&
                JOINTS.map((j) => (
                  <button
                    key={j}
                    type="button"
                    onClick={() => s.select({ kind: "joint", id: j })}
                    className={`block w-full truncate px-2 py-0.5 text-left hover:bg-ed-hover ${sel?.kind === "joint" && sel.id === j ? "bg-ed-accent text-white" : ""}`}
                  >
                    {JOINT_LABELS[j]}
                  </button>
                ))}
              {s.chains.map((c) =>
                c.points.map((_, i) => (
                  <button
                    key={`${c.id}:${i}`}
                    type="button"
                    onClick={() => s.select({ kind: "cp", chain: c.id, i })}
                    className={`block w-full truncate py-0.5 pr-2 text-left hover:bg-ed-hover ${sel?.kind === "cp" && sel.chain === c.id && sel.i === i ? "bg-ed-accent text-white" : ""}`}
                    style={{ paddingLeft: 8 + Math.min(i, 4) * 8 }}
                  >
                    🦴 {c.name} · {i + 1}
                  </button>
                )),
              )}
              {s.own &&
                s.ownBoneList().map((b) => (
                  <button
                    key={`own:${b.name}`}
                    type="button"
                    onClick={() => s.select({ kind: "own", name: b.name })}
                    className={`flex w-full items-center gap-1 truncate px-2 py-0.5 text-left hover:bg-ed-hover ${sel?.kind === "own" && sel.name === b.name ? "bg-ed-accent text-white" : ""}`}
                  >
                    <span className="min-w-0 flex-1 truncate">{boneLabel(b.name)}</span>
                    {b.moved && <span className="shrink-0 text-[9px] text-ed-orange">ko&apos;chirilgan</span>}
                  </button>
                ))}
            </div>

            {point && sel && (
              <>
                <h3 className={head}>Tanlangan: {selName}</h3>
                <div className="grid grid-cols-3 gap-1">
                  {(["X", "Y", "Z"] as const).map((ax, k) => (
                    <label key={ax} className="flex items-center gap-1">
                      {ax}
                      <input
                        type="number"
                        step={0.01}
                        className={field}
                        value={+point[k].toFixed(3)}
                        onChange={(e) => s.setCoord(k as 0 | 1 | 2, parseFloat(e.target.value))}
                      />
                    </label>
                  ))}
                </div>
              </>
            )}

            {chain && (
              <>
                <h3 className={head}>Qo&apos;shilgan suyak</h3>
                <label className="flex items-center gap-1.5">
                  Nomi
                  <input
                    type="text"
                    className={field}
                    value={chain.name}
                    onChange={(e) => s.updateChain(chain.id, { name: e.target.value })}
                  />
                </label>
                <label className="flex items-center gap-1.5">
                  Turi
                  <select className={field} value={chain.kind} onChange={(e) => s.updateChain(chain.id, { kind: e.target.value as ChainKind })}>
                    {KINDS.map((k) => (
                      <option key={k} value={k}>
                        {CHAIN_KIND_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-1.5">
                  Otasi
                  <select
                    className={field}
                    value={chain.parent ?? ""}
                    onChange={(e) => s.updateChain(chain.id, { parent: e.target.value || null })}
                  >
                    <option value="">— eng yaqin suyak —</option>
                    {s.parentChoices(chain.id).map((p) => (
                      <option key={p.name} value={p.name}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-1.5" title="Suyak atrofidagi qancha joy unga ergashadi (model birligida, 0 = avtomatik)">
                  Ta&apos;sir radiusi
                  <input
                    type="number"
                    step={0.01}
                    min={0}
                    className={field}
                    value={+chain.radius.toFixed(3)}
                    onChange={(e) => s.updateChain(chain.id, { radius: Math.max(0, parseFloat(e.target.value) || 0) })}
                  />
                </label>
                {chain.kind !== "manual" && (
                  <>
                    <label className="flex items-center gap-1.5">
                      Kenglik°
                      <input type="range" min={0} max={90} value={chain.amplitude} className="flex-1" onChange={(e) => s.updateChain(chain.id, { amplitude: +e.target.value })} />
                      {chain.amplitude}
                    </label>
                    <label className="flex items-center gap-1.5">
                      Tezlik
                      <input type="range" min={0.1} max={6} step={0.1} value={chain.speed} className="flex-1" onChange={(e) => s.updateChain(chain.id, { speed: +e.target.value })} />
                      {chain.speed}
                    </label>
                  </>
                )}
                <label className="flex items-center gap-1.5">
                  Inersiya
                  <input type="range" min={0} max={2} step={0.1} value={chain.inertia} className="flex-1" onChange={(e) => s.updateChain(chain.id, { inertia: +e.target.value })} />
                  {chain.inertia}
                </label>
              </>
            )}

            <h3 className={head}>Asboblar</h3>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={s.symmetric} onChange={(e) => s.setOption({ symmetric: e.target.checked })} />
              X-ko&apos;zgu (chap ↔ o&apos;ng birga)
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={s.snapInside} onChange={(e) => s.setOption({ snapInside: e.target.checked })} />
              Ichiga yopishsin (qalinlik o&apos;rtasiga)
            </label>
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                className={btn}
                disabled={!sel}
                onClick={() => {
                  s.centerSelected();
                  refresh();
                }}
              >
                <Crosshair size={12} /> C Markazga
              </button>
              <button type="button" className={btn} onClick={() => s.undo()}>
                <Undo2 size={12} /> Ctrl+Z
              </button>
              {s.own && movedCount > 0 && (
                <button type="button" className={`${btn} col-span-2`} onClick={() => s.resetAllJoints()}>
                  <RotateCcw size={12} /> Barcha bo&apos;g&apos;imlarni tiklash ({movedCount})
                </button>
              )}
              {!s.own && (
                <>
                  <button type="button" className={btn} onClick={() => s.autoPlace()}>
                    <Wand2 size={12} /> Avto joylash
                  </button>
                  <button type="button" className={btn} onClick={() => s.mirrorLeftToRight()}>
                    <FlipHorizontal2 size={12} /> Chap → o&apos;ng
                  </button>
                </>
              )}
            </div>
          </>
        )}

        {s && mode === "weight" && (
          <>
            <h3 className={head}>Og&apos;irlik bo&apos;yash</h3>
            {!s.own && (
              <button type="button" className={btn} onClick={() => void s.recomputeWeights()}>
                <RefreshCw size={12} /> Avtomatik og&apos;irlik (Ctrl+P)
              </button>
            )}
            <div className="grid grid-cols-2 gap-1">
              <button type="button" className={`${btn} ${!s.brush.subtract ? on : ""}`} onClick={() => s.setOption({ subtract: false })}>
                ➕ Qo&apos;shish
              </button>
              <button type="button" className={`${btn} ${s.brush.subtract ? on : ""}`} onClick={() => s.setOption({ subtract: true })}>
                ➖ Ayirish
              </button>
            </div>
            <label className="flex items-center gap-1.5">
              Radius
              <input type="range" min={0.01} max={0.25} step={0.005} value={s.brush.radius} onChange={(e) => s.setOption({ radius: +e.target.value })} className="flex-1" />
            </label>
            <label className="flex items-center gap-1.5">
              Kuch
              <input type="range" min={0.05} max={1} step={0.05} value={s.brush.strength} onChange={(e) => s.setOption({ strength: +e.target.value })} className="flex-1" />
            </label>
            <button type="button" className={btn} onClick={() => s.clearPaint()} disabled={!s.strokes.length}>
              🧽 Bo&apos;yoqni tozalash ({s.strokes.length})
            </button>
            {!s.canPaint() && (
              <p className="leading-snug text-ed-muted">
                Cho&apos;tka tana suyaklari uchun. Qo&apos;shilgan suyakning ta&apos;siri Tahrirdagi «Ta&apos;sir radiusi» bilan o&apos;zgaradi.
              </p>
            )}
          </>
        )}

        {s && mode === "repair" && s.repair && <WeightRepairPanel session={s.repair} onSave={saveRepairs} onApplyAnyway={applyAnyway} />}

        {s && mode === "pose" && (
          <>
            <h3 className={head}>Suyakni o&apos;zgartirish</h3>
            <p className="leading-snug text-ed-muted">
              Tanlangan: <b className="text-ed-text">{s.labelOf(s.selBone)}</b>
            </p>
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                className={btn}
                disabled={!s.selBone}
                onClick={() => void s.editBone(s.selBone)}
                title="Tahrirga o'tib, shu suyakning bo'g'imini ko'chirish (joyi va uzunligi)"
              >
                <PenTool size={12} /> Joyini o&apos;zgartirish
              </button>
              <button
                type="button"
                className={`${btn} ${on}`}
                disabled={!s.selBone}
                onClick={() => void s.editBone(s.selBone, true)}
                title="Shu suyakdan yangi suyak chiqarish (Shift+A)"
              >
                <Plus size={12} /> Undan suyak qo&apos;shish
              </button>
              <button type="button" className={`${btn} col-span-2`} onClick={() => void s.editBone(null, true)} title="Tananing o'rtasidan yangi suyak">
                <Bone size={12} /> Yangi suyak (tana o&apos;rtasidan)
              </button>
            </div>
            <p className="leading-snug text-ed-muted">
              Yangi suyak uchi sichqonchaga ergashadi — joyiga qo&apos;yib chap tugmani bosing. Keyin <b>Tab</b> bilan pozaga qaytib, uni burib sinang.
            </p>

            <h3 className={head}>Sinash</h3>
            <div className="grid grid-cols-2 gap-1">
              <button type="button" className={`${btn} ${s.walk === "walk" ? on : ""}`} onClick={() => walk("walk")}>
                <Footprints size={12} /> Yurish
              </button>
              <button type="button" className={`${btn} ${s.walk === "run" ? on : ""}`} onClick={() => walk("run")}>
                <Zap size={12} /> Yugurish
              </button>
              <button type="button" className={`${btn} ${s.walk === "wave" ? on : ""}`} onClick={() => walk("wave")}>
                👋 Qo&apos;l silkitish
              </button>
              <button type="button" className={btn} onClick={() => walk(null)}>
                <RotateCcw size={12} /> Tiklash
              </button>
            </div>
          </>
        )}

        {s && (mode === "weight" || mode === "pose") && (
          <>
            <h3 className={head}>Suyaklar</h3>
            <div className="max-h-72 overflow-y-auto rounded bg-ed-field">
              {s.boneList().map((b) => (
                <button
                  key={b.name}
                  type="button"
                  onClick={() => s.selectBone(b.name)}
                  className={`block w-full truncate px-2 py-0.5 text-left hover:bg-ed-hover ${s.selBone === b.name ? "bg-ed-accent text-white" : ""}`}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </>
        )}

        <div className="mt-auto rounded bg-ed-field p-2 leading-snug text-ed-muted">
          {mode === "edit" ? (
            <>
              <b className="text-ed-text">Tahrir:</b> bo&apos;g&apos;imni bosib sudrang yoki <b>G</b>; <b>X/Y/Z</b> — o&apos;q bo&apos;ylab; <b>S</b> — qo&apos;shilgan
              suyak o&apos;lchami; <b>Shift+A</b> qo&apos;shish, <b>E</b> cho&apos;zish, <b>Ctrl+bosish</b> — shu joygacha, <b>X</b> o&apos;chirish,{" "}
              <b>Shift+M</b> simmetrik nusxa, <b>C</b> — model ichiga, <b>1/3/7</b> ko&apos;rinish, <b>Ctrl+Z</b>, <b>Tab</b> — poza. Bo&apos;sh joyni
              sudrash — aylantirish, o&apos;ng tugma — siljitish.
            </>
          ) : mode === "repair" ? (
            <>
              <b className="text-ed-text">Tuzatish:</b> og&apos;irliklar tekshiriladi va tuzatiladi (zanjir suyaklarisiz asosiy model). Har tuzatish —
              bitta «Orqaga» qadami. «Tuzatishlarni saqlash» ularni modelga yozadi; asl model fayli o&apos;zgarmaydi.
            </>
          ) : mode === "weight" ? (
            <>
              <b className="text-ed-text">Og&apos;irlik:</b> suyakni ro&apos;yxatdan yoki sahnada bosing — qizil = to&apos;liq ergashadi, ko&apos;k =
              ergashmaydi. Modelni bosib sudrash — bo&apos;yash (<b>Ctrl</b> — teskari).
            </>
          ) : (
            <>
              <b className="text-ed-text">Poza:</b> suyakni bosib sudrang yoki <b>R</b> — burish, <b>Alt+R</b> — tiklash. Yurishda qanot va dumlar ham
              harakatlanadi. Suyakni ko&apos;chirish yoki yangisini qo&apos;shish — yuqoridagi tugmalar.
            </>
          )}
        </div>
      </div>

      {/* status line */}
      <div className="border-t border-ed-border bg-ed-header px-3 py-1 text-[11px] text-ed-muted">
        {mode === "edit"
          ? `✏ Tahrir · ${s?.own ? `o'z skeleti · ${movedCount} ta bo'g'im ko'chirilgan · ` : ""}${s?.chains.length ?? 0} ta qo'shilgan suyak · tanlangan: ${selName}`
          : mode === "repair"
            ? `🔧 Tuzatish · ${s?.repair?.state.report ? `${s.repair.state.report.errorCount} xato, ${s.repair.state.report.warningCount} ogohlantirish` : "…"}`
            : mode === "weight"
            ? `🎨 Og'irlik · ${s?.labelOf(s.selBone) ?? "—"}`
            : `🕺 Poza · ${s?.labelOf(s.selBone) ?? "—"}`}
      </div>
    </div>
  );
}
