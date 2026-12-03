"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import { useShallow } from "zustand/react/shallow";
import { evaluateKeyframes } from "@/lib/animation";
import { aimPointAt, lookRotation } from "@/lib/camera";
import { getPathCurve, samplePath, simplifyStroke } from "@/lib/trajectory";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";
import type { SceneObject, Trajectory, Vec3 } from "@/types/scene";

export const PATH_COLORS = ["#ff5a5a", "#3d8bff", "#2fbf71", "#ffb020", "#b36bff", "#19c3c3", "#ff7ac6"];
const pathColor = (i: number) => PATH_COLORS[i % PATH_COLORS.length];
const LIFT = 0.04; // draw slightly above the ground to avoid z-fighting

/** One path: dashed curve, end ring and (while editing/selected) point handles. */
function PathLine({ path, color, showHandles }: { path: Trajectory; color: string; showHandles: boolean }) {
  const curve = getPathCurve(path);
  const points = useMemo<Vec3[]>(() => {
    if (!curve) return [];
    const n = Math.max(8, Math.ceil(curve.getLength() / 0.25));
    return curve.getSpacedPoints(n).map((p) => [p.x, p.y + LIFT, p.z]);
  }, [curve]);
  const end = path.points[path.points.length - 1];

  return (
    <group userData={{ editorOnly: true }}>
      {points.length > 1 && (
        <Line points={points} color={color} lineWidth={2} dashed dashSize={0.45} gapSize={0.25} depthTest={false} renderOrder={997} />
      )}
      {end && path.points.length > 1 && (
        <mesh position={[end[0], end[1] + LIFT, end[2]]} rotation-x={-Math.PI / 2} renderOrder={997}>
          <ringGeometry args={[0.25, 0.4, 24]} />
          <meshBasicMaterial color={color} depthTest={false} />
        </mesh>
      )}
      {showHandles &&
        path.points.map((p, i) => (
          <mesh key={i} position={[p[0], p[1] + 0.2, p[2]]} renderOrder={999}>
            <sphereGeometry args={[0.1, 12, 8]} />
            {/* green = start */}
            <meshBasicMaterial color={i === 0 ? "#2c8a57" : color} depthTest={false} />
          </mesh>
        ))}
    </group>
  );
}

function editPath(objectId: string, fn: (points: Vec3[]) => Vec3[]) {
  const obj = useSceneStore.getState().objects[objectId];
  if (obj?.path) useSceneStore.getState().setPath(objectId, { ...obj.path, points: fn(obj.path.points) });
}

const toPoint = (x: number, z: number): Vec3 => [+x.toFixed(2), 0, +z.toFixed(2)];

/**
 * Path editing (Chizma Sahna style): click the ground to add a point after the
 * selected one, drag points to move them, X/Delete removes the selected point,
 * Enter/Esc finishes.
 */
