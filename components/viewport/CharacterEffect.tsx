"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Vector2, type Object3D } from "three";
import { EffectRig } from "@/lib/effects/characterEffects";
import { registerEffectTicker, renderState } from "@/lib/render/renderClock";
import type { CharacterEffect as EffectKind } from "@/types/scene";

const _size = new Vector2();

/**
 * Runs a character effect (👻 ink, 💠 blue flame, 🤍 white flame) on a viewport object.
 * The rig lives in world space (particles trail behind a moving character), follows the
 * live clock in the viewport and frame time during a video export.
 */
export function CharacterEffect({ kind, target }: { kind: EffectKind; target: Object3D }) {
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);
  const rigRef = useRef<EffectRig | null>(null);

  useEffect(() => {
    const rig = new EffectRig(kind, target);
    scene.add(rig.group);
    rig.tick(0, gl.getDrawingBufferSize(_size).y); // swap the body materials right away
    rigRef.current = rig;
    let last: number | null = null;
    // Video export: step by the frame time instead of the wall clock.
    const unregister = registerEffectTicker((time) => {
      const dt = last === null || time < last ? 1 / 30 : time - last;
      last = time;
      rig.tick(dt, gl.getDrawingBufferSize(_size).y);
    });
    return () => {
      unregister();
      rigRef.current = null;
      rig.dispose();
    };
  }, [kind, target, scene, gl]);

  useFrame((state, delta) => {
    const rig = rigRef.current;
    if (!rig || renderState.offline) return;
    rig.tick(delta, state.gl.getDrawingBufferSize(_size).y);
    state.invalidate(); // the canvas renders on demand: keep frames coming while the effect runs
  });

  return null;
}
