"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Line, Outlines } from "@react-three/drei";
import { DoubleSide, FrontSide, type BufferGeometry, type Group, type Light, type Mesh, type Object3D } from "three";
import { useShallow } from "zustand/react/shallow";
import { buildCutGeometry, cutterIds, shapeBaseGeometry } from "@/lib/modeling/cuts";
import { deformGeometry, dropDeformCache, isIdentityDeform } from "@/lib/modeling/deform";
import { useSculptHandlers } from "./SculptBrush";
import { registerObject3D } from "@/lib/attach/registry";
import { addPickedFace } from "@/lib/modeling/cutActions";
import { useEditorStore } from "@/store/editorStore";
import { AttachmentDriver, ObjectSlot } from "./Attachments";
import { getEnvGeometry, isEnvAsset } from "@/lib/assets/environment";
import { getRampGeometry } from "@/lib/modeling/ramp";
import { sampleLightEffect } from "@/lib/lights";
import { registerEffectTicker, renderState } from "@/lib/render/renderClock";
import type { LightObject, LightProps, MaterialProps, MeshObject, PrimitiveType } from "@/types/scene";
import { useMaterialTexture } from "@/hooks/useMaterialTexture";
import { useSceneStore } from "@/store/sceneStore";
import { useIsActive, useIsSelected } from "@/store/selectionStore";
import { useSelectOnClick } from "./selectOnClick";
import { CharacterEffect } from "./CharacterEffect";
import { SceneCamera } from "./SceneCamera";
import { SceneModel } from "./SceneModel";
import { TransformGizmo } from "./TransformGizmo";

const SELECTION_COLOR = "#f29d49";
const SHADOW_MAP_SIZE: [number, number] = [2048, 2048];

// Note: in drei 10.7 the Outlines shader's screen-space (pixel) path is the one
// used when `screenspace` is false, so thickness is in device pixels.
const SelectionOutline = () => <Outlines thickness={3} color={SELECTION_COLOR} />;

function Geometry({ type }: { type: PrimitiveType }) {
  // Shared, cached procedural geometry: attach it without letting R3F dispose it.
  if (isEnvAsset(type)) return <primitive object={getEnvGeometry(type)} attach="geometry" dispose={null} />;
  switch (type) {
    case "box":
      return <boxGeometry args={[1, 1, 1]} />;
    case "sphere":
      return <sphereGeometry args={[0.5, 48, 24]} />;
    case "cylinder":
      return <cylinderGeometry args={[0.5, 0.5, 1, 48]} />;
    case "cone":
      return <coneGeometry args={[0.5, 1, 48]} />;
    case "torus":
      return <torusGeometry args={[0.4, 0.15, 24, 64]} />;
    case "plane":
      return <planeGeometry args={[1, 1]} />;
    case "ramp":
      return <primitive object={getRampGeometry()} attach="geometry" dispose={null} />;
  }
}

/** Which procedural shapes sway in the wind, and how (see Wind.tsx). */
const PLANT_KIND: Partial<Record<string, "tree" | "grass">> = {
  pine: "tree",
  oak: "tree",
  bush: "grass",
  grass: "grass",
  flowers: "grass",
};

function ObjectMaterial({ material: m, vertexColors = false }: { material: MaterialProps; vertexColors?: boolean }) {
  const map = useMaterialTexture(m.map);
  // Detail maps share the color map's tiling.
  const repeat = m.map?.repeat ?? [1, 1];
  const normalMap = useMaterialTexture(m.normalMap ? { textureId: m.normalMap, repeat } : null);
  const roughnessMap = useMaterialTexture(m.roughnessMap ? { textureId: m.roughnessMap, repeat } : null);
  const transparent = m.opacity < 1;

  return (
    <meshStandardMaterial
      // Adding/removing a map or toggling transparency changes the shader program,
      // so recreate the material in those cases instead of patching it.
      key={`${map ? "map" : "nomap"}-${normalMap ? "n" : ""}${roughnessMap ? "r" : ""}-${transparent ? "t" : "o"}-${vertexColors ? "vc" : ""}`}
      vertexColors={vertexColors}
      // Grass blades and leaves are thin: show both sides.
      side={vertexColors ? DoubleSide : FrontSide}
      color={m.color}
      roughness={m.roughness}
      metalness={m.metalness}
      emissive={m.emissive}
      emissiveIntensity={m.emissiveIntensity}
      opacity={m.opacity}
      transparent={transparent}
      depthWrite={!transparent}
      wireframe={m.wireframe}
      map={map}
      normalMap={normalMap}
      roughnessMap={roughnessMap}
    />
  );
}

const NO_CUTTERS: never[] = [];

/**
 * The shape with its cuts and carves applied (null = plain shape). Rebuilt
 * when the cuts change, or, for carves, when this object or a cutter moves.
 */
