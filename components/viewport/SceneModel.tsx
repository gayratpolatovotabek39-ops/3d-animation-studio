"use client";

import { Component, memo, Suspense, use, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal, useThree, type ThreeEvent } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import { AnimationMixer, Box3, Vector3, type Group, type Mesh, type Object3D, type SkinnedMesh } from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { holdClip, inPlaceClip, loadModelAsset, loopInfo, type LoadedModel } from "@/lib/models/modelLoader";
import { motionClipFor, motionIdOf } from "@/lib/animation/motions";
import { evaluateStrips, seamPoses } from "@/lib/models/strips";
import { driveWheels } from "@/lib/models/vehicleRig";
import { applyCloth, clothOffsets, driveCloth } from "@/lib/effects/cloth";
import { useSceneStore } from "@/store/sceneStore";
import { registerObject3D } from "@/lib/attach/registry";
import { useAssetStore } from "@/store/assetStore";
import { useRigStore } from "@/store/rigStore";
import { useChainStore } from "@/store/chainStore";
import { driveChains } from "@/lib/animation/boneChains";
import { poseFingers, resetFingers } from "@/lib/animation/fingers";
import { applyLook, lookPoseAt, resetLook, setHeadHeight } from "@/lib/animation/lookAt";
import { useShallow } from "zustand/react/shallow";
import { RigMarkers } from "@/components/rig/RigMarkers";
import { useEditorStore } from "@/store/editorStore";
import { useIsActive, useIsSelected } from "@/store/selectionStore";
import { useSelectOnClick } from "./selectOnClick";
import type { ClipStrip, ModelAsset, ModelObject, SceneObject } from "@/types/scene";
import { CharacterEffect } from "./CharacterEffect";
import { TransformGizmo } from "./TransformGizmo";

const SELECTION_COLOR = "#f29d49";

/** A broken file shouldn't take the whole viewport down. */
class ModelErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <mesh position-y={0.5}>
        <boxGeometry />
        <meshBasicMaterial color="#c0392b" wireframe />
      </mesh>
    ) : (
      this.props.children
    );
  }
}

/** Plays the object's animation strips at the current timeline frame. */
const NO_OBJECTS: SceneObject[] = [];

/** Objects the character may look at: its look targets, and other characters when it looks at whoever is near. */
function useLookTargets(obj: ModelObject): SceneObject[] {
  const look = obj.look;
  return useSceneStore(
    useShallow((s) => {
      if (!look?.enabled) return NO_OBJECTS;
      const ids = new Set(look.keys.map((k) => k.targetId).filter(Boolean));
      return s.order
        .map((id) => s.objects[id])
        .filter((o) => o && o.id !== obj.id && (ids.has(o.id) || (look.autoNearby && o.type === "model")));
    }),
  );
}