function PathDrawer({ objectId, color }: { objectId: string; color: string }) {
  const setDrawingPathFor = useEditorStore((s) => s.setDrawingPathFor);
  const points = useSceneStore((s) => s.objects[objectId]?.path?.points) ?? [];
  const get = useThree((s) => s.get);
  const [sel, setSel] = useState(-1);
  const dragging = useRef(false);
  const justDragged = useRef(false);
  const stroke = useRef<Vec3[] | null>(null);

  const setOrbit = (enabled: boolean) => {
    const controls = get().controls as unknown as { enabled: boolean } | null;
    if (controls) controls.enabled = enabled;
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, select")) return;
      if (e.code === "Enter" || e.code === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation(); // don't also deselect
        setDrawingPathFor(null);
      } else if (e.code === "Backspace" || e.code === "KeyX" || e.code === "Delete") {
        e.preventDefault();
        e.stopImmediatePropagation(); // don't delete the object
        editPath(objectId, (pts) => {
          const i = sel >= 0 && sel < pts.length ? sel : pts.length - 1;
          setSel(Math.min(i, pts.length - 2));
          return pts.filter((_, j) => j !== i);
        });
      }
    };
    const onUp = () => {
      const s = stroke.current;
      if (s) {
        // Finish the stroke: thin it to a few smooth control points and stop drawing.
        stroke.current = null;
        justDragged.current = true;
        setOrbit(true);
        editPath(objectId, () => simplifyStroke(s, 0.15));
        if (s.length > 1) setDrawingPathFor(null);
        return;
      }
      if (!dragging.current) return;
      dragging.current = false;
      justDragged.current = true;
      setOrbit(true);
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerup", onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [objectId, sel, setDrawingPathFor]);

  const onGroundClick = (e: ThreeEvent<MouseEvent>) => {
    if (justDragged.current) {
      justDragged.current = false;
      return;
    }
    if (e.delta > 2) return; // orbit drag
    e.stopPropagation();
    const p = toPoint(e.point.x, e.point.z);
    editPath(objectId, (pts) => {
      const at = sel >= 0 ? sel + 1 : pts.length;
      setSel(at);
      return [...pts.slice(0, at), p, ...pts.slice(at)];
    });
  };

  // ----- freehand: hold the left button and draw -----
  const onGroundDown = (e: ThreeEvent<PointerEvent>) => {
    if (useEditorStore.getState().pathTool !== "freehand" || e.button !== 0) return;
    e.stopPropagation();
    stroke.current = [toPoint(e.point.x, e.point.z)];
    setOrbit(false);
    editPath(objectId, () => stroke.current ?? []);
  };

  const onGroundMove = (e: ThreeEvent<PointerEvent>) => {
    const s = stroke.current;
    if (s) {
      const p = toPoint(e.point.x, e.point.z);
      const last = s[s.length - 1];
      if (Math.hypot(p[0] - last[0], p[2] - last[2]) < 0.3) return;
      s.push(p);
      editPath(objectId, () => s.slice());
      return;
    }
    if (!dragging.current || sel < 0) return;
    const p = toPoint(e.point.x, e.point.z);
    editPath(objectId, (pts) => pts.map((q, i) => (i === sel ? p : q)));
  };

  return (
    <>
      <mesh
        rotation-x={-Math.PI / 2}
        onClick={onGroundClick}
        onPointerDown={onGroundDown}
        onPointerMove={onGroundMove}
        userData={{ editorOnly: true }}
      >
        <planeGeometry args={[400, 400]} />
        <meshBasicMaterial visible={false} />
      </mesh>
      {points.map((p, i) => (
        <mesh
          key={i}
          position={[p[0], p[1] + 0.2, p[2]]}
          renderOrder={999}
          userData={{ editorOnly: true }}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            setSel(i);
            dragging.current = true;
            setOrbit(false);
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <sphereGeometry args={[i === sel ? 0.16 : 0.12, 14, 10]} />
          {/* orange = selected, green = start */}
          <meshBasicMaterial color={i === sel ? "#ffa21a" : i === 0 ? "#2c8a57" : color} depthTest={false} />
        </mesh>
      ))}
    </>
  );
}

/**
 * Applies animation whenever the timeline frame (or the animation data) changes:
 * keyframes first, then the trajectory on top (it drives X/Z and heading).
 */
function AnimationEvaluator() {
  const frame = useEditorStore((s) => s.currentFrame);
  const paths = useSceneStore(useShallow((s) => s.order.map((id) => s.objects[id]?.path)));
  const keys = useSceneStore(useShallow((s) => s.order.map((id) => s.objects[id]?.keyframes)));

  useEffect(() => {
    const { objects, order, updateTransform } = useSceneStore.getState();
    for (const id of order) {
      const obj: SceneObject | undefined = objects[id];
      if (!obj) continue;
      const k = obj.keyframes?.length ? evaluateKeyframes(obj.keyframes, frame) : null;
      const position: Vec3 = k ? [...k.position] : [...obj.position];
      const rotation: Vec3 = k ? [...k.rotation] : [...obj.rotation];
      const s = obj.path ? samplePath(obj.path, frame) : null;
      if (s && obj.path) {
        position[0] = s.x; // keep the (keyed) height
        position[2] = s.z;
        // Cameras look down -Z, everything else faces +Z.
        if (obj.path.faceDirection) rotation[1] = s.yaw + (obj.type === "camera" ? Math.PI : 0);
      }
      if (!k && !s) continue;
      updateTransform(id, { position, rotation, ...(k ? { scale: [...k.scale] as Vec3 } : {}) });
    }
  }, [frame, paths, keys]);

  return null;
}

const nearlySame = (a: Vec3, b: Vec3) => a.every((v, i) => Math.abs(v - b[i]) < 1e-5);

/**
 * Camera aim keys: after everything has moved for this frame, turn each
 * camera towards its look-at point. Also re-runs when the camera or its
 * target is moved by hand, so the aim stays locked on.
 */
function CameraAimEvaluator() {
  const frame = useEditorStore((s) => s.currentFrame);
  const objects = useSceneStore((s) => s.objects);

  useEffect(() => {
    const { updateTransform } = useSceneStore.getState();
    for (const obj of Object.values(objects)) {
      if (obj.type !== "camera" || !obj.aims.length) continue;
      const target = aimPointAt(obj, frame, objects);
      if (!target) continue;
      const rotation = lookRotation(obj.position, target);
      // Only write real changes, otherwise this effect would trigger itself forever.
      if (!nearlySame(rotation, obj.rotation)) updateTransform(obj.id, { rotation });
    }
  }, [frame, objects]);

  return null;
}

/** Advances the timeline in real time while playing (loops at the end). */
function PlaybackTicker() {
  const acc = useRef(0);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => invalidate(), [invalidate]);

  useFrame((state, delta) => {
    const ed = useEditorStore.getState();
    acc.current += Math.min(delta, 0.1) * ed.fps;
    if (acc.current >= 1) {
      const step = Math.floor(acc.current);
      acc.current -= step;
      const next = ed.currentFrame + step;
      ed.setFrame(next > ed.frameEnd ? ed.frameStart : next);
    }
    state.invalidate();
  });
  return null;
}

/** All trajectory visuals and behaviour in the viewport. */
export function Trajectories() {
  const drawingFor = useEditorStore((s) => s.drawingPathFor);
  const playing = useEditorStore((s) => s.playing);
  const selectedId = useSelectionStore((s) => s.selectedId);
  const withPaths = useSceneStore(
    useShallow((s) => s.order.filter((id) => s.objects[id]?.path).map((id) => s.objects[id] as SceneObject)),
  );

  return (
    <>
      {withPaths.map((obj, i) => (
        <PathLine
          key={obj.id}
          path={obj.path as Trajectory}
          color={pathColor(i)}
          showHandles={drawingFor !== obj.id && selectedId === obj.id}
        />
      ))}
      {drawingFor && (
        <PathDrawer
          key={drawingFor}
          objectId={drawingFor}
          color={pathColor(Math.max(0, withPaths.findIndex((o) => o.id === drawingFor)))}
        />
      )}
      <AnimationEvaluator />
      <CameraAimEvaluator />
      {playing && <PlaybackTicker />}
    </>
  );
}
