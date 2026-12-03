"use client";

import { useEffect } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { registerThree } from "@/lib/render/exporter";
import {
  Environment,
  GizmoHelper,
  GizmoViewport,
  Grid,
  Lightformer,
  OrbitControls,
} from "@react-three/drei";
import { DoubleSide, MOUSE } from "three";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";
import { CameraView } from "./SceneCamera";
import { SceneObjects } from "./SceneObjects";
import { Trajectories } from "./Trajectories";
import { Weather } from "./Weather";
import { Wind } from "./Wind";

/**
 * Procedural studio environment for reflections (metals look black without one).
 * Built from Lightformers, so nothing is downloaded; rendered once.
 */
function StudioEnvironment({ intensity }: { intensity: number }) {
  return (
    <Environment resolution={256} frames={1} environmentIntensity={intensity}>
      <color attach="background" args={["#3a3a3a"]} />
      <Lightformer form="rect" intensity={1.6} position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[10, 10, 1]} />
      <Lightformer form="rect" intensity={1.5} position={[-6, 2, 3]} rotation-y={Math.PI / 2} scale={[6, 3, 1]} />
      <Lightformer form="rect" intensity={1} position={[6, 2, -3]} rotation-y={-Math.PI / 2} scale={[6, 3, 1]} />
      <Lightformer form="ring" intensity={2} color="#ffe2c4" position={[2, 3, 6]} scale={2} target={[0, 0, 0]} />
    </Environment>
  );
}

/**
 * Scene-wide settings from the World tab: background, ambient light,
 * reflections and fog. Scene lights themselves are objects (SceneObjects).
 */
function World() {
  const world = useSceneStore((s) => s.world);
  const { fog } = world;

  return (
    <>
      <color attach="background" args={[world.backgroundColor]} />
      <hemisphereLight args={[world.ambientSkyColor, world.ambientGroundColor, world.ambientIntensity]} />
      <StudioEnvironment intensity={world.environmentIntensity} />
      {/* Three.js recompiles affected materials automatically when fog is added/removed. */}
      {fog.enabled && <fog attach="fog" args={[fog.color, fog.near, Math.max(fog.near + 0.01, fog.far)]} />}
    </>
  );
}

/** Gives the exporter (Render menu) access to the renderer, scene and camera. */
function RenderBridge() {
  const get = useThree((s) => s.get);
  useEffect(() => {
    registerThree(get);
    return () => registerThree(null);
  }, [get]);
  return null;
}

/** Invisible floor that only shows shadows, so the grid stays clean. */
function ShadowCatcher() {
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={-0.001} receiveShadow>
      <planeGeometry args={[200, 200]} />
      <shadowMaterial opacity={0.3} />
    </mesh>
  );
}

export default function Viewport() {
  const showGrid = useEditorStore((s) => s.showGrid);
  const showGizmo = useEditorStore((s) => s.showGizmo);
  const lookThrough = useEditorStore((s) => s.lookThrough);

  return (
    <Canvas
      shadows
      // Editor scenes are mostly static: only render when something changes.
      frameloop="demand"
      dpr={[1, 2]}
      camera={{ position: [6, 4.5, 6], fov: 45, near: 0.1, far: 1000 }}
      // Clicking empty space deselects (R3F only fires this for clicks, not orbit drags).
      onPointerMissed={() => {
        const sel = useSelectionStore.getState();
        if (!sel.isTransforming) sel.select(null);
      }}
    >
      <RenderBridge />
      <CameraView />
      <World />
      <SceneObjects />
      <Trajectories />
      <Weather />
      <Wind />
      <ShadowCatcher />

      {showGrid && (
        <Grid
          infiniteGrid
          cellSize={1}
          cellThickness={0.6}
          cellColor="#4d4d4d"
          sectionSize={5}
          sectionThickness={1}
          sectionColor="#5e5e5e"
          fadeDistance={80}
          fadeStrength={1.5}
          followCamera={false}
          side={DoubleSide} // stay visible when orbiting below the floor
          userData={{ editorOnly: true }}
        />
      )}

      <OrbitControls
        makeDefault
        enabled={!lookThrough}
        enableDamping
        dampingFactor={0.15}
        screenSpacePanning
        // Left-drag orbits, middle/right-drag pans, wheel zooms.
        mouseButtons={{ LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.PAN, RIGHT: MOUSE.PAN }}
      />

      {showGizmo && (
        <GizmoHelper alignment="top-right" margin={[64, 64]}>
          <GizmoViewport axisColors={["#ff3653", "#8adb00", "#2c8fff"]} labelColor="white" />
        </GizmoHelper>
      )}
    </Canvas>
  );
}
