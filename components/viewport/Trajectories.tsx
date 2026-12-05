"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { BackSide, Plane, Vector3, type Ray } from "three";
import { Line } from "@react-three/drei";
import { useShallow } from "zustand/react/shallow";
import { poseAt } from "@/lib/animation";
import { aimPointAt, lookRotation } from "@/lib/camera";
import { getPathCurve, simplifyStroke } from "@/lib/trajectory";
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

const toPoint = (x: number, z: number, y = 0): Vec3 => [+x.toFixed(2), +Math.max(0, y).toFixed(2), +z.toFixed(2)];

const AXIS_COLORS = { x: "#ff3653", y: "#8adb00", z: "#2c8fff" } as const;
const UP = new Vector3(0, 1, 0);
const hitPlane = new Plane();
const hit = new Vector3();

/**
 * Where a click puts a point, locked to an axis through `anchor` (Blender: G
 * then X / Y / Z). Free = on the horizontal plane at the anchor's height.
 * X / Z slide along that axis on the same plane; Y goes straight up or down
 * from the anchor (the point of the vertical line nearest to the mouse ray).
 */
function constrainedPoint(ray: Ray, anchor: Vec3, axis: "x" | "y" | "z" | null): Vec3 | null {
  const a = new Vector3(...anchor);
  if (axis === "y") {
    // Closest point between the vertical line through the anchor and the ray.
    const w = a.clone().sub(ray.origin);
    const b = UP.dot(ray.direction);
    const d = UP.dot(w), e = ray.direction.dot(w);
    const denom = 1 - b * b;
    if (denom < 1e-6) return null; // looking straight down the line
    const t = (b * e - d) / denom;
    return toPoint(a.x, a.z, a.y + t);
  }
  hitPlane.setFromNormalAndCoplanarPoint(UP, a);
  if (!ray.intersectPlane(hitPlane, hit)) return null;
  if (axis === "x") return toPoint(hit.x, a.z, a.y);
  if (axis === "z") return toPoint(a.x, hit.z, a.y);
  return toPoint(hit.x, hit.z, a.y);
}

/**
 * Path editing (Chizma Sahna style): click the ground to add a point after the
 * selected one, drag points to move them, Delete removes the selected point,
 * Enter/Esc finishes. X / Y / Z lock new points (and dragged ones) to an axis
 * through the selected point — Y lifts the path into the air.
 */