function useStripAnimation(
  root: Object3D,
  loaded: LoadedModel,
  obj: ModelObject,
  rigging: boolean,
  restClip: string | undefined,
  lookTargets: SceneObject[],
  headH: number,
) {
  const frame = useEditorStore((s) => s.currentFrame);
  const fps = useEditorStore((s) => s.fps);
  const invalidate = useThree((s) => s.invalidate);
  const motions = useAssetStore((s) => s.motions);
  const mixer = useMemo(() => new AnimationMixer(root), [root]);
  useEffect(() => () => void mixer.stopAllAction(), [mixer]);

  useEffect(() => {
    // A model clip, or a Motion library clip retargeted onto this skeleton.
    const clipOf = (name: string) => {
      const id = motionIdOf(name);
      if (!id) return loaded.clips.get(name);
      return motions[id] ? (motionClipFor(loaded, motions[id]) ?? undefined) : undefined;
    };
    const poses = rigging ? [] : evaluateStrips(obj.strips, frame, fps, (name) => clipOf(name)?.duration ?? 0);
    mixer.stopAllAction();
    // A model with a broken bind pose rests in its clip's first frame.
    const rest = !poses.length && !rigging && restClip ? loaded.clips.get(restClip) : undefined;
    if (rest) mixer.clipAction(rest).reset().play();
    // Bone setup shows the model in its rest pose, where the joints are placed.
    if (rigging) root.traverse((o) => (o as SkinnedMesh).isSkinnedMesh && (o as SkinnedMesh).skeleton.pose());
    // On a path the path moves the character: the clip's own forward motion would
    // pull it ahead and snap it back on every loop, so it walks in place there.
    const path = obj.path;
    const onPath = (s: ClipStrip) =>
      !!path && path.points.length > 1 && s.startFrame < path.endFrame && s.startFrame + s.length > path.startFrame;
    // Root travel carried over from completed loops (walk without a path keeps going).
    const carry = new Map<string, Vector3>();
    for (const p of poses) {
      const base = clipOf(p.strip.clip);
      if (!base) continue;
      const inPlace = p.strip.inPlace || onPath(p.strip);
      const clip = inPlace ? inPlaceClip(base) : base;
      const info = loopInfo(base);
      // Short blend across the loop seam when the clip's end doesn't match its start.
      const seam = info.needsSeam ? Math.min(0.15, base.duration * 0.12) : 0;
      for (const q of seamPoses(p, base.duration, seam)) {
        const action = mixer.clipAction(q.hold ? holdClip(clip) : clip);
        action.reset().play();
        action.time = Math.min(q.time, base.duration - 1e-4);
        action.setEffectiveWeight(q.weight);
        if (!inPlace && q.cycle > 0 && info.rootNode) {
          const c = carry.get(info.rootNode) ?? new Vector3();
          c.x += info.delta[0] * q.cycle * q.weight;
          c.z += info.delta[2] * q.cycle * q.weight;
          carry.set(info.rootNode, c);
        }
      }
    }
    // Fingers back to rest first: bones no clip moves would otherwise keep the last bend.
    resetFingers(root, loaded.fingers);
    resetLook(root, loaded.look);
    mixer.update(0);
    // ✋ Fist / spread / thumb on top of the animation.
    if (!rigging) poseFingers(root, loaded.fingers, obj.fingers);
    for (const [node, c] of carry) {
      const bone = root.getObjectByName(node);
      if (bone) bone.position.add(c);
    }
    // 👀 Head, neck and eyes turn towards what the character looks at.
    if (!rigging && loaded.look && obj.look?.enabled) {
      const pose = lookPoseAt(obj, lookTargets, frame, fps, headH);
      if (pose) applyLook(root, loaded.look, pose);
    }
    invalidate();
  }, [mixer, root, loaded, motions, obj, frame, fps, invalidate, rigging, restClip, lookTargets, headH]);
}

/** Wings, tails…: the user's extra bone chains flap / sway / swing on top of the animation. */
function useBoneChains(root: Object3D, loaded: LoadedModel, obj: ModelObject, asset: ModelAsset, restPose: boolean) {
  const frame = useEditorStore((s) => s.currentFrame);
  const frameEnd = useEditorStore((s) => s.frameEnd);
  const fps = useEditorStore((s) => s.fps);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const rigs = loaded.chains;
    if (!rigs.length) return;
    if (restPose) {
      for (const rig of rigs) rig.bones.forEach((n, i) => root.getObjectByName(n)?.quaternion.copy(rig.rest[i]));
    } else {
      driveChains(root, rigs, asset.boneChains, obj, frame, fps, frameEnd, asset.forwardYaw ?? 0);
    }
    invalidate();
  }, [root, loaded, obj, asset.boneChains, asset.forwardYaw, frame, fps, frameEnd, restPose, invalidate]);
}

