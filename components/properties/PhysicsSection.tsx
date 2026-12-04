"use client";

import { useState } from "react";
import { Atom, Eraser } from "lucide-react";
import { NumberField } from "@/components/ui/NumberField";
import { Checkbox, Section } from "@/components/ui/Section";
import { isPhysicsBaked } from "@/lib/animation";
import { bakePhysics, clearPhysicsBake, createPhysicsProps, DEFAULT_PHYSICS_WORLD } from "@/lib/physics/bake";
import { useSceneStore } from "@/store/sceneStore";
import type { PhysicsBodyType, PhysicsProps, SceneObject, Vec3 } from "@/types/scene";

const btn =
  "flex h-6 flex-1 items-center justify-center gap-1 rounded bg-ed-field px-1.5 text-[11px] text-ed-text hover:bg-ed-hover disabled:opacity-40";

const BODY_TYPES: { id: PhysicsBodyType | "none"; label: string; title: string }[] = [
  { id: "none", label: "Off", title: "Not simulated" },
  { id: "dynamic", label: "Dynamic", title: "Falls, collides and tumbles (baked into keyframes)" },
  { id: "static", label: "Static", title: "Fixed obstacle others hit" },
  { id: "kinematic", label: "Animated", title: "Keeps its own keys / path and pushes dynamic objects" },
];

/** Bake / clear buttons, shared by the object and the world sections. */
export function BakeButtons() {
  const [msg, setMsg] = useState("");
  const anyBaked = useSceneStore((s) => s.order.some((id) => s.objects[id] && isPhysicsBaked(s.objects[id])));
  const anyPhysics = useSceneStore((s) => s.order.some((id) => s.objects[id]?.physics));

  const bake = () => {
    const r = bakePhysics();
    setMsg(r.baked ? `Baked ${r.baked} object(s), ${r.frames} frames.` : "No dynamic objects to bake.");
  };

  return (
    <>
      <div className="flex gap-1.5">
        <button type="button" className={btn} disabled={!anyPhysics} onClick={bake} title="Simulate the timeline range and write keyframes">
          <Atom size={13} />
          {anyBaked ? "Re-bake" : "Bake physics"}
        </button>
        <button
          type="button"
          className={btn}
          disabled={!anyBaked}
          onClick={() => {
            clearPhysicsBake();
            setMsg("Bake cleared.");
          }}
          title="Remove baked keys; hand-made keys come back"
        >
          <Eraser size={13} />
          Clear bake
        </button>
      </div>
      {msg && <p className="text-[10px] text-ed-muted">{msg}</p>}
    </>
  );
}

/** Per-object physics (Chizma Sahna's cannon physics, baked to the timeline). */
export function PhysicsSection({ obj }: { obj: SceneObject }) {
  const setPhysics = useSceneStore((s) => s.setPhysics);
  const ph = obj.physics;
  const set = (patch: Partial<PhysicsProps>) => ph && setPhysics(obj.id, { ...ph, ...patch });
  const baked = isPhysicsBaked(obj);

  return (
    <Section title="Physics" defaultOpen={!!ph}>
      <div className="grid grid-cols-4 gap-1">
        {BODY_TYPES.map((t) => {
          const active = (ph?.body ?? "none") === t.id;
          return (
            <button
              key={t.id}
              type="button"
              title={t.title}
              onClick={() =>
                setPhysics(obj.id, t.id === "none" ? null : { ...(ph ?? createPhysicsProps()), body: t.id })
              }
              className={`h-6 rounded text-[10px] ${
                active ? "bg-ed-accent text-white" : "bg-ed-field text-ed-text hover:bg-ed-hover"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>
      {ph && (
        <>
          {ph.body === "dynamic" && (
            <NumberField label="Mass" labelWidthClass="w-24" value={ph.mass} min={0.01} step={0.1} precision={2} suffix=" kg" onChange={(mass) => set({ mass })} />
          )}
          <NumberField label="Friction" labelWidthClass="w-24" value={ph.friction} min={0} max={1} step={0.01} precision={2} onChange={(friction) => set({ friction })} />
          <NumberField label="Bounciness" labelWidthClass="w-24" value={ph.bounciness} min={0} max={1} step={0.01} precision={2} onChange={(bounciness) => set({ bounciness })} />
          {ph.body === "dynamic" && (
            <div className="flex items-center gap-1">
              <span className="w-24 shrink-0 text-[11px] text-ed-muted">Start speed</span>
              {[0, 1, 2].map((i) => (
                <NumberField
                  key={i}
                  label={"XYZ"[i]}
                  value={ph.velocity[i]}
                  step={0.1}
                  precision={1}
                  onChange={(v) => set({ velocity: ph.velocity.map((c, j) => (j === i ? v : c)) as Vec3 })}
                />
              ))}
            </div>
          )}
          <BakeButtons />
          <p className="text-[10px] leading-relaxed text-ed-muted">
            {baked
              ? "Motion comes from the bake. Change settings and Re-bake, or Clear bake to get your own keys back."
              : "Bake simulates the timeline range once and writes keyframes, so playback and video export match exactly."}
          </p>
        </>
      )}
    </Section>
  );
}

/** World-wide physics settings. */
export function PhysicsWorldSection() {
  const world = useSceneStore((s) => s.world);
  const updateWorld = useSceneStore((s) => s.updateWorld);
  const p = { ...DEFAULT_PHYSICS_WORLD, ...world.physics };
  const set = (patch: Partial<typeof p>) => updateWorld({ physics: { ...p, ...patch } });

  return (
    <Section title="Physics" defaultOpen={false}>
      <NumberField label="Gravity" labelWidthClass="w-24" value={p.gravity} min={0} max={50} step={0.01} precision={2} suffix=" m/s²" onChange={(gravity) => set({ gravity })} />
      <div className="grid grid-cols-3 gap-1">
        {[
          ["🌍 Earth", 9.82],
          ["🌙 Moon", 1.62],
          ["🚀 Zero", 0],
        ].map(([label, g]) => (
          <button key={label} type="button" onClick={() => set({ gravity: g as number })} className="h-6 rounded bg-ed-field text-[10px] text-ed-text hover:bg-ed-hover">
            {label}
          </button>
        ))}
      </div>
      <Checkbox label="Solid ground (y = 0)" checked={p.ground} onChange={(ground) => set({ ground })} />
      <BakeButtons />
    </Section>
  );
}
