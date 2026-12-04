"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Color, DoubleSide, Matrix4, Object3D, PlaneGeometry, type InstancedMesh, type Material, type Mesh } from "three";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import type { WeatherSettings } from "@/types/scene";

/**
 * Wind (ported from Chizma Sahna's 06b_wind): plants bend in a vertex shader,
 * so swaying costs almost nothing. Trees lean slowly (0.45 Hz) while their
 * leaves rustle; grass uses a fast spring (1.4 Hz),
 * plus gusts and a travelling wave. Time is the
 * timeline time, so video renders sway exactly like the viewport.
 */
const uniforms = {
  uWindTime: { value: 0 },
  uWindStrength: { value: 0.5 },
  uWindDir: { value: [0.7, 0.7] as [number, number] },
};

/** Materials already looked at (patched, or known not to be plants). */
const patched = new WeakSet<Material>();

/**
 * How a tree material moves. Real trees don't swing as one stiff piece: the
 * trunk barely leans, while leaves and twigs rustle on their own.
 *   trunk  → only a slight lean that grows with height
 *   leaves → the lean plus a small local rustle
 *   vc     → procedural trees (one mesh, vertex colors): green parts rustle
 */
type TreePart = "trunk" | "leaves" | "vc";
const LEAFY_NAME = /leaf|leav|foliage|branch|needle|treetop|crown|canopy|frond/i;

function treePart(mat: Material): TreePart {
  if ((mat as Material & { vertexColors?: boolean }).vertexColors) return "vc";
  if (mat.transparent || mat.alphaTest > 0 || LEAFY_NAME.test(mat.name)) return "leaves";
  return "trunk";
}

const WIND_HEAD = `vec4 windWorld = modelMatrix * vec4(transformed, 1.0);
#ifdef USE_INSTANCING
windWorld = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
#endif
float windH = max(windWorld.y, 0.0);
float windPhase = dot(windWorld.xz, uWindDir) * 0.35;
float gust = 0.6 + 0.4 * sin(uWindTime * 0.31 + windPhase * 0.5);`;

const WIND_TAIL = `vec4 mvPosition = viewMatrix * windWorld;
gl_Position = projectionMatrix * mvPosition;`;

function treeShader(part: TreePart) {
  const leafWeight =
    part === "leaves" ? "1.0"
    : part === "trunk" ? "0.0"
    // Green-dominant vertex colors are foliage, brown ones bark.
    : "clamp((color.g - max(color.r, color.b)) * 6.0, 0.0, 1.0)";
  return `${WIND_HEAD}
// Slow lean of the whole tree: tiny at the bottom, ~10 cm at the top of a 7 m tree.
float sway = sin(uWindTime * 6.2832 * 0.45 - windPhase) * 0.5 + 0.5;
windWorld.xz += uWindDir * (uWindStrength * gust * sway * windH * windH * 0.004);
// Leaves rustle locally; neighbouring leaves move together, so clusters flutter.
float leafW = ${part === "vc" ? "0.0;\n#ifdef USE_COLOR\nleafW = " + leafWeight + ";\n#endif\n" : leafWeight + ";"}
vec3 wp = windWorld.xyz;
vec3 rustle = vec3(
  sin(uWindTime * 5.3 + wp.x * 3.7 + wp.y * 2.9),
  sin(uWindTime * 6.1 + wp.y * 3.3 + wp.z * 2.1) * 0.6,
  sin(uWindTime * 4.7 + wp.z * 3.9 + wp.x * 2.3));
windWorld.xyz += rustle * uWindStrength * (0.5 + 0.5 * gust) * 0.045 * leafW * clamp(windH * 0.5, 0.0, 1.0);
${WIND_TAIL}`;
}

const GRASS_SHADER = `${WIND_HEAD}
float sway = sin(uWindTime * 6.2832 * 1.4 - windPhase) * 0.5 + 0.5;
float flutter = sin(uWindTime * 9.0 + windWorld.x * 3.1 + windWorld.z * 2.3) * 0.15;
windWorld.xz += uWindDir * (uWindStrength * gust * (sway + flutter) * windH * windH * 0.25);
${WIND_TAIL}`;

function patchMaterial(mat: Material, kind: "tree" | "grass") {
  if (patched.has(mat)) return;
  patched.add(mat);
  const part = kind === "tree" ? treePart(mat) : null;
  const body = part ? treeShader(part) : GRASS_SHADER;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uWindTime; uniform float uWindStrength; uniform vec2 uWindDir;`,
      )
      .replace("#include <project_vertex>", body);
  };
  mat.customProgramCacheKey = () => `wind-${kind}-${part ?? ""}`;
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
