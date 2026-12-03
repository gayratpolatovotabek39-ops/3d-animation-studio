"use client";

import { memo, useEffect, useMemo, useState } from "react";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import { PerspectiveCamera, type Group } from "three";
import { getSceneCamera, registerCamera } from "@/lib/render/renderClock";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";
import type { CameraObject } from "@/types/scene";
import { TransformGizmo } from "./TransformGizmo";

const SELECTION_COLOR = "#f29d49";
const ASPECT = 16 / 9;

/** A camera object: the real THREE camera plus an editor-only body and view cone. */
export const SceneCamera = memo(function SceneCamera({ obj }: { obj: CameraObject }) {
  const selected = useSelectionStore((s) => s.selectedId === obj.id);
  const active = useSceneStore((s) => s.world.activeCamera === obj.id);
  const lookingThrough = useEditorStore((s) => s.lookThrough);
  const [group, setGroup] = useState<Group | null>(null);
  const camera = useMemo(() => new PerspectiveCamera(obj.fov, ASPECT, 0.1, 1000), []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => registerCamera(obj.id, camera), [obj.id, camera]);
  useEffect(() => {
    // Look the camera up through the registry: Three.js objects are mutated imperatively.
    const cam = getSceneCamera(obj.id);
    if (!cam) return;
    cam.fov = obj.fov;
    cam.updateProjectionMatrix();
  }, [obj.id, obj.fov, camera]);

  // View cone corners at 1.2 m, matching the lens.
  const cone = useMemo(() => {
    const d = 1.2, h = Math.tan((obj.fov * Math.PI) / 360) * d, w = h * ASPECT;
    const c: [number, number, number][] = [
      [-w, -h, -d],
      [w, -h, -d],
      [w, h, -d],
      [-w, h, -d],
    ];
    return [
      [0, 0, 0], c[0], c[1], [0, 0, 0], c[1], c[2], [0, 0, 0], c[2], c[3], [0, 0, 0], c[3], c[0],
      // little "up" triangle so you can tell which way is up
      [-w * 0.4, h * 1.1, -d], [0, h * 1.45, -d], [w * 0.4, h * 1.1, -d],
    ] as [number, number, number][];
  }, [obj.fov]);

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (!obj.visible) return;
    e.stopPropagation();
    const sel = useSelectionStore.getState();
    if (e.delta > 2 || sel.isTransforming) return;
    sel.select(obj.id);
  };

  const color = selected ? SELECTION_COLOR : active ? "#7fd1ff" : "#b8b8b8";

  return (
    <>
      <group ref={setGroup} name={obj.name} position={obj.position} rotation={obj.rotation} visible={obj.visible}>
        <primitive object={camera} />
        {/* Hidden while looking through this camera (its cone would fill the view). */}
        <group userData={{ editorOnly: true }} visible={!(lookingThrough && active)}>
          <mesh onClick={onClick} position={[0, 0, 0.18]}>
            <boxGeometry args={[0.28, 0.2, 0.36]} />
            <meshBasicMaterial color={color} wireframe />
          </mesh>
          <Line points={cone} color={color} lineWidth={1.2} onClick={onClick} />
        </group>
      </group>
      {selected && obj.visible && group && <TransformGizmo id={obj.id} object={group} />}
    </>
  );
});

/**
 * "Look through camera" (Numpad 0): the viewport shows exactly what the
 * active camera sees, including its path and aim animation.
 */
export function CameraView() {
  const lookThrough = useEditorStore((s) => s.lookThrough);
  const activeId = useSceneStore((s) => s.world.activeCamera);
  const set = useThree((s) => s.set);
  const get = useThree((s) => s.get);
  const size = useThree((s) => s.size);
  const objectCount = useSceneStore((s) => s.order.length); // re-check when cameras are added/removed

  useEffect(() => {
    const cam = lookThrough ? getSceneCamera(activeId) : null;
    if (!cam) return;
    const prev = get().camera;
    cam.aspect = size.width / size.height;
    cam.updateProjectionMatrix();
    set({ camera: cam });
    return () => {
      cam.aspect = ASPECT;
      cam.updateProjectionMatrix();
      set({ camera: prev });
    };
  }, [lookThrough, activeId, size.width, size.height, set, get, objectCount]);

  return null;
}