/** While a bone chain is drawn on this model: its joints and the lines between them. */
function ChainMarkers({ size }: { size: number }) {
  const draft = useChainStore((s) => s.draft);
  if (!draft) return null;
  const r = size * 0.012;
  return (
    <group userData={{ editorOnly: true }}>
      {draft.points.length > 1 && (
        <Line points={draft.points} color="#f5d76e" lineWidth={3} depthTest={false} renderOrder={998} />
      )}
      {draft.points.map((p, i) => (
        <mesh key={i} position={p} renderOrder={999} raycast={() => null}>
          <sphereGeometry args={[i === 0 ? r * 1.4 : r, 14, 10]} />
          <meshBasicMaterial color={i === 0 ? "#2c8a57" : "#f5d76e"} depthTest={false} transparent />
        </mesh>
      ))}
    </group>
  );
}

/** Cars and bikes: spin and steer the wheels from how the object moves. */
function useWheels(root: Object3D, obj: ModelObject, asset: ModelAsset) {
  const frame = useEditorStore((s) => s.currentFrame);
  const frameEnd = useEditorStore((s) => s.frameEnd);
  const fps = useEditorStore((s) => s.fps);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (!asset.vehicle) return;
    driveWheels(root, obj, frame, frameEnd, fps, asset.baseScale * Math.abs(obj.scale[0]), asset.vehicle);
    invalidate();
  }, [root, obj, asset, frame, frameEnd, fps, invalidate]);
}

const NO_WEATHER = { type: "clear", intensity: 0.6, wind: 0.5, windDirection: 45 } as const;

/** Cloth parts sway with the wind and the character's movement. */
function useCloth(root: Object3D, obj: ModelObject) {
  const cloth = obj.cloth;
  const frame = useEditorStore((s) => s.currentFrame);
  const frameEnd = useEditorStore((s) => s.frameEnd);
  const fps = useEditorStore((s) => s.fps);
  const weather = useSceneStore((s) => s.world.weather) ?? NO_WEATHER;
  const invalidate = useThree((s) => s.invalidate);
  // Rebuild the cloth parts only when the parts or their shape settings change.
  const shapeKey = cloth?.parts.length ? `${cloth.parts.join("|")}:${cloth.pin}:${cloth.subdivide}` : "";
  const applied = useRef<ReturnType<typeof applyCloth> | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const current = useSceneStore.getState().objects[obj.id];
    const settings = current?.type === "model" ? current.cloth : null;
    if (!shapeKey || !settings) return;
    const a = applyCloth(root, settings);
    applied.current = a;
    // Drive once now (the frame effect below already ran before this existed).
    queueMicrotask(() => setVersion((v) => v + 1));
    return () => {
      a.undo();
      applied.current = null;
    };
  }, [root, shapeKey, obj.id]);
  useEffect(() => {
    const a = applied.current;
    if (!a || !cloth) return;
    const offsets = clothOffsets(obj, cloth, weather, fps, Math.max(frame, frameEnd));
    const f = Math.max(0, Math.min(offsets.length - 1, frame));
    driveCloth(a.parts, offsets[f], frame / fps, weather.wind, cloth.strength);
    invalidate();
  }, [version, cloth, obj, weather, frame, frameEnd, fps, invalidate]);
}

