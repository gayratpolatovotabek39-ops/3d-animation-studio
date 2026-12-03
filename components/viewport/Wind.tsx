"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Color, DoubleSide, Matrix4, Object3D, PlaneGeometry, type InstancedMesh, type Material, type Mesh } from "three";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import type { WeatherSettings } from "@/types/scene";

/**
 * Wind (ported from Chizma Sahna's 06b_wind): plants bend in a vertex shader,
 * so swaying costs almost nothing. Trees use a slow spring (0.45 Hz),
 * grass a fast one (1.4 Hz), plus gusts and a travelling wave. Time is the
 * timeline time, so video renders sway exactly like the viewport.
 */
const uniforms = {
  uWindTime: { value: 0 },
  uWindStrength: { value: 0.5 },
  uWindDir: { value: [0.7, 0.7] as [number, number] },
};

/** Materials already looked at (patched, or known not to be plants). */
const patched = new WeakSet<Material>();

function patchMaterial(mat: Material, kind: "tree" | "grass") {
  if (patched.has(mat)) return;
  patched.add(mat);
  const freq = kind === "tree" ? "0.45" : "1.4";
  const amount = kind === "tree" ? "0.035" : "0.25";
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uWindTime; uniform float uWindStrength; uniform vec2 uWindDir;`,
      )
      .replace(
        "#include <project_vertex>",
        `vec4 windWorld = modelMatrix * vec4(transformed, 1.0);
#ifdef USE_INSTANCING
windWorld = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
#endif
float windH = max(windWorld.y, 0.0);
float windPhase = dot(windWorld.xz, uWindDir) * 0.35;
float gust = 0.6 + 0.4 * sin(uWindTime * 0.31 + windPhase * 0.5);
float sway = sin(uWindTime * 6.2832 * ${freq} - windPhase) * 0.5 + 0.5;
float flutter = sin(uWindTime * 9.0 + windWorld.x * 3.1 + windWorld.z * 2.3) * 0.15;
float bend = uWindStrength * gust * (sway + flutter) * windH * windH * ${amount};
windWorld.xz += uWindDir * bend;
vec4 mvPosition = viewMatrix * windWorld;
gl_Position = projectionMatrix * mvPosition;`,
      );
  };
  mat.customProgramCacheKey = () => `wind-${kind}`;
  mat.needsUpdate = true;
}

function plantKind(o: Object3D): "tree" | "grass" | null {
  for (let p: Object3D | null = o; p; p = p.parent) {
    const k = p.userData?.plant;
    if (k === "tree" || k === "grass") return k;
  }
  return null;
}

const defaultWeather: WeatherSettings = { type: "clear", intensity: 0.6, wind: 0.5, windDirection: 45 };

/** Drives plant sway and (optionally) flying leaves. */
export function Wind() {
  const w = useSceneStore((s) => s.world.weather) ?? defaultWeather;
  const scene = useThree((s) => s.scene);
  const order = useSceneStore((s) => s.order);
  const invalidate = useThree((s) => s.invalidate);

  // Patch plant materials whenever objects change (models load asynchronously, so re-check each frame cheaply).
  useFrame(() => {
    const ed = useEditorStore.getState();
    uniforms.uWindTime.value = ed.currentFrame / ed.fps;
    uniforms.uWindStrength.value = w.wind;
    const a = (w.windDirection * Math.PI) / 180;
    uniforms.uWindDir.value = [Math.sin(a), Math.cos(a)];
    scene.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      if (mats.every((m) => patched.has(m))) return; // also catches materials recreated later
      const kind = plantKind(mesh);
      if (!kind) {
        mats.forEach((m) => patched.add(m)); // not a plant: never look again
        return;
      }
      mats.forEach((m) => patchMaterial(m, kind));
    });
  });
  useEffect(() => invalidate(), [w, order, invalidate]);

  return w.leaves ? <Leaves w={w} /> : null;
}

/** Deterministic random. */
function rand(i: number) {
  const x = Math.sin(i * 91.7 + 47.3) * 43758.5453;
  return x - Math.floor(x);
}

const LEAF_COUNT = 160;
const AREA = 30;
const COLORS = ["#c8761e", "#a8451b", "#d9a62e", "#7a8f2a", "#b55a1a"];

/** Leaves carried by the wind, tumbling as they go. */
function Leaves({ w }: { w: WeatherSettings }) {
  const ref = useRef<InstancedMesh>(null);
  const geometry = useMemo(() => new PlaneGeometry(0.09, 0.06), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const camera = useThree((s) => s.camera);

  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    const c = new Color();
    for (let i = 0; i < LEAF_COUNT; i++) m.setColorAt(i, c.set(COLORS[i % COLORS.length]));
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, []);

  useFrame(() => {
    const m = ref.current;
    if (!m) return;
    const ed = useEditorStore.getState();
    const t = ed.currentFrame / ed.fps;
    const a = (w.windDirection * Math.PI) / 180;
    const speed = 0.6 + w.wind * 2.2;
    const dummy = new Object3D();
    const mat = new Matrix4();
    const mod = (v: number, n: number) => ((v % n) + n) % n;
    const cx = camera.position.x - AREA / 2;
    const cz = camera.position.z - AREA / 2;
    for (let i = 0; i < LEAF_COUNT; i++) {
      const travel = t * speed * (0.7 + rand(i) * 0.6);
      const x = cx + mod(rand(i + 1) * AREA + Math.sin(a) * travel - cx, AREA);
      const z = cz + mod(rand(i + 2) * AREA + Math.cos(a) * travel - cz, AREA);
      const y = 0.2 + mod(rand(i + 3) * 6 - t * 0.35 + Math.sin(t * 1.7 + i) * 0.4, 6);
      dummy.position.set(x, y, z);
      dummy.rotation.set(t * (2 + rand(i + 4) * 3), t * (1 + rand(i + 5) * 2), t * rand(i + 6) * 4);
      dummy.updateMatrix();
      mat.copy(dummy.matrix);
      m.setMatrixAt(i, mat);
    }
    m.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={ref} args={[geometry, undefined, LEAF_COUNT]} frustumCulled={false} castShadow>
      <meshStandardMaterial side={DoubleSide} roughness={0.8} />
    </instancedMesh>
  );
}
