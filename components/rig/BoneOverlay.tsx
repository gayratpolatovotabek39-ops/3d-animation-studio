"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Line, TransformControls } from "@react-three/drei";
import { BufferAttribute, Vector3, type Group, type LineSegments, type Mesh, type Object3D } from "three";

const tmp = new Vector3();
import { builtChains, chainJointNames, chainsKey } from "@/lib/animation/boneChains";
import { registerBonePicker } from "@/lib/animation/bonePick";
import { boneOffset, saveHostChains, setBoneKey } from "@/lib/animation/boneKeys";
import { bodyJoints, isIkEnd, solveTwoBoneIk } from "@/lib/animation/bodyPose";
import { useAssetStore } from "@/store/assetStore";
import { useChainStore } from "@/store/chainStore";
import { useEditorStore } from "@/store/editorStore";
import { useSelectionStore } from "@/store/selectionStore";
import { rootState } from "@/components/viewport/TransformGizmo";
import type { BoneChain, SceneObject, Vec3 } from "@/types/scene";

const JOINT = "#f5d76e";
const ROOT = "#2c8a57";
/** The character's own skeleton (Pose mode). */
const BODY = "#4ea2ff";
const PICKED = "#ffffff";
const NO_CHAINS: BoneChain[] = [];
/** Pixels around a joint that still count as clicking it. */
const PICK_PX = 16;

/** The object's hand-placed chains, live: a model's from its asset, a shape's from itself. */
export function useHostChains(obj: SceneObject): BoneChain[] {
  const fromAsset = useAssetStore((s) => (obj.type === "model" ? s.models[obj.modelId]?.boneChains : undefined));
  return (obj.type === "model" ? fromAsset : obj.boneChains) ?? NO_CHAINS;
}

const dragging = (on: boolean) =>
  on
    ? useSelectionStore.getState().setTransforming(true)
    : setTimeout(() => useSelectionStore.getState().setTransforming(false), 50);

/**
 * 🦴 Hand-placed bones drawn through the object (always on top): the chain
 * being drawn, and the finished bones as they are posed right now. In edit
 * mode a joint can be dragged; in pose mode a bone can be turned, which keys
 * it at the current frame. Every change is saved at once.
 *
 * `space` is where the joints are stored (a model's file space, a shape's
 * own space); the bones are found by name under it.
 */
