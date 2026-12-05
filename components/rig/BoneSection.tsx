"use client";

import { useState } from "react";
import { Bone, Check, Download, FlipHorizontal2, Move3d, Pencil, Play, Plus, RotateCcw, Save, Trash2, Undo2, X } from "lucide-react";
import { NumberField } from "@/components/ui/NumberField";
import { Checkbox, Section } from "@/components/ui/Section";
import {
  builtChains,
  CHAIN_KIND_LABELS,
  chainBoneCount,
  chainBoneName,
  chainJointNames,
  chainLength,
  newChain,
} from "@/lib/animation/boneChains";
import { boneKeyFrames, deleteBoneKeys, pruneBoneKeys, saveHostChains, setBoneKey } from "@/lib/animation/boneKeys";
import { useChainStore } from "@/store/chainStore";
import { useEditorStore } from "@/store/editorStore";
import { useRigStore } from "@/store/rigStore";
import { useSceneStore } from "@/store/sceneStore";
import { useHostChains } from "./BoneOverlay";
import { useBodyJoints } from "@/lib/animation/bodyPose";
import type { BoneChain, ChainKind, SceneObject } from "@/types/scene";

const btn =
  "flex h-6 flex-1 items-center justify-center gap-1 rounded bg-ed-field px-1.5 text-[11px] text-ed-text hover:bg-ed-hover disabled:opacity-50";
const accent = `${btn} bg-ed-accent text-white hover:bg-ed-accent/80`;
const icon = "rounded p-1 text-ed-muted hover:bg-ed-hover";
const select = "h-6 min-w-0 flex-1 rounded bg-ed-field px-1.5 text-[11px] text-ed-text outline-none";
const hint = "text-[10px] leading-snug text-ed-muted";
const MODEL_KINDS: ChainKind[] = ["manual", "wing", "tail", "free"];

/** "Suyak 1 · 2-bo'g'im" for a bone name. */
function boneLabel(chains: BoneChain[], name: string) {
  for (const c of chains)
    for (let i = 0; i < chainBoneCount(c); i++) if (chainBoneName(c.id, i) === name) return `${c.name} · ${i + 1}-bo'g'in`;
  return name;
}

/**
 * When a new chain starts at a joint of another chain, it hangs on that bone
 * (an arm grows out of a spine), so turning the spine carries the arm along.
 */
function parentFor(chain: BoneChain, others: BoneChain[]): string | null {
  const [p0, p1] = chain.points;
  if (!p0 || !p1) return null;
  const reach = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]) * 0.35;
  let best: string | null = null, bestD = reach;
  for (const c of builtChains(others)) {
    if (c.id === chain.id) continue;
    // Any joint of it: its bones, or its tip (which then belongs to its last bone).
    c.points.forEach((p, i) => {
      const d = Math.hypot(p[0] - p0[0], p[1] - p0[1], p[2] - p0[2]);
      if (d < bestD) {
        bestD = d;
        best = chainBoneName(c.id, Math.min(i, chainBoneCount(c) - 1));
      }
    });
  }
  return best;
}

/**
 * 🦴 Bones by hand, on any object (a model or a basic shape):
 * 1. click joints one after another on the object (each is saved at once);
 * 2. move the joints until they sit right;
 * 3. turn the bones at frames on the timeline: every turn is keyed and saved;
 * 4. keep the animation under a name and load it again later.
 */