function useCutGeometry(obj: MeshObject) {
  const cuts = obj.cuts;
  const cutters = useSceneStore(
    useShallow((s) => (cuts?.length ? cuts.map((c) => (c.kind === "boolean" ? (s.objects[c.targetId] ?? null) : null)) : NO_CUTTERS)),
  );
  const carves = cutters.some(Boolean);
  // Only carves depend on where this object is; slices are in its own space.
  const position = carves ? obj.position : null;
  const rotation = carves ? obj.rotation : null;
  const scale = carves ? obj.scale : null;
  const geometry = useMemo(
    () => (cuts?.length ? buildCutGeometry(obj, cutters) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- obj's other fields don't affect the shape
    [obj.geometry, cuts, cutters, position, rotation, scale],
  );
  useEffect(() => () => geometry?.dispose(), [geometry]);
  return geometry;
}

/**
 * The shape after its deform (taper, tilt, bumps, sculpt dabs), built on the
 * cut shape or the plain one. Null = no deform.
 */
function useDeformGeometry(obj: MeshObject, cutGeometry: BufferGeometry | null) {
  const deform = obj.deform;
  const base = cutGeometry ?? (isEnvAsset(obj.geometry) ? null : shapeBaseGeometry(obj.geometry));
  const geometry = useMemo(
    () => (base && deform && !isIdentityDeform(deform) ? deformGeometry(base, deform, obj.id) : null),
    [base, deform, obj.id],
  );
  useEffect(() => () => geometry?.dispose(), [geometry]);
  useEffect(() => () => void dropDeformCache(obj.id), [obj.id]);
  return geometry;
}

// Memoized: an object only re-renders when its own data or selection state changes.
const SceneMesh = memo(function SceneMesh({ obj }: { obj: MeshObject }) {
  // Boolean selector → only the previously/newly selected objects re-render.
  const selected = useIsSelected(obj.id);
  const active = useIsActive(obj.id);
  const [mesh, setMesh] = useState<Mesh | null>(null);
  const select = useSelectOnClick(obj.id, obj.visible);
  const picking = useEditorStore((s) => s.facePickFor === obj.id);
  // Face editing: a click picks the face under the cursor instead of selecting.
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (!picking || !e.face || !mesh || e.delta > 2) return select(e);
    e.stopPropagation();
    const point = mesh.worldToLocal(e.point.clone());
    const n = e.face.normal;
    addPickedFace(obj.id, [n.x, n.y, n.z], [point.x, point.y, point.z]);
    useEditorStore.getState().setFacePickFor(null);
  };
  const cutGeometry = useCutGeometry(obj);
  const deformed = useDeformGeometry(obj, cutGeometry);
  const shapeGeometry = deformed ?? cutGeometry;
  const sculpt = useSculptHandlers(obj.id, mesh);
  // A cutter is a tool: drawn as a see-through wireframe, hidden in renders.
  const isCutter = useSceneStore((s) => cutterIds(s.objects).has(obj.id));
  useEffect(() => (mesh ? registerObject3D(obj.id, mesh) : undefined), [mesh, obj.id]);

  return (
    <>
      <mesh
        ref={setMesh}
        name={obj.name}
        userData={{
          objectId: obj.id,
          ...(PLANT_KIND[obj.geometry] ? { plant: PLANT_KIND[obj.geometry] } : {}),
          ...(isCutter ? { editorOnly: true } : {}),
        }}
        position={obj.position}
        rotation={obj.rotation}
        scale={obj.scale}
        visible={obj.visible}
        castShadow={obj.castShadow && !isCutter}
        receiveShadow={obj.receiveShadow && !isCutter}
        onClick={onClick}
        {...sculpt.handlers}
      >
        {shapeGeometry ? (
          <primitive key={shapeGeometry.uuid} object={shapeGeometry} attach="geometry" dispose={null} />
        ) : (
          <Geometry type={obj.geometry} />
        )}
        {isCutter ? (
          <meshBasicMaterial color="#7fd1ff" wireframe transparent opacity={0.45} depthWrite={false} toneMapped={false} />
        ) : (
          <ObjectMaterial material={obj.material} vertexColors={isEnvAsset(obj.geometry)} />
        )}
        {selected && <SelectionOutline />}
        {sculpt.cursor}
      </mesh>
      {obj.effect && mesh && <CharacterEffect kind={obj.effect} target={mesh} />}
      {/* The sculpt brush owns the left mouse button: no gizmo to grab by mistake. */}
      {active && obj.visible && mesh && !sculpt.active && <TransformGizmo id={obj.id} object={mesh} />}
    </>
  );
});

/**
 * A light plus its editor helper (a small clickable bulb, and a direction
 * line for sun/spot). Sun and spot shine along the group's local -Y axis,
 * so rotating the object aims the light.
 */
/** Stable 0–2π-ish phase per light so effects don't blink in sync. */
function phaseFromId(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return (Math.abs(h) % 1000) * 0.0137;
}

/**
 * Drives an animated light effect. The canvas renders on demand, so while an
 * effect runs we keep requesting frames; on unmount the base values come back.
 */
