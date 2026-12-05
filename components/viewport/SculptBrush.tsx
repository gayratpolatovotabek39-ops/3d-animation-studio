"use client";

import { useEffect, useRef } from "react";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import { DoubleSide, Quaternion, Vector3, type Mesh } from "three";
import { DEFAULT_DEFORM } from "@/lib/modeling/deform";
import { useSceneStore } from "@/store/sceneStore";
import { useSculptStore } from "@/store/sculptStore";
import type { SculptStamp, Vec3 } from "@/types/scene";

/** Most dabs one shape keeps (older strokes stay; this only stops runaway growth). */
const MAX_STAMPS = 4000;
const Z = new Vector3(0, 0, 1);

/** Add one brush dab to the shape at a point on its surface (shape's own space). */
function dab(objectId: string, p: Vec3, n: Vec3) {
  const { mode, radius, strength } = useSculptStore.getState();
  const obj = useSceneStore.getState().objects[objectId];
  if (obj?.type !== "mesh") return;
  const d = obj.deform ?? DEFAULT_DEFORM;
  const stamp: SculptStamp = { p, n, r: radius, a: mode === "flat" ? Math.min(1, strength * 8) : strength, mode };
  useSceneStore.getState().setDeform(objectId, { ...d, stamps: [...d.stamps, stamp].slice(-MAX_STAMPS) });
}

/**
 * Pointer handlers for a shape being sculpted, and the brush ring that
 * follows the cursor on its surface. Orbit stays on the right / middle mouse.
 */
export function useSculptHandlers(objectId: string, mesh: Mesh | null) {
  const active = useSculptStore((s) => s.objectId === objectId);
  const get = useThree((s) => s.get);
  const invalidate = useThree((s) => s.invalidate);
  const ring = useRef<Mesh>(null);
  const last = useRef<Vector3 | null>(null);
  const painting = useRef(false);

  useEffect(() => () => {
    painting.current = false;
  }, [active]);

  if (!active || !mesh) return { active, handlers: {}, cursor: null };

  const setOrbit = (enabled: boolean) => {
    const controls = get().controls as unknown as { enabled: boolean } | null;
    if (controls) controls.enabled = enabled;
  };
  const local = (e: ThreeEvent<PointerEvent>) => {
    if (!e.face) return null;
    const p = mesh.worldToLocal(e.point.clone());
    const n = e.face.normal.clone().normalize();
    return { p, n };
  };
  const moveRing = (p: Vector3, n: Vector3) => {
    const r = ring.current;
    if (!r) return;
    r.visible = true;
    r.position.copy(p).addScaledVector(n, 0.002);
    r.quaternion.copy(new Quaternion().setFromUnitVectors(Z, n));
    const rad = useSculptStore.getState().radius;
    r.scale.setScalar(rad);
    invalidate();
  };

  const handlers = {
    onPointerDown: (e: ThreeEvent<PointerEvent>) => {
      if (e.button !== 0) return;
      const hit = local(e);
      if (!hit) return;
      e.stopPropagation();
      painting.current = true;
      setOrbit(false);
      last.current = hit.p.clone();
      dab(objectId, hit.p.toArray() as Vec3, hit.n.toArray() as Vec3);
      const up = () => {
        painting.current = false;
        setOrbit(true);
        window.removeEventListener("pointerup", up);
      };
      window.addEventListener("pointerup", up);
    },
    onPointerMove: (e: ThreeEvent<PointerEvent>) => {
      const hit = local(e);
      if (!hit) return;
      e.stopPropagation();
      moveRing(hit.p, hit.n);
      // Dragging: a new dab every third of the brush radius.
      const step = useSculptStore.getState().radius * 0.33;
      if (painting.current && last.current && last.current.distanceTo(hit.p) > step) {
        last.current.copy(hit.p);
        dab(objectId, hit.p.toArray() as Vec3, hit.n.toArray() as Vec3);
      }
    },
    onPointerOut: () => {
      if (ring.current) ring.current.visible = false;
      invalidate();
    },
    // A sculpt click never selects another object.
    onClick: (e: ThreeEvent<MouseEvent>) => e.stopPropagation(),
  };

  const cursor = (
    <mesh ref={ring} visible={false} renderOrder={999} raycast={() => null} userData={{ editorOnly: true }}>
      <ringGeometry args={[0.94, 1, 48]} />
      <meshBasicMaterial color="#ffb347" depthTest={false} transparent opacity={0.95} side={DoubleSide} toneMapped={false} />
    </mesh>
  );
  return { active, handlers, cursor };
}