export function BoneSection({ obj }: { obj: SceneObject }) {
  const isModel = obj.type === "model";
  const chains = useHostChains(obj);
  const built = builtChains(chains);
  const mode = useChainStore((s) => (s.objectId === obj.id ? s.mode : null));
  const draft = useChainStore((s) => (s.objectId === obj.id ? s.draft : null));
  const inside = useChainStore((s) => s.inside);
  const bone = useChainStore((s) => (s.objectId === obj.id ? s.bone : null));
  const joint = useChainStore((s) => (s.objectId === obj.id ? s.joint : null));
  const frame = useEditorStore((s) => s.currentFrame);
  const [animName, setAnimName] = useState("");
  const keyFrames = boneKeyFrames(obj);
  const chainBones = built.flatMap((c) => chainJointNames(c).filter((n) => !n.endsWith("_tip")));
  // 🧍 A character's own skeleton (head, arms, legs…) can be posed too.
  const body = useBodyJoints(obj.id);
  const boneNames = [...body.map((b) => b.name), ...chainBones];
  const ik = useChainStore((s) => s.ik);
  const label = (n: string) => body.find((b) => b.name === n)?.label ?? boneLabel(chains, n);

  // Leaving the object (deleted, another one selected) ends drawing / posing: ModeSwitcher does it,
  // so switching the properties tab keeps the viewport in Pose Mode (like Blender).

  const save = (next: BoneChain[]) => saveHostChains(obj.id, next);
  const patch = (id: string, p: Partial<BoneChain>) => save(chains.map((c) => (c.id === id ? { ...c, ...p } : c)));

  const startDraw = (kind: ChainKind, from?: BoneChain) => {
    useRigStore.getState().stop(); // one editing mode at a time
    useChainStore.getState().start(obj.id, from ?? newChain(kind, chains.length + 1));
  };
  const finish = () => {
    const d = useChainStore.getState().draft;
    if (d && d.points.length > 1 && !d.parent) {
      const parent = parentFor(d, chains);
      if (parent) useChainStore.setState({ draft: { ...d, parent } });
    }
    useChainStore.getState().finish();
  };
  const remove = (c: BoneChain) => {
    const mineBones = chainJointNames(c);
    const next = chains
      .filter((x) => x.id !== c.id)
      // Chains that hung on it now hang on nothing (or the nearest body bone).
      .map((x) => (x.parent && mineBones.includes(x.parent) ? { ...x, parent: null } : x));
    save(next);
    pruneBoneKeys(obj.id, builtChains(next).flatMap(chainJointNames));
    if (useChainStore.getState().draft?.id === c.id) useChainStore.getState().stop();
  };
  /** The same chain on the other side (second arm, wing, ear). */
  const mirror = (c: BoneChain) =>
    save([
      ...chains,
      {
        ...c,
        id: crypto.randomUUID().slice(0, 6),
        name: `${c.name} (ko'zgu)`,
        parent: null,
        points: c.points.map(([x, y, z]) => [-x, y, z]),
      },
    ]);

  /** Every bone back to rest at this frame (keyed, so the pose holds from here). */
  const restHere = () => {
    // Body bones only when they were posed (their rest is the animation itself).
    for (const name of boneNames) if (chainBones.includes(name) || obj.boneKeys?.[name]?.length) setBoneKey(obj.id, name, frame, [0, 0, 0]);
  };
  const saveAnim = () => {
    if (!obj.boneKeys || !Object.keys(obj.boneKeys).length) return;
    const name = animName.trim() || `Animatsiya ${(obj.boneAnims?.length ?? 0) + 1}`;
    const anims = obj.boneAnims ?? [];
    const same = anims.find((a) => a.name === name);
    const entry = { id: same?.id ?? crypto.randomUUID().slice(0, 8), name, keys: obj.boneKeys };
    useSceneStore.getState().setBones(obj.id, { boneAnims: same ? anims.map((a) => (a.id === same.id ? entry : a)) : [...anims, entry] });
    setAnimName("");
  };

  const unfinished = chains.filter((c) => c.editing && draft?.id !== c.id);

  return (
    <Section title="🦴 Suyaklar va animatsiya" defaultOpen>
      {mode === "draw" && draft ? (
        <div className="flex flex-col gap-1.5">
          <p className={hint}>
            Obyekt ustiga ketma-ket bosing: birinchi nuqta — ildiz (yashil), keyingilari — bo&apos;g&apos;inlar, oxirgisi —
            uchi. Har bir nuqta darhol saqlanadi. Boshqa suyak bo&apos;g&apos;inidan boshlasangiz, unga ulanadi. Nuqtalar:{" "}
            <b className="text-ed-text">{draft.points.length}</b>
          </p>
          <Checkbox
            label="Obyekt ichiga joylash (sirtiga emas)"
            checked={inside}
            onChange={(v) => useChainStore.getState().setInside(v)}
          />
          <button type="button" className={btn} disabled={!draft.points.length} onClick={() => useChainStore.getState().undoPoint()}>
            <Undo2 size={12} /> Oxirgi nuqtani o&apos;chirish
          </button>
          <button type="button" className={accent} onClick={finish}>
            <Check size={12} /> {draft.points.length > 1 ? "Tayyor — suyak qilish" : "Chiqish"}
          </button>
        </div>
      ) : mode === "edit" ? (
        <div className="flex flex-col gap-1.5">
          <p className={hint}>
            Bo&apos;g&apos;in nuqtasini bosing va strelkalar bilan suring. Qo&apos;yib yuborganingizda saqlanadi.
            {joint ? "" : " (Hali nuqta tanlanmagan.)"}
          </p>
          <button type="button" className={accent} onClick={() => useChainStore.getState().stop()}>
            <Check size={12} /> Tayyor
          </button>
        </div>
      ) : mode === "pose" ? (
        <div className="flex flex-col gap-1.5">
          <p className={hint}>
            Suyakni tanlang (nuqtasini bosing yoki ro&apos;yxatdan) va halqalar bilan buring — burilish{" "}
            <b className="text-ed-text">{frame}</b>-kadrga kalit bo&apos;lib avtomatik saqlanadi. Boshqa kadrga o&apos;tib yana
            buring: oradagi harakat silliq to&apos;ldiriladi.
          </p>
          <select
            aria-label="Suyak"
            className={select}
            value={bone ?? ""}
            onChange={(e) => useChainStore.getState().pickBone(e.target.value || null)}
          >
            <option value="">— suyakni tanlang —</option>
            {boneNames.map((n) => (
              <option key={n} value={n}>
                {label(n)}
              </option>
            ))}
          </select>
          {body.length > 0 && (
            <>
              <Checkbox label="IK: qo'l / oyoqni tortsangiz, tirsak / tizza o'zi bukiladi" checked={ik} onChange={(v) => useChainStore.getState().setIk(v)} />
              <p className={hint}>
                Ko&apos;k nuqtalar — personaj skeleti (bosh, bo&apos;yin, qo&apos;l, oyoq). Kaft yoki oyoq panjasini tanlab, strelkalar
                bilan torting (IK). Qolganlari halqalar bilan buriladi. Asosiy animatsiya ustiga qo&apos;shiladi.
              </p>
            </>
          )}
          <div className="flex gap-1.5">
            <button type="button" className={btn} onClick={restHere} title="Shu kadrda hamma suyakni dam holatiga qaytarish (kalit)">
              <RotateCcw size={12} /> Dam holati
            </button>
            <button
              type="button"
              className={btn}
              disabled={!keyFrames.includes(frame)}
              onClick={() => deleteBoneKeys(obj.id, frame, bone ?? undefined)}
              title={bone ? "Tanlangan suyakning shu kadrdagi kalitini o'chirish" : "Shu kadrdagi barcha kalitlarni o'chirish"}
            >
              <Trash2 size={12} /> Kalitni o&apos;chirish
            </button>
          </div>
          <button type="button" className={accent} onClick={() => useChainStore.getState().stop()}>
            <Check size={12} /> Tayyor
          </button>
        </div>
      ) : (
        <>
          <p className={hint}>
            Istalgan obyektga suyak qo&apos;ying: bo&apos;g&apos;inlarni ketma-ket bosib chizing, keyin kadrlarda burib harakat
            animatsiyasini yarating. Hammasi avtomatik saqlanadi.
          </p>
          <div className={`grid gap-1 ${isModel ? "grid-cols-2" : "grid-cols-1"}`}>
            {(isModel ? MODEL_KINDS : (["manual"] as ChainKind[])).map((k) => (
              <button key={k} type="button" className={btn} title={CHAIN_KIND_LABELS[k]} onClick={() => startDraw(k)}>
                <Plus size={11} />
                {k === "manual" ? "Suyak chizish" : k === "wing" ? "Qanot" : k === "tail" ? "Dum" : "Erkin"}
              </button>
            ))}
          </div>
          {body.length > 0 && (
            <button
              type="button"
              className={accent}
              title="Blender: Pose Mode — bosh, qo'l, oyoqlarni kadrlarda burish (Tab)"
              onClick={() => useChainStore.getState().setMode(obj.id, "pose")}
            >
              <Play size={12} /> 🧍 Poza: bosh, qo&apos;l, oyoqni harakatlantirish
            </button>
          )}
          {built.length > 0 && (
            <div className="flex gap-1.5">
              <button type="button" className={btn} onClick={() => useChainStore.getState().setMode(obj.id, "edit")}>
                <Move3d size={12} /> Joyini tahrirlash
              </button>
              <button type="button" className={accent} onClick={() => useChainStore.getState().setMode(obj.id, "pose")}>
                <Play size={12} /> Animatsiya qilish
              </button>
            </div>
          )}
        </>
      )}

      {unfinished.map((c) => (
        <div key={c.id} className="flex items-center gap-1 rounded border border-dashed border-ed-border p-1.5">
          <span className="min-w-0 flex-1 truncate text-[11px] text-ed-text">
            {c.name} · {c.points.length} nuqta (tugallanmagan)
          </span>
          <button type="button" className={btn} onClick={() => startDraw(c.kind, c)}>
            <Pencil size={11} /> Davom ettirish
          </button>
          <button type="button" title="O'chirish" className={`${icon} hover:text-red-300`} onClick={() => remove(c)}>
            <Trash2 size={11} />
          </button>
        </div>
      ))}

      {built.map((c) => (
        <div key={c.id} className="flex flex-col gap-1 rounded border border-ed-border/60 p-1.5">
          <div className="flex items-center gap-1">
            <Bone size={11} className="text-ed-muted" />
            <span className="min-w-0 flex-1 truncate text-[11px] text-ed-text" title={c.parent ? `Ulangan: ${boneLabel(chains, c.parent)}` : undefined}>
              {c.name} · {chainBoneCount(c)} suyak{c.parent ? " ↳" : ""}
            </span>
            <button type="button" title="Davom ettirish (nuqta qo'shish)" className={icon} onClick={() => startDraw(c.kind, c)}>
              <Plus size={11} />
            </button>
            <button type="button" title="Qayta chizish" className={icon} onClick={() => startDraw(c.kind, { ...c, points: [] })}>
              <Pencil size={11} />
            </button>
            <button type="button" title="Ko'zgu nusxa (ikkinchi qo'l / qanot)" className={icon} onClick={() => mirror(c)}>
              <FlipHorizontal2 size={11} />
            </button>
            <button type="button" title="O'chirish" className={`${icon} hover:bg-red-500/20 hover:text-red-300`} onClick={() => remove(c)}>
              <Trash2 size={11} />
            </button>
          </div>
          {isModel && (
            <select aria-label="Harakat turi" className={select} value={c.kind} onChange={(e) => patch(c.id, { kind: e.target.value as ChainKind })}>
              {MODEL_KINDS.map((k) => (
                <option key={k} value={k}>
                  {CHAIN_KIND_LABELS[k]}
                </option>
              ))}
            </select>
          )}
          {isModel && c.kind !== "manual" && (
            <>
              <NumberField label="Kuchi" labelWidthClass="w-16" value={c.amplitude} step={0.5} precision={0} min={0} max={90} suffix="°" onChange={(amplitude) => patch(c.id, { amplitude: Math.max(0, amplitude) })} />
              <NumberField label="Tezligi" labelWidthClass="w-16" value={c.speed} step={0.02} precision={2} min={0} max={6} suffix="/s" onChange={(speed) => patch(c.id, { speed: Math.max(0, speed) })} />
              <NumberField label="Silkinish" labelWidthClass="w-16" value={c.inertia} step={0.02} precision={2} min={0} max={2} onChange={(inertia) => patch(c.id, { inertia: Math.max(0, inertia) })} />
              <Checkbox label="Harakatga moslash (yurganda kuchliroq)" checked={c.matchMotion} onChange={(matchMotion) => patch(c.id, { matchMotion })} />
            </>
          )}
          <NumberField
            label="Qamrovi"
            labelWidthClass="w-16"
            value={c.radius > 0 ? c.radius : isModel ? chainLength(c.points) * 0.2 : 0}
            step={Math.max(chainLength(c.points) * 0.005, 1e-3)}
            precision={3}
            onChange={(radius) => patch(c.id, { radius: Math.max(0, radius) })}
          />
          {!isModel && c.radius <= 0 && <p className={hint}>0 = butun shakl eng yaqin suyakka ergashadi.</p>}
        </div>
      ))}

      {keyFrames.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="text-[10px] text-ed-muted">Kalit kadrlar (bosib o&apos;ting):</span>
          <div className="flex flex-wrap gap-1">
            {keyFrames.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => useEditorStore.getState().setFrame(f)}
                className={`rounded px-1.5 text-[10px] ${f === frame ? "bg-ed-orange text-black" : "bg-ed-field text-ed-text hover:bg-ed-hover"}`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>
      )}

      {(keyFrames.length > 0 || (obj.boneAnims?.length ?? 0) > 0) && (
        <div className="flex flex-col gap-1 rounded border border-ed-border/60 p-1.5">
          <span className="text-[10px] font-semibold text-ed-text">💾 Saqlangan animatsiyalar</span>
          <div className="flex gap-1">
            <input
              aria-label="Animatsiya nomi"
              placeholder="Nomi (masalan: Qo'l silkitish)"
              value={animName}
              onChange={(e) => setAnimName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && saveAnim()}
              className="h-6 min-w-0 flex-1 rounded bg-ed-field px-1.5 text-[11px] text-ed-text outline-none"
            />
            <button type="button" className={`${btn} flex-none`} disabled={!keyFrames.length} onClick={saveAnim} title="Hozirgi suyak animatsiyasini saqlash">
              <Save size={12} /> Saqlash
            </button>
          </div>
          {(obj.boneAnims ?? []).map((a) => (
            <div key={a.id} className="flex items-center gap-1">
              <span className="min-w-0 flex-1 truncate text-[11px] text-ed-text">
                {a.name} · {new Set(Object.values(a.keys).flatMap((k) => k.map((x) => x.frame))).size} kalit
              </span>
              <button
                type="button"
                title="Yuklash (hozirgi kalitlar o'rniga)"
                className={icon}
                onClick={() => useSceneStore.getState().setBones(obj.id, { boneKeys: a.keys })}
              >
                <Download size={11} />
              </button>
              <button
                type="button"
                title="O'chirish"
                className={`${icon} hover:text-red-300`}
                onClick={() => useSceneStore.getState().setBones(obj.id, { boneAnims: (obj.boneAnims ?? []).filter((x) => x.id !== a.id) })}
              >
                <X size={11} />
              </button>
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}
