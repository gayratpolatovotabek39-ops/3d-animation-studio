"use client";

import { useEffect, useMemo, useRef, type RefObject } from "react";
import { Canvas, useFrame, useThree, type RootState } from "@react-three/fiber";
import { registerThree } from "@/lib/render/exporter";
import { BloomRenderer } from "@/lib/render/bloom";
import {
  AdaptiveDpr,
  Environment,
  GizmoHelper,
  GizmoViewport,
  Grid,
  Lightformer,
  OrbitControls,
} from "@react-three/drei";
import { DoubleSide, MOUSE, Vector2 } from "three";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";
import { BoxSelect } from "./BoxSelect";
import { PerfGovernor } from "./PerfGovernor";
import { CameraView } from "./SceneCamera";
import { SceneObjects } from "./SceneObjects";
import { Trajectories } from "./Trajectories";
import { BrushTool } from "./BrushTool";
import { Weather } from "./Weather";
import { Wind } from "./Wind";
import { Landscape } from "./Landscape";
import { useChainStore } from "@/store/chainStore";
import { useMeshEditStore } from "@/store/meshEditStore";
import { MeshEditToolbar } from "./MeshEditToolbar";
import { ModeSwitcher } from "./ModeSwitcher";
import { ViewNavigation } from "./ViewNavigation";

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

/**
 * Bloom and grading post-processing. Mounted only while one of them is on:
 * its priority-1 useFrame takes over rendering from R3F, so with both off
 * nothing changes.
 */
function BloomPass() {
  const gl = useThree((s) => s.gl);
  const bloom = useMemo(() => new BloomRenderer(gl), [gl]);
  const buf = useMemo(() => new Vector2(), []);
  const invalidate = useThree((s) => s.invalidate);
  const settings = useSceneStore((s) => s.world.bloom);
  const grade = useSceneStore((s) => s.world.grade);

  useEffect(() => () => bloom.dispose(), [bloom]);
  useEffect(() => invalidate(), [settings, grade, invalidate]);
  // Draw once more right after mounting, when the passes have their real size.
  useEffect(() => {
    const t = setTimeout(() => invalidate(), 60);
    return () => clearTimeout(t);
  }, [invalidate]);

  useFrame(({ scene, camera }) => {
    const w = useSceneStore.getState().world;
    const ed = useEditorStore.getState();
    gl.getDrawingBufferSize(buf);
    bloom.render(scene, camera, buf.x, buf.y, w.bloom, w.grade, ed.currentFrame / ed.fps);
  }, 1);
  return null;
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

/** Hands the R3F state getter to UI that lives outside the canvas (box select). */
function ThreeGetter({ targetRef }: { targetRef: RefObject<(() => RootState) | null> }) {
  const get = useThree((s) => s.get);
  useEffect(() => {
    targetRef.current = get;
    return () => {
      targetRef.current = null;
    };
  }, [get, targetRef]);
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
  const bloomOn = useSceneStore((s) => !!s.world.bloom?.enabled || !!s.world.grade?.enabled);
  // The landscape has its own ground: the editor grid and shadow floor would fight with it.
  const landscapeOn = useSceneStore((s) => !!s.world.landscape?.enabled);
  const three = useRef<(() => RootState) | null>(null);

  return (
    <div className="relative h-full w-full">
      <Canvas
        shadows
        // Editor scenes are mostly static: only render when something changes.
        frameloop="demand"
        // Sharp but not 4K-heavy; drops further while the view moves (PerfGovernor).
        dpr={[1, 1.5]}
        performance={{ min: 0.5, debounce: 250 }}
        camera={{ position: [6, 4.5, 6], fov: 45, near: 0.1, far: 1000 }}
        // Clicking empty space deselects (R3F only fires this for clicks, not orbit drags).
        // Shift+click on empty space keeps the selection.
        onPointerMissed={(e) => {
          const sel = useSelectionStore.getState();
          // Placing or posing bones: a click that misses the object keeps working on it.
          if (useChainStore.getState().mode || useMeshEditStore.getState().objectId) return;
          if (!sel.isTransforming && !e.shiftKey) sel.select(null);
        }}
      >
        <RenderBridge />
        <AdaptiveDpr />
        <PerfGovernor />
        <ThreeGetter targetRef={three} />
        <CameraView />
        <World />
        <SceneObjects />
        <Trajectories />
        <BrushTool />
        <Weather />
        <Wind />
        <Landscape />
        {!landscapeOn && <ShadowCatcher />}
        {bloomOn && <BloomPass />}

        {showGrid && !landscapeOn && (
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
        <ViewNavigation />

        {showGizmo && (
          // With bloom on, BloomPass draws the scene (priority 1); the gizmo then only overlays (priority 2).
          <GizmoHelper key={bloomOn ? "fx" : "plain"} alignment="top-right" margin={[64, 64]} renderPriority={bloomOn ? 2 : 1}>
            <GizmoViewport axisColors={["#ff3653", "#8adb00", "#2c8fff"]} labelColor="white" />
          </GizmoHelper>
        )}
      </Canvas>
      <BoxSelect three={three} />
      <ModeSwitcher />
      <MeshEditToolbar />
    </div>
  );
}
