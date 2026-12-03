"use client";

import { TransformControls } from "@react-three/drei";
import { MathUtils, type Object3D } from "three";
import { useKeyHeld } from "@/hooks/useKeyHeld";
import { autoKeyIfEnabled } from "@/lib/editorActions";
import { useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";

interface TransformGizmoProps {
  id: string;
  object: Object3D;
}

/**
 * Move / rotate / scale gizmo for the selected object.
 * Three.js moves the mesh directly while dragging; each change is mirrored
 * into the scene store so the Properties panel stays live.
 * Hold Ctrl to snap (0.5 m, 15°, 0.1×).
 */
export function TransformGizmo({ id, object }: TransformGizmoProps) {
  const mode = useSelectionStore((s) => s.transformMode);
  const setTransforming = useSelectionStore((s) => s.setTransforming);
  const updateTransform = useSceneStore((s) => s.updateTransform);
  const snap = useKeyHeld("Control");

  return (
    <TransformControls
      object={object}
      mode={mode}
      size={0.9}
      translationSnap={snap ? 0.5 : null}
      rotationSnap={snap ? MathUtils.degToRad(15) : null}
      scaleSnap={snap ? 0.1 : null}
      onMouseDown={() => setTransforming(true)}
      // Clear the flag after the trailing click event, so finishing a drag
      // doesn't count as a click that changes the selection.
      onMouseUp={() => {
        autoKeyIfEnabled(id);
        setTimeout(() => setTransforming(false), 50);
      }}
      onObjectChange={() =>
        updateTransform(id, {
          position: object.position.toArray(),
          rotation: [object.rotation.x, object.rotation.y, object.rotation.z],
          scale: object.scale.toArray(),
        })
      }
    />
  );
}
