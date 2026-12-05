"use client";

import { useRef, useState } from "react";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import { paintAt } from "@/lib/brush";
import { useBrushStore } from "@/store/brushStore";
import type { Vec3 } from "@/types/scene";

/**
 * The plant brush in the viewport: a ring follows the mouse on the ground;
 * click to paint, hold and drag to paint a strip. Orbit stays on the right /
 * middle mouse buttons.
 */
export function BrushTool() {
  const active = useBrushStore((s) => s.active);
  const radius = useBrushStore((s) => s.radius);
  const get = useThree((s) => s.get);
  const [at, setAt] = useState<Vec3 | null>(null);
  const last = useRef<Vec3 | null>(null);
  const painting = useRef(false);
  if (!active) return null;

  const setOrbit = (enabled: boolean) => {
    const controls = get().controls as unknown as { enabled: boolean } | null;
    if (controls) controls.enabled = enabled;
  };
  const dab = (p: Vec3) => {
    const b = useBrushStore.getState();
    last.current = p;
    void paintAt(b.kind, p, b.count, b.radius, b.sizeJitter);
  };

  return (
    <group userData={{ editorOnly: true }}>
      <mesh
        rotation-x={-Math.PI / 2}
        onPointerMove={(e: ThreeEvent<PointerEvent>) => {
          const p: Vec3 = [e.point.x, 0, e.point.z];
          setAt(p);
          // Dragging: a new dab every brush radius.
          if (painting.current && last.current && Math.hypot(p[0] - last.current[0], p[2] - last.current[2]) > radius) dab(p);
        }}
        onPointerOut={() => setAt(null)}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          painting.current = true;
          setOrbit(false);
          dab([e.point.x, 0, e.point.z]);
          const up = () => {
            painting.current = false;
            setOrbit(true);
            window.removeEventListener("pointerup", up);
          };
          window.addEventListener("pointerup", up);
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <planeGeometry args={[400, 400]} />
        <meshBasicMaterial visible={false} />
      </mesh>
      {at && (
        <mesh position={[at[0], 0.03, at[2]]} rotation-x={-Math.PI / 2} renderOrder={999} raycast={() => null}>
          <ringGeometry args={[radius * 0.96, radius, 64]} />
          <meshBasicMaterial color="#9be22d" depthTest={false} transparent opacity={0.9} />
        </mesh>
      )}
    </group>
  );
}
