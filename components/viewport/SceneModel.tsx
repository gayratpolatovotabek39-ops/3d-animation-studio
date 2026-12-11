"use client";

import { Component, memo, Suspense, use, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import { AnimationMixer, Box3, Vector3, type Group, type Mesh, type Object3D, type SkinnedMesh } from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { holdClip, inPlaceClip, loadModelAsset, loopInfo, type LoadedModel } from "@/lib/models/modelLoader";
import { motionClipFor, motionIdOf } from "@/lib/animation/motions";
import { evaluateLanes, seamPoses, type StripPose } from "@/lib/models/strips";
import { lowerBodyNodes, regionClip, regionsOf, type Region } from "@/lib/animation/bodyRegions";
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
import { BoneOverlay } from "@/components/rig/BoneOverlay";
import { applyBoneKeys } from "@/lib/animation/boneKeys";
import { applyFace, bindFace, resetFace, type FaceBinding } from "@/lib/face/faceRig";
import { faceAt, seedOf } from "@/lib/face/evaluate";
import { CHANNEL_COUNT } from "@/lib/face/channels";
import { bodyJoints, publishBodyJoints } from "@/lib/animation/bodyPose";
import { insidePoint, tryPickBone } from "@/lib/animation/bonePick";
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
  /** Placing hand-made bones: no clips, the model as it stands in its file (where the bones are built). */
  still = false,
  face: FaceBinding | null = null,
) {
  const frame = useEditorStore((s) => s.currentFrame);
  const fps = useEditorStore((s) => s.fps);
  const invalidate = useThree((s) => s.invalidate);
  const motions = useAssetStore((s) => s.motions);
  const mixer = useMemo(() => new AnimationMixer(root), [root]);
  const faceBuffer = useMemo(() => new Float32Array(CHANNEL_COUNT), []);
  // Each node of this copy paired with the file's own node (same tree), to put the file's pose back.
  const filePose = useMemo(() => {
    const mine: Object3D[] = [], theirs: Object3D[] = [];
    root.traverse((o) => void mine.push(o));
    loaded.scene.traverse((o) => void theirs.push(o));
    return mine.length === theirs.length ? mine.map((o, i) => [o, theirs[i]] as const).filter(([o]) => o !== root) : [];
  }, [root, loaded]);
  useEffect(() => () => void mixer.stopAllAction(), [mixer]);

  useEffect(() => {
    // A model clip, or a Motion library clip retargeted onto this skeleton.
    const clipOf = (name: string) => {
      const id = motionIdOf(name);
      if (!id) return loaded.clips.get(name);
      return motions[id] ? (motionClipFor(loaded, motions[id]) ?? undefined) : undefined;
    };
    const lanes = rigging || still ? [] : evaluateLanes(obj.strips, obj.animTracks, frame, fps, (name) => clipOf(name)?.duration ?? 0);
    // Higher lanes cover lower ones, per body region: a lane playing only the
    // upper body leaves the legs to the lanes below it (walk + wave).
    const lower = lanes.length > 1 ? lowerBodyNodes(loaded.scene) : null;
    const left: Record<Region | "all", number> = { upper: 1, lower: 1, all: 1 };
    const poses: (StripPose & { region: Region | null })[] = [];
    for (let i = lanes.length - 1; i >= 0; i--) {
      const lane = lanes[i];
      const regions: (Region | null)[] = lower ? regionsOf(lane.part) : [null];
      for (const r of regions) {
        const k = r ?? "all";
        const share = left[k] * lane.strength;
        left[k] -= share;
        if (share > 1e-4) for (const p of lane.poses) poses.push({ ...p, weight: p.weight * share, region: r });
      }
    }
    mixer.stopAllAction();
    if (still) for (const [o, f] of filePose) {
      o.position.copy(f.position);
      o.quaternion.copy(f.quaternion);
      o.scale.copy(f.scale);
    }
    // A model with a broken bind pose rests in its clip's first frame.
    const rest = !poses.length && !rigging && !still && restClip ? loaded.clips.get(restClip) : undefined;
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
      const part = (c: typeof clip) => (p.region && lower ? regionClip(c, p.region, lower) : c);
      const info = loopInfo(base);
      // Short blend across the loop seam when the clip's end doesn't match its start.
      const seam = info.needsSeam ? Math.min(0.15, base.duration * 0.12) : 0;
      for (const q of seamPoses(p, base.duration, seam)) {
        const action = mixer.clipAction(part(q.hold ? holdClip(clip) : clip));
        action.reset().play();
        action.time = Math.min(q.time, base.duration - 1e-4);
        action.setEffectiveWeight(q.weight);
        // Root travel belongs to the hips (lower body).
        if (!inPlace && q.cycle > 0 && info.rootNode && p.region !== "upper") {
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
    // Clicks place joints on the model as it stands now: skinned bounds are measured afresh.
    if (still) root.updateMatrixWorld(true);
    if (still)
      root.traverse((o) => {
        const m = o as SkinnedMesh;
        if (m.isSkinnedMesh) {
          m.computeBoundingBox();
          m.computeBoundingSphere();
        }
      });
    // ✋ Fist / spread / thumb on top of the animation.
    if (!rigging && !still) poseFingers(root, loaded.fingers, obj.fingers);
    for (const [node, c] of carry) {
      const bone = root.getObjectByName(node);
      if (bone) bone.position.add(c);
    }
    // 👀 Head, neck and eyes turn towards what the character looks at.
    if (!rigging && !still && loaded.look && obj.look?.enabled) {
      const pose = lookPoseAt(obj, lookTargets, frame, fps, headH);
      if (pose) applyLook(root, loaded.look, pose);
    }
    // 🙂 Face (expressions + blinking) on top of the body; it owns only the morphs / facial bones it maps.
    if (face) {
      if (!rigging && !still && obj.face?.enabled) applyFace(face, faceAt(obj.face, frame, fps, seedOf(obj.id), faceBuffer));
      else resetFace(face);
    }
    // 🧍 Hand posing (Pose Mode): head, arms, legs turned on the timeline, on top of everything.
    if (!rigging && !still) applyBoneKeys(root, bodyJoints(root).map((j) => j.name), obj.boneKeys, frame);
    invalidate();
  }, [mixer, root, loaded, motions, obj, frame, fps, invalidate, rigging, restClip, lookTargets, headH, still, filePose, face, faceBuffer]);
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
    const names = rigs.flatMap((r) => r.bones);
    if (restPose) {
      for (const rig of rigs) rig.bones.forEach((n, i) => root.getObjectByName(n)?.quaternion.copy(rig.rest[i]));
      applyBoneKeys(root, names, undefined, frame);
    } else {
      driveChains(root, rigs, asset.boneChains, obj, frame, fps, frameEnd, asset.forwardYaw ?? 0);
      // ✋ Turns posed by hand on the timeline, on top.
      applyBoneKeys(root, names, obj.boneKeys, frame);
    }
    invalidate();
  }, [root, loaded, obj, asset.boneChains, asset.forwardYaw, frame, fps, frameEnd, restPose, invalidate]);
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
  const boneMode = useChainStore((s) => (s.objectId === obj.id ? s.mode : null));
  const drawingChain = boneMode === "draw";
  // Bone setup, drawing bones and moving their joints show the model in its rest pose.
  const restPose = rigging || drawingChain || boneMode === "edit";
  // Head height in the object's space (for looking from the eyes, and for others looking at this face).
  const headH = loaded.look ? loaded.look.headY * asset.baseScale + (asset.groundOffset ?? 0) : 1.5;
  useEffect(() => {
    setHeadHeight(obj.id, loaded.look ? headH : null);
    return () => setHeadHeight(obj.id, null);
  }, [obj.id, loaded.look, headH]);
  const lookTargets = useLookTargets(obj);
  // Auto-rig joints sit in the bind pose; hand-placed bones in the file's own pose.
  // 🙂 This copy's face controls (none when the model has no blendshapes / facial bones).
  const face = useMemo(() => (loaded.face && (loaded.face.morphs.length || loaded.face.bones.length) ? bindFace(root, loaded.face) : null), [root, loaded]);
  useStripAnimation(root, loaded, obj, rigging, asset.restClip, lookTargets, headH, restPose && !rigging, face);
  // The body's bones, for the Pose panel (auto-rigged models get them a little later).
  useEffect(() => {
    publishBodyJoints(obj.id, bodyJoints(root));
    return () => publishBodyJoints(obj.id, null);
  }, [root, obj.id, asset.autoRig, rigging]);
  useBoneChains(root, loaded, obj, asset, restPose);
  useWheels(root, obj, asset);
  useCloth(root, obj);
  // Size of the model in its own units (for the chain joint markers).
  const ownSize = useMemo(() => bounds.size.length() / Math.max(1e-6, Math.abs(root.scale.x)), [bounds, root]);

  // Drawing a chain: a click on the model adds a joint where it was hit.
  const onChainClick = (e: ThreeEvent<MouseEvent>) => {
    if (!drawingChain || e.delta > 3) return;
    e.stopPropagation();
    const hit = useChainStore.getState().inside ? insidePoint(e, root) : e.point.clone();
    const p = root.worldToLocal(hit);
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
        {(selected || boneMode) && !rigging && <BoneOverlay obj={obj} space={root} size={ownSize} />}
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
  // Placing, moving or turning bones: the object's own move gizmo steps aside.
  const boneEditing = useChainStore((s) => s.objectId === obj.id && !!s.mode);

  const select = useSelectOnClick(obj.id, obj.visible);
  // In bone edit / pose mode a click near a joint picks it instead of selecting.
  const onClick = (e: ThreeEvent<MouseEvent>) => (tryPickBone(obj.id, e) ? undefined : select(e));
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
      {active && !rigging && !boneEditing && obj.visible && group && <TransformGizmo id={obj.id} object={group} />}
    </>
  );
});