function PathDrawer({ objectId, color }: { objectId: string; color: string }) {
  const setDrawingPathFor = useEditorStore((s) => s.setDrawingPathFor);
  const axis = useEditorStore((s) => s.pathAxis);
  const points = useSceneStore((s) => s.objects[objectId]?.path?.points) ?? [];
  const get = useThree((s) => s.get);
  const [sel, setSel] = useState(-1);
  const dragging = useRef<Vec3 | null>(null);
  const justDragged = useRef(false);
  const stroke = useRef<Vec3[] | null>(null);

  const setOrbit = (enabled: boolean) => {
    const controls = get().controls as unknown as { enabled: boolean } | null;
    if (controls) controls.enabled = enabled;
  };
  // The point new points grow from (the selected one, else the last one).
  const anchorIndex = sel >= 0 && sel < points.length ? sel : points.length - 1;
  const anchor: Vec3 = points[anchorIndex] ?? [0, 0, 0];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, select")) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === "Enter" || e.code === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation(); // don't also deselect
        setDrawingPathFor(null);
      } else if (e.code === "KeyX" || e.code === "KeyY" || e.code === "KeyZ") {
        // Axis lock, like Blender's G → X / Y / Z (press again to free it).
        e.preventDefault();
        e.stopImmediatePropagation(); // X would delete the object
        const a = e.code === "KeyX" ? "x" : e.code === "KeyY" ? "y" : "z";
        const ed = useEditorStore.getState();
        ed.setPathAxis(ed.pathAxis === a ? null : a);
      } else if (e.code === "Backspace" || e.code === "Delete") {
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
      dragging.current = null;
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
    // The very first point always lands on the ground where clicked.
    const p = points.length ? constrainedPoint(e.ray, anchor, axis) : constrainedPoint(e.ray, [0, 0, 0], null);
    if (!p) return;
    editPath(objectId, (pts) => {
      const at = sel >= 0 ? sel + 1 : pts.length;
      setSel(at);
      return [...pts.slice(0, at), p, ...pts.slice(at)];
    });
  };

  // ----- freehand: hold the left button and draw -----
  const onGroundDown = (e: ThreeEvent<PointerEvent>) => {
    if (useEditorStore.getState().pathTool !== "freehand" || e.button !== 0) return;
    const p = constrainedPoint(e.ray, [0, 0, 0], null);
    if (!p) return;
    e.stopPropagation();
    stroke.current = [p];
    setOrbit(false);
    editPath(objectId, () => stroke.current ?? []);
  };

  const onGroundMove = (e: ThreeEvent<PointerEvent>) => {
    const s = stroke.current;
    if (s) {
      const p = constrainedPoint(e.ray, [0, 0, 0], null);
      if (!p) return;
      const last = s[s.length - 1];
      if (Math.hypot(p[0] - last[0], p[2] - last[2]) < 0.3) return;
      s.push(p);
      editPath(objectId, () => s.slice());
      return;
    }
    const start = dragging.current;
    if (!start || sel < 0) return;
    // A dragged point moves on its own height, or only along the locked axis.
    const p = constrainedPoint(e.ray, start, axis);
    if (p) editPath(objectId, (pts) => pts.map((q, i) => (i === sel ? p : q)));
  };

  return (
    <>
      {/* Catches clicks everywhere (also in the sky, for points raised along Y). */}
      <mesh onClick={onGroundClick} onPointerDown={onGroundDown} onPointerMove={onGroundMove} userData={{ editorOnly: true }}>
        <sphereGeometry args={[400, 16, 12]} />
        <meshBasicMaterial visible={false} side={BackSide} />
      </mesh>
      {axis && points.length > 0 && (
        // The locked axis through the point new points grow from (Blender's axis line).
        <Line
          points={
            axis === "y"
              ? [[anchor[0], 0, anchor[2]], [anchor[0], anchor[1] + 60, anchor[2]]]
              : axis === "x"
                ? [[anchor[0] - 60, anchor[1] + LIFT, anchor[2]], [anchor[0] + 60, anchor[1] + LIFT, anchor[2]]]
                : [[anchor[0], anchor[1] + LIFT, anchor[2] - 60], [anchor[0], anchor[1] + LIFT, anchor[2] + 60]]
          }
          color={AXIS_COLORS[axis]}
          lineWidth={1.5}
          depthTest={false}
          renderOrder={998}
          userData={{ editorOnly: true }}
        />
      )}
      {points.map((p, i) => (
        <group key={i}>
          {/* Raised points get a thin stem down to the ground, to read their height. */}
          {p[1] > 0.05 && (
            <Line points={[[p[0], 0, p[2]], [p[0], p[1], p[2]]]} color={color} lineWidth={1} dashed dashSize={0.1} gapSize={0.08} userData={{ editorOnly: true }} />
          )}
          <mesh
            position={[p[0], p[1] + 0.2, p[2]]}
            renderOrder={999}
            userData={{ editorOnly: true }}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.stopPropagation();
              setSel(i);
              dragging.current = p;
              setOrbit(false);
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <sphereGeometry args={[i === sel ? 0.16 : 0.12, 14, 10]} />
            {/* orange = selected, green = start */}
            <meshBasicMaterial color={i === sel ? "#ffa21a" : i === 0 ? "#2c8a57" : color} depthTest={false} />
          </mesh>
        </group>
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
    // One store update for the whole frame (not one per object): every panel
    // watching the scene re-renders once instead of once per moving object.
    const { objects, order, updateTransforms } = useSceneStore.getState();
    const patches: Record<string, NonNullable<ReturnType<typeof poseAt>>> = {};
    for (const id of order) {
      const obj: SceneObject | undefined = objects[id];
      if (!obj) continue;
      const pose = poseAt(obj, frame);
      if (pose) patches[id] = pose;
    }
    updateTransforms(patches);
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
