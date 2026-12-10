"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal, useThree } from "@react-three/fiber";
import { Line, TransformControls } from "@react-three/drei";
import { DoubleSide, Raycaster, Vector3, type Group, type Intersection, type Material, type Mesh, type Object3D, type Side } from "three";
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
 * Put a joint in the middle of the body's thickness along the view ray (the
 * pair of surface hits around it), like dropping it inside the limb. The
 * model's meshes ignore clicks while rigging, so their own raycast is called.
 */
function centreJoint(marker: Group, camera: Object3D, local: Vec3): Vec3 | null {
  const model = marker.parent;
  if (!model) return null;
  const world = marker.localToWorld(new Vector3(...local));
  const from = camera.getWorldPosition(new Vector3());
  const dir = world.clone().sub(from);
  const dj = dir.length();
  if (dj < 1e-6) return null;
  dir.divideScalar(dj);
  const rc = new Raycaster(from, dir, 0, dj * 4);
  const hits: Intersection[] = [];
  model.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh || o.userData.editorOnly || marker === o || isInside(o, marker)) return;
    const mats = (Array.isArray(m.material) ? m.material : [m.material]) as Material[];
    const sides: Side[] = mats.map((x) => x.side);
    mats.forEach((x) => (x.side = DoubleSide));
    try {
      (Object.getPrototypeOf(m) as Mesh).raycast.call(m, rc, hits);
    } finally {
      mats.forEach((x, i) => (x.side = sides[i]));
    }
  });
  const d = hits.map((h) => h.distance).sort((a, b) => a - b).filter((x, i, a) => !i || x - a[i - 1] > 1e-5);
  if (d.length < 2) return null;
  let best: number | null = null, bd = Infinity;
  for (let i = 0; i + 1 < d.length; i += 2) {
    const inside = dj >= d[i] && dj <= d[i + 1];
    const score = inside ? -1 : Math.abs((d[i] + d[i + 1]) / 2 - dj);
    if (score < bd) {
      bd = score;
      best = (d[i] + d[i + 1]) / 2;
    }
    if (inside) break;
  }
  if (best === null) return null;
  return marker.worldToLocal(from.addScaledVector(dir, best)).toArray() as Vec3;
}
const isInside = (o: Object3D, parent: Object3D) => {
  for (let p = o.parent; p; p = p.parent) if (p === parent) return true;
  return false;
};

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
  const camera = useThree((s) => s.camera);
  const markerRef = useRef<Group>(null);

  // "Markazga" button and the drop after a drag: the joint goes inside the body.
  useEffect(() => {
    const centre = () => {
      const st = useRigStore.getState();
      if (!st.selected || !st.joints || !markerRef.current) return;
      const p = centreJoint(markerRef.current, camera, st.joints[st.selected]);
      if (p) st.setJoint(st.selected, p);
    };
    useRigStore.getState().setCenterFn(centre);
    return () => useRigStore.getState().setCenterFn(null);
  }, [camera]);

  const radius = useMemo(() => {
    if (!joints) return 0.02;
    return Math.max(joints.headTop[1] - joints.toeL[1], 1e-3) * 0.014;
  }, [joints]);
  if (!joints) return null;

  return (
    <group ref={markerRef} userData={{ editorOnly: true }}>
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
            onMouseUp={() => {
              if (useRigStore.getState().snapInside) useRigStore.getState().centerSelected?.();
              setTimeout(
                () => useSelectionStore.getState().setTransforming(false),
                50,
              );
            }}
            onObjectChange={() =>
              setJoint(selected, target.position.toArray() as Vec3)
            }
          />,
          scene,
        )}
    </group>
  );
}
