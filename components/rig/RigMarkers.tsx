"use client";

import { useMemo, useState } from "react";
import { createPortal, useThree } from "@react-three/fiber";
import { Line, TransformControls } from "@react-three/drei";
import type { Group } from "three";
import { JOINTS, RIG_LINES, type JointId } from "@/lib/animation/autoRig";
import { useRigStore } from "@/store/rigStore";
import { useSelectionStore } from "@/store/selectionStore";
import type { Vec3 } from "@/types/scene";

const CENTRE = "#f5d76e";
const LEFT = "#7fd1ff";
const RIGHT = "#ff8a7a";
const colorOf = (id: JointId) =>
  id.endsWith("L") ? LEFT : id.endsWith("R") ? RIGHT : CENTRE;

/**
 * Joints of the bone setup, drawn through the model (always on top). Click a
 * dot to pick it and drag the arrows to move it. Lives inside the model's
 * scaled group, so positions are in the model file's own space.
 */
export function RigMarkers() {
  const joints = useRigStore((s) => s.joints);
  const selected = useRigStore((s) => s.selected);
  const select = useRigStore((s) => s.select);
  const setJoint = useRigStore((s) => s.setJoint);
  const [target, setTarget] = useState<Group | null>(null);
  const scene = useThree((s) => s.scene);

  const radius = useMemo(() => {
    if (!joints) return 0.02;
    return Math.max(joints.headTop[1] - joints.toeL[1], 1e-3) * 0.014;
  }, [joints]);
  if (!joints) return null;

  return (
    <group userData={{ editorOnly: true }}>
      {RIG_LINES.map(([a, b]) => (
        <Line
          key={`${a}-${b}`}
          points={[joints[a], joints[b]]}
          color="#ffffff"
          lineWidth={2}
          transparent
          opacity={0.75}
          depthTest={false}
          renderOrder={998}
        />
      ))}
      {JOINTS.map((id) => (
        <mesh
          key={id}
          position={joints[id]}
          renderOrder={999}
          onClick={(e) => {
            e.stopPropagation();
            if (!useSelectionStore.getState().isTransforming) select(id);
          }}
        >
          <sphereGeometry
            args={[selected === id ? radius * 1.5 : radius, 16, 12]}
          />
          <meshBasicMaterial
            color={selected === id ? "#ffffff" : colorOf(id)}
            depthTest={false}
            transparent
          />
        </mesh>
      ))}
      {selected && <group ref={setTarget} position={joints[selected]} />}
      {/* The gizmo lives at the scene root: inside the model's scaled group it would be tiny. */}
      {selected &&
        target &&
        createPortal(
          <TransformControls
            object={target}
            mode="translate"
            size={0.6}
            onMouseDown={() =>
              useSelectionStore.getState().setTransforming(true)
            }
            onMouseUp={() =>
              setTimeout(
                () => useSelectionStore.getState().setTransforming(false),
                50,
              )
            }
            onObjectChange={() =>
              setJoint(selected, target.position.toArray() as Vec3)
            }
          />,
          scene,
        )}
    </group>
  );
}