function LightEffectDriver({ light, props, phase }: { light: Light; props: LightProps; phase: number }) {
  const invalidate = useThree((s) => s.invalidate);
  // Three.js objects are mutated imperatively each frame, so hold the light in a ref.
  const ref = useRef<Light | null>(null);
  const tickRef = useRef<((t: number) => void) | null>(null);
  useEffect(() => {
    ref.current = light;
    invalidate();
    return () => {
      const l = ref.current;
      if (l) {
        l.intensity = props.intensity;
        l.color.set(props.color);
      }
      ref.current = null;
      invalidate();
    };
  }, [light, props, invalidate]);

  // The same update runs from the live clock (viewport) or from frame time (offline render).
  useEffect(() => {
    const tick = (time: number) => {
      const l = ref.current;
      if (!l) return;
      const s = sampleLightEffect(props.effect, time, props.speed, phase);
      l.intensity = props.intensity * s.k;
      if (s.hue !== undefined) l.color.setHSL(s.hue, 1, 0.55);
      else l.color.set(s.useColor2 ? props.color2 : props.color);
    };
    tickRef.current = tick;
    return registerEffectTicker(tick);
  }, [props, phase]);

  useFrame((state) => {
    if (renderState.offline) return;
    tickRef.current?.(state.clock.elapsedTime);
    state.invalidate();
  });
  return null;
}

const SceneLight = memo(function SceneLight({ obj }: { obj: LightObject }) {
  const selected = useIsSelected(obj.id);
  const active = useIsActive(obj.id);
  const [group, setGroup] = useState<Group | null>(null);
  const [target, setTarget] = useState<Object3D | null>(null);
  const [lightObj, setLightObj] = useState<Light | null>(null);
  const onClick = useSelectOnClick(obj.id, obj.visible);
  const l = obj.light;
  const directional = l.kind !== "point";
  const power = l.on ? l.intensity : 0;
  const animated = l.on && l.effect !== "none" && obj.visible;
  useEffect(() => (group ? registerObject3D(obj.id, group) : undefined), [group, obj.id]);

  return (
    <>
      <group ref={setGroup} name={obj.name} userData={{ objectId: obj.id }} position={obj.position} rotation={obj.rotation} visible={obj.visible}>
        {/* Aim point one metre "below" the light in local space */}
        <object3D ref={setTarget} position={[0, -1, 0]} />

        {l.kind === "sun" && target && (
          <directionalLight
            ref={setLightObj}
            color={l.color}
            intensity={power}
            target={target}
            castShadow={l.castShadow}
            shadow-mapSize={SHADOW_MAP_SIZE}
            shadow-bias={-0.0005}
            shadow-normalBias={0.02}
            shadow-camera-left={-15}
            shadow-camera-right={15}
            shadow-camera-top={15}
            shadow-camera-bottom={-15}
            shadow-camera-near={0.5}
            shadow-camera-far={60}
          />
        )}
        {l.kind === "point" && (
          <pointLight
            ref={setLightObj}
            color={l.color}
            intensity={power}
            distance={l.distance}
            decay={2}
            castShadow={l.castShadow}
            shadow-mapSize={[1024, 1024]}
            shadow-bias={-0.001}
          />
        )}
        {l.kind === "spot" && target && (
          <spotLight
            ref={setLightObj}
            color={l.color}
            intensity={power}
            distance={l.distance}
            angle={l.angle}
            penumbra={l.penumbra}
            decay={2}
            target={target}
            castShadow={l.castShadow}
            shadow-mapSize={SHADOW_MAP_SIZE}
            shadow-bias={-0.0005}
          />
        )}

        {/* Editor-only helper: never casts shadows, ignored when rendering (Phase 8). */}
        <mesh onClick={onClick} userData={{ editorOnly: true }}>
          <sphereGeometry args={[0.14, 16, 12]} />
          <meshBasicMaterial color={l.on ? l.color : "#444444"} toneMapped={false} />
          {selected && <SelectionOutline />}
        </mesh>
        {directional && (
          <Line
            points={[
              [0, 0, 0],
              [0, -1.6, 0],
            ]}
            color={selected ? SELECTION_COLOR : l.color}
            lineWidth={1.5}
            dashed
            dashSize={0.12}
            gapSize={0.08}
            userData={{ editorOnly: true }}
          />
        )}
      </group>
      {animated && lightObj && <LightEffectDriver light={lightObj} props={l} phase={phaseFromId(obj.id)} />}
      {active && obj.visible && group && <TransformGizmo id={obj.id} object={group} />}
    </>
  );
});

/** Renders every object in the scene store. */
export function SceneObjects() {
  const order = useSceneStore((s) => s.order);
  const objects = useSceneStore((s) => s.objects);

  return (
    <>
      {order.map((id) => {
        const obj = objects[id];
        if (!obj) return null;
        if (obj.type === "camera") return <SceneCamera key={id} obj={obj} />;
        return (
          <ObjectSlot key={id} obj={obj}>
            {obj.type === "mesh" ? (
              <SceneMesh obj={obj} />
            ) : obj.type === "model" ? (
              <SceneModel obj={obj} />
            ) : (
              <SceneLight obj={obj} />
            )}
          </ObjectSlot>
        );
      })}
      <AttachmentDriver />
    </>
  );
}