export function BoneOverlay({ obj, space, size }: { obj: SceneObject; space: Object3D; size: number }) {
  const mine = useChainStore((s) => s.objectId === obj.id);
  const mode = useChainStore((s) => (s.objectId === obj.id ? s.mode : null));
  const draft = useChainStore((s) => (s.objectId === obj.id ? s.draft : null));
  const joint = useChainStore((s) => (s.objectId === obj.id ? s.joint : null));
  const bone = useChainStore((s) => (s.objectId === obj.id ? s.bone : null));
  const chains = useHostChains(obj);
  const built = useMemo(() => builtChains(chains), [chains]);
  const key = chainsKey(chains);
  const scene = useThree((s) => rootState(s).scene);
  const controls = useThree((s) => rootState(s).controls);
  const camera = useThree((s) => s.camera);
  const viewport = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const r = size * 0.022;
  const ik = useChainStore((s) => s.ik);
  // 🧍 In Pose mode a character also shows its own skeleton: head, arms, legs…
  const body = useMemo(() => (obj.type === "model" && mode === "pose" ? bodyJoints(space) : []), [obj.type, mode, space]);

  // Joints of the finished chains: their bones (and tips) under the object; then the body's.
  const joints = useMemo(() => {
    void key;
    return [
      ...built.flatMap((c) => chainJointNames(c).map((name, i) => ({ chainId: c.id, index: i, name, rest: c.points[i] }))),
      ...body.map((b, i) => ({ chainId: "body", index: i, name: b.name, rest: [0, 0, 0] as Vec3 })),
    ];
  }, [built, key, body]);
  // The bones are found under the object by name (they may be added after this renders, or rebuilt).
  const found = useRef(new Map<string, Object3D>());
  const boneOf = useCallback((name: string): Object3D | null => {
    const cached = found.current.get(name);
    if (cached) {
      let o: Object3D | null = cached;
      while (o && o !== space) o = o.parent;
      if (o) return cached;
    }
    const fresh = space.getObjectByName(name) ?? null;
    if (fresh) found.current.set(name, fresh);
    else found.current.delete(name);
    return fresh;
  }, [space]);
  const segments = useMemo(() => {
    const list: [number, number][] = [];
    joints.forEach((j, i) => {
      if (j.chainId === "body") {
        // Body bones join their parent bone.
        const parent = body[j.index]?.parent;
        const k = parent ? joints.findIndex((x) => x.chainId === "body" && x.name === parent) : -1;
        if (k >= 0) list.push([k, i]);
      } else if (i > 0 && joints[i - 1].chainId === j.chainId) list.push([i - 1, i]);
    });
    return list;
  }, [joints, body]);

  // A dragged joint shows where it goes until the bones are rebuilt there.
  const [dragged, setPreview] = useState<{ chainId: string; index: number; p: Vec3; key: string } | null>(null);
  const preview = dragged?.key === key ? dragged : null;

  // Markers follow the posed bones every frame.
  const dots = useRef<(Mesh | null)[]>([]);
  const lineRef = useRef<LineSegments | null>(null);
  const where = (i: number, out: Vector3) => {
    const j = joints[i];
    if (preview && preview.chainId === j.chainId && preview.index === j.index) return out.set(...preview.p);
    const o = boneOf(j.name);
    // No bones yet: where the joint was placed.
    if (!o) return out.set(...j.rest);
    return space.worldToLocal(o.getWorldPosition(out));
  };
  useFrame(() => {
    joints.forEach((_, i) => {
      const d = dots.current[i];
      if (d && where(i, tmp)) d.position.copy(tmp);
    });
    const line = lineRef.current;
    if (!line) return;
    let pos = line.geometry.attributes.position as BufferAttribute | undefined;
    if (!pos || pos.count < segments.length * 2) {
      pos = new BufferAttribute(new Float32Array(Math.max(1, segments.length) * 6), 3);
      line.geometry.setAttribute("position", pos);
    }
    segments.forEach(([a, b], k) => {
      if (where(a, tmp)) pos.setXYZ(k * 2, tmp.x, tmp.y, tmp.z);
      if (where(b, tmp)) pos.setXYZ(k * 2 + 1, tmp.x, tmp.y, tmp.z);
    });
    pos.needsUpdate = true;
    line.geometry.setDrawRange(0, segments.length * 2);
    line.geometry.computeBoundingSphere();
  });

  // A click near a joint (on screen) picks it, in edit and pose mode.
  useEffect(() => {
    if (mode !== "edit" && mode !== "pose") return;
    return registerBonePicker(obj.id, (e: ThreeEvent<MouseEvent>) => {
      let best = -1, bestD = PICK_PX;
      const w = new Vector3();
      joints.forEach((j, i) => {
        if (mode === "edit" && j.chainId === "body") return; // only hand-placed joints move
        const o = boneOf(j.name);
        if (!o) return;
        o.getWorldPosition(w).project(camera);
        const d = Math.hypot(((w.x - e.pointer.x) * viewport.width) / 2, ((w.y - e.pointer.y) * viewport.height) / 2);
        if (w.z < 1 && d < bestD) {
          bestD = d;
          best = i;
        }
      });
      if (best < 0) return false;
      e.stopPropagation();
      const j = joints[best];
      if (mode === "edit") useChainStore.getState().pickJoint({ chainId: j.chainId, index: j.index });
      else {
        // The tip has no bone of its own: picking it turns the chain's last bone.
        const isTip = j.name.endsWith("_tip");
        useChainStore.getState().pickBone(isTip ? (joints[best - 1]?.name ?? null) : j.name);
      }
      invalidate();
      return true;
    });
  }, [mode, joints, obj.id, camera, viewport, invalidate, boneOf]);

  // Edit mode: a handle at the picked joint, moved by the arrows.
  const [handle, setHandle] = useState<Group | null>(null);
  const editChain = joint ? built.find((c) => c.id === joint.chainId) : undefined;
  const editPoint = editChain && joint ? editChain.points[joint.index] : undefined;
  const saveJoint = () => {
    if (!preview || !editChain) return;
    const next = chains.map((c) =>
      c.id === preview.chainId ? { ...c, points: c.points.map((p, i) => (i === preview.index ? preview.p : p)) } : c,
    );
    saveHostChains(obj.id, next);
  };

  // Pose mode: a hand / foot with IK on is dragged (the arm / leg bends); any other bone is turned by the rings.
  const bodyPick = bone ? body.find((b) => b.name === bone) : undefined;
  const ikBone = mode === "pose" && ik && bodyPick && isIkEnd(bodyPick.key) ? space.getObjectByName(bodyPick.name) : null;
  const poseBone = mode === "pose" && bone && !ikBone ? space.getObjectByName(bone) : null;
  const [ikHandle, setIkHandle] = useState<Group | null>(null);
  const ikDrag = useRef(false);
  useFrame(() => {
    if (!ikHandle || !ikBone || ikDrag.current) return;
    ikBone.getWorldPosition(ikHandle.position);
    ikHandle.updateMatrixWorld();
  });
  const solveIk = () => {
    if (!ikHandle || !ikBone || !bodyPick) return;
    const lower = body.find((b) => b.name === bodyPick.parent);
    const turned = solveTwoBoneIk(space, ikBone.name, ikHandle.position, lower?.name, lower?.parent);
    const frame = useEditorStore.getState().currentFrame;
    for (const n of turned) {
      const b = space.getObjectByName(n);
      if (b) setBoneKey(obj.id, n, frame, boneOffset(b));
    }
  };

  const pickedName = mode === "pose" ? bone : null;
  const pickedEdit = (i: number) => mode === "edit" && joint && joints[i].chainId === joint.chainId && joints[i].index === joint.index;

  return (
    <>
      {createPortal(
        <group userData={{ editorOnly: true }}>
          {segments.length > 0 && (
            <lineSegments ref={lineRef} renderOrder={998} raycast={() => null} frustumCulled={false}>
              <lineBasicMaterial color="#ffffff" depthTest={false} transparent opacity={0.8} />
            </lineSegments>
          )}
          {joints.map((j, i) => (
            <mesh
              key={`${j.name}`}
              ref={(m) => void (dots.current[i] = m)}
              renderOrder={999}
              raycast={() => null}
            >
              <sphereGeometry args={[(pickedName === j.name || pickedEdit(i) ? 1.6 : j.index === 0 ? 1.25 : 1) * r, 14, 10]} />
              <meshBasicMaterial
                color={pickedName === j.name || pickedEdit(i) ? PICKED : j.chainId === "body" ? BODY : j.index === 0 ? ROOT : JOINT}
                depthTest={false}
                transparent
              />
            </mesh>
          ))}
          {mine && mode === "draw" && draft && (
            <>
              {draft.points.length > 1 && <Line points={draft.points} color={JOINT} lineWidth={3} depthTest={false} renderOrder={998} />}
              {draft.points.map((p, i) => (
                <mesh key={`d${i}`} position={p} renderOrder={999} raycast={() => null}>
                  <sphereGeometry args={[i === 0 ? r * 1.4 : r, 14, 10]} />
                  <meshBasicMaterial color={i === 0 ? ROOT : JOINT} depthTest={false} transparent />
                </mesh>
              ))}
            </>
          )}
          {mode === "edit" && editPoint && <group ref={setHandle} position={preview && joint && preview.index === joint.index && preview.chainId === joint.chainId ? preview.p : editPoint} />}
        </group>,
        space,
      )}
      {/* Gizmos live at the scene root (inside a scaled model they would be tiny). */}
      {mode === "edit" &&
        handle &&
        joint &&
        createPortal(
          <TransformControls
            object={handle}
            mode="translate"
            size={0.6}
            onMouseDown={() => dragging(true)}
            onMouseUp={() => {
              saveJoint();
              dragging(false);
            }}
            onObjectChange={() => setPreview({ ...joint, p: handle.position.toArray() as Vec3, key })}
          />,
          scene,
          { controls },
        )}
      {ikBone && createPortal(<group ref={setIkHandle} />, scene)}
      {ikBone &&
        ikHandle &&
        createPortal(
          <TransformControls
            object={ikHandle}
            mode="translate"
            size={0.7}
            onMouseDown={() => {
              ikDrag.current = true;
              dragging(true);
            }}
            onMouseUp={() => {
              ikDrag.current = false;
              dragging(false);
            }}
            onObjectChange={solveIk}
          />,
          scene,
          { controls },
        )}
      {poseBone &&
        createPortal(
          <TransformControls
            object={poseBone}
            mode="rotate"
            space="local"
            size={0.7}
            onMouseDown={() => dragging(true)}
            onMouseUp={() => dragging(false)}
            onObjectChange={() => setBoneKey(obj.id, poseBone.name, useEditorStore.getState().currentFrame, boneOffset(poseBone))}
          />,
          scene,
          { controls },
        )}
    </>
  );
}
