"use client";

import { useRef } from "react";
import { TransformControls } from "@react-three/drei";
import { createPortal, useThree, type RootState } from "@react-three/fiber";
import { MathUtils, type Object3D } from "three";
import { useKeyHeld } from "@/hooks/useKeyHeld";
import { autoKeyIfEnabled } from "@/lib/editorActions";
import { useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";
import type { Vec3 } from "@/types/scene";

/** The canvas's own state, also when called from inside a portal. */
export function rootState(s: RootState): RootState {
  while (s.previousRoot) s = s.previousRoot.getState();
  return s;
}

type Snapshot = { position: Vec3; rotation: Vec3; scale: Vec3 };

interface TransformGizmoProps {
  id: string;
  object: Object3D;
}

/**
 * Move / rotate / scale gizmo for the selected object.
 * Three.js moves the mesh directly while dragging; each change is mirrored
 * into the scene store so the Properties panel stays live.
 * Hold Ctrl to snap (0.5 m, 15°, 0.1×).
 * With several objects selected, the others follow the active one: the same
 * move offset, the same rotation added and the same scale factor.
 */
export function TransformGizmo({ id, object }: TransformGizmoProps) {
  const mode = useSelectionStore((s) => s.transformMode);
  const setTransforming = useSelectionStore((s) => s.setTransforming);
  const updateTransform = useSceneStore((s) => s.updateTransform);
  const snap = useKeyHeld("Control");
  // Inside an attach portal `scene` is the anchor group (and no orbit
  // controls are known there): take both from the real root.
  const scene = useThree((s) => rootState(s).scene);
  const controls = useThree((s) => rootState(s).controls);
  // Start transforms of every selected object, taken when the drag begins.
  const start = useRef<Map<string, Snapshot> | null>(null);

  const beginDrag = () => {
    setTransforming(true);
    const { objects } = useSceneStore.getState();
    const map = new Map<string, Snapshot>();
    for (const sid of useSelectionStore.getState().selectedIds) {
      const o = objects[sid];
      if (o) map.set(sid, { position: [...o.position], rotation: [...o.rotation], scale: [...o.scale] });
    }
    start.current = map.size > 1 ? map : null;
  };

  const onChange = () => {
    const position = object.position.toArray() as Vec3;
    const rotation: Vec3 = [object.rotation.x, object.rotation.y, object.rotation.z];
    const scale = object.scale.toArray() as Vec3;
    updateTransform(id, { position, rotation, scale });

    const map = start.current;
    const base = map?.get(id);
    if (!map || !base) return;
    for (const [sid, s] of map) {
      if (sid === id) continue;
      const patch: Partial<Snapshot> = {};
      if (mode === "translate") patch.position = s.position.map((v, i) => v + position[i] - base.position[i]) as Vec3;
      if (mode === "rotate") patch.rotation = s.rotation.map((v, i) => v + rotation[i] - base.rotation[i]) as Vec3;
      if (mode === "scale")
        patch.scale = s.scale.map((v, i) => (base.scale[i] ? (v * scale[i]) / base.scale[i] : v)) as Vec3;
      updateTransform(sid, patch);
    }
  };

  // The gizmo places itself in world space, so it lives at the scene root even
  // when its object hangs inside an attach anchor (else it is moved twice).
  return createPortal(
    <TransformControls
      object={object}
      mode={mode}
      size={0.9}
      translationSnap={snap ? 0.5 : null}
      rotationSnap={snap ? MathUtils.degToRad(15) : null}
      scaleSnap={snap ? 0.1 : null}
      onMouseDown={beginDrag}
      // Clear the flag after the trailing click event, so finishing a drag
      // doesn't count as a click that changes the selection.
      onMouseUp={() => {
        if (start.current) for (const sid of start.current.keys()) autoKeyIfEnabled(sid);
        else autoKeyIfEnabled(id);
        start.current = null;
        setTimeout(() => setTransforming(false), 50);
      }}
      onObjectChange={onChange}
    />,
    scene,
    // So dragging the gizmo pauses orbiting, as it does outside an anchor.
    { controls },
  );
}