function ModelContent({ asset, obj, selected }: { asset: ModelAsset; obj: ModelObject; selected: boolean }) {
  const loaded = use(loadModelAsset(asset));
  // Each instance gets its own copy (skinned meshes need SkeletonUtils.clone).
  const root = useMemo(() => cloneSkinned(loaded.scene), [loaded]);
  const bounds = useMemo(() => {
    const b = new Box3().setFromObject(root);
    return { size: b.getSize(new Vector3()), center: b.getCenter(new Vector3()) };
  }, [root]);

  useEffect(() => {
    root.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      m.castShadow = obj.castShadow;
      m.receiveShadow = obj.receiveShadow;
      m.frustumCulled = false; // skinned bounds don't follow the animation
    });
  }, [root, obj.castShadow, obj.receiveShadow]);

  const rigging = useRigStore((s) => s.objectId === obj.id);
  const drawingChain = useChainStore((s) => s.objectId === obj.id);
  // Bone setup and drawing a bone chain both show the model in its rest pose.
  const restPose = rigging || drawingChain;
  // Head height in the object's space (for looking from the eyes, and for others looking at this face).
  const headH = loaded.look ? loaded.look.headY * asset.baseScale + (asset.groundOffset ?? 0) : 1.5;
  useEffect(() => {
    setHeadHeight(obj.id, loaded.look ? headH : null);
    return () => setHeadHeight(obj.id, null);
  }, [obj.id, loaded.look, headH]);
  const lookTargets = useLookTargets(obj);
  useStripAnimation(root, loaded, obj, restPose, asset.restClip, lookTargets, headH);
  useBoneChains(root, loaded, obj, asset, restPose);
  useWheels(root, obj, asset);
  useCloth(root, obj);
  // Size of the model in its own units (for the chain joint markers).
  const ownSize = useMemo(() => bounds.size.length() / Math.max(1e-6, Math.abs(root.scale.x)), [bounds, root]);

  // Drawing a chain: a click on the model adds a joint where it was hit.
  const onChainClick = (e: ThreeEvent<MouseEvent>) => {
    if (!drawingChain || e.delta > 3) return;
    e.stopPropagation();
    const p = root.worldToLocal(e.point.clone());
    useChainStore.getState().addPoint([p.x, p.y, p.z]);
  };

  // While placing bones the joints sit inside the body: let clicks reach them.
  useEffect(() => {
    if (!rigging) return;
    const meshes: Mesh[] = [];
    root.traverse((o) => (o as Mesh).isMesh && meshes.push(o as Mesh));
    for (const m of meshes) m.raycast = () => {};
    return () => {
      for (const m of meshes) delete (m as Partial<Mesh>).raycast;
    };
  }, [root, rigging]);

  return (
    <group scale={asset.baseScale} position-y={asset.groundOffset}>
      {/* Turned so the model's front is +Z: paths then drive it nose first. */}
      <group rotation-y={asset.forwardYaw ?? 0} onClick={drawingChain ? onChainClick : undefined}>
        <primitive object={root} />
        {rigging && <RigMarkers />}
        {/* In the model file's own space, where the chain joints are stored. */}
        {drawingChain && createPortal(<ChainMarkers size={ownSize} />, root)}
      </group>
      {selected && !rigging && (
        <mesh position={bounds.center} userData={{ editorOnly: true }} raycast={() => null}>
          <boxGeometry args={[bounds.size.x, bounds.size.y, bounds.size.z]} />
          <meshBasicMaterial color={SELECTION_COLOR} wireframe transparent opacity={0.6} />
        </mesh>
      )}
    </group>
  );
}

/** An imported model placed in the scene. */
export const SceneModel = memo(function SceneModel({ obj }: { obj: ModelObject }) {
  const selected = useIsSelected(obj.id);
  const active = useIsActive(obj.id);
  const asset = useAssetStore((s) => s.models[obj.modelId]);
  const [group, setGroup] = useState<Group | null>(null);
  const rigging = useRigStore((s) => s.objectId === obj.id);

  const onClick = useSelectOnClick(obj.id, obj.visible);
  useEffect(() => (group ? registerObject3D(obj.id, group) : undefined), [group, obj.id]);

  return (
    <>
      <group
        ref={setGroup}
        name={obj.name}
        // Bundled trees sway in the wind (see Wind.tsx).
        userData={{ objectId: obj.id, ...(obj.modelId.startsWith("tree:") ? { plant: "tree" } : {}) }}
        position={obj.position}
        rotation={obj.rotation}
        scale={obj.scale}
        visible={obj.visible}
        onClick={onClick}
      >
        {asset ? (
          <ModelErrorBoundary>
            <Suspense fallback={null}>
              <ModelContent asset={asset} obj={obj} selected={selected} />
            </Suspense>
          </ModelErrorBoundary>
        ) : null}
      </group>
      {obj.effect && group && <CharacterEffect kind={obj.effect} target={group} />}
      {active && !rigging && obj.visible && group && <TransformGizmo id={obj.id} object={group} />}
    </>
  );
});
