"use client";

import { Component, memo, Suspense, use, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useThree } from "@react-three/fiber";
import { AnimationMixer, Box3, Vector3, type Group, type Mesh, type Object3D, type SkinnedMesh } from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { inPlaceClip, loadModelAsset, type LoadedModel } from "@/lib/models/modelLoader";
import { motionClipFor, motionIdOf } from "@/lib/animation/motions";
import { evaluateStrips } from "@/lib/models/strips";
import { driveWheels } from "@/lib/models/vehicleRig";
import { applyCloth, clothOffsets, driveCloth } from "@/lib/effects/cloth";
import { useSceneStore } from "@/store/sceneStore";
import { registerObject3D } from "@/lib/attach/registry";
import { useAssetStore } from "@/store/assetStore";
import { useRigStore } from "@/store/rigStore";
import { RigMarkers } from "@/components/rig/RigMarkers";
import { useEditorStore } from "@/store/editorStore";
import { useIsActive, useIsSelected } from "@/store/selectionStore";
import { useSelectOnClick } from "./selectOnClick";
import type { ModelAsset, ModelObject } from "@/types/scene";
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
function useStripAnimation(root: Object3D, loaded: LoadedModel, obj: ModelObject, rigging: boolean, restClip?: string) {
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
    for (const p of poses) {
      const base = clipOf(p.strip.clip);
      if (!base) continue;
      const action = mixer.clipAction(p.strip.inPlace ? inPlaceClip(base) : base);
      action.reset().play();
      action.time = p.time;
      action.setEffectiveWeight(p.weight);
    }
    mixer.update(0);
    invalidate();
  }, [mixer, root, loaded, motions, obj.strips, frame, fps, invalidate, rigging, restClip]);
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
  useStripAnimation(root, loaded, obj, rigging, asset.restClip);
  useWheels(root, obj, asset);
  useCloth(root, obj);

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
      <group rotation-y={asset.forwardYaw ?? 0}>
        <primitive object={root} />
        {rigging && <RigMarkers />}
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
