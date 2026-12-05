"use client";

import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BackSide,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  Mesh,
  Vector3,
} from "three";
import { fbm, TERRAIN_SIZE, terrainHeight } from "@/lib/environment/landscape";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import type { LandscapeSettings } from "@/types/scene";

/**
 * 🏞 Stylized landscape (Tunic / Lost Ember style): gradient sky with a soft
 * cloud band, rolling hills around a flat stage, and GPU-instanced grass that
 * bends in the wind. The grass is split into 10 m tiles, so tiles outside the
 * view are skipped (frustum culling) and density drops with distance.
 */
export function Landscape() {
  const L = useSceneStore((s) => s.world.landscape);
  if (!L?.enabled) return null;
  return (
    <>
      <Sky L={L} />
      <Terrain L={L} />
      {L.grass && <Grass L={L} />}
    </>
  );
}

const noRaycast = () => {};

// ---------------------------------------------------------------- sky

const SKY_VERT = `varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww; // always at the far plane
}`;

const SKY_FRAG = `uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uCloud; uniform float uClouds; uniform float uTime;
varying vec3 vDir;
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += vn(p) * a; p *= 2.03; a *= 0.5; } return s; }
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uHorizon, uTop, smoothstep(-0.02, 0.55, h));
  // Below the horizon: the haze colour (hidden by the hills anyway).
  col = mix(uHorizon * 0.92, col, smoothstep(-0.15, 0.0, h));
  // A soft, painterly cloud band just above the horizon, drifting slowly.
  vec2 uv = d.xz / (max(h, 0.0) + 0.22) * 1.6 + vec2(uTime * 0.004, 0.0);
  float n = fbm(uv);
  float band = smoothstep(0.0, 0.12, h) * (1.0 - smoothstep(0.18, 0.42, h));
  col = mix(col, uCloud, band * smoothstep(0.42, 0.72, n) * uClouds);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Shared by the one sky (module-level, so effects may update them). */
const skyUniforms = {
  uTop: { value: new Color() },
  uHorizon: { value: new Color() },
  uCloud: { value: new Color() },
  uClouds: { value: 0.6 },
  uTime: { value: 0 },
};

function skyDome(geometry: SphereGeometry, material: ShaderMaterial) {
  const m = new Mesh(geometry, material);
  m.renderOrder = -1000;
  m.frustumCulled = false;
  m.raycast = noRaycast;
  // The dome travels with the camera, so it never gets closer; clouds drift with the timeline.
  m.onBeforeRender = (_r, _s, camera) => {
    m.position.copy(camera.position);
    m.updateMatrixWorld();
    const ed = useEditorStore.getState();
    skyUniforms.uTime.value = ed.currentFrame / ed.fps;
  };
  return m;
}

function Sky({ L }: { L: LandscapeSettings }) {
  const geometry = useMemo(() => new SphereGeometry(500, 48, 24), []);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        side: BackSide,
        depthWrite: false,
        fog: false,
        uniforms: skyUniforms,
      }),
    [],
  );
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  useEffect(() => {
    skyUniforms.uTop.value.set(L.skyTop);
    skyUniforms.uHorizon.value.set(L.skyHorizon);
    skyUniforms.uCloud.value.set(L.cloudColor);
    skyUniforms.uClouds.value = L.clouds;
  }, [L.skyTop, L.skyHorizon, L.cloudColor, L.clouds]);

  const mesh = useMemo(() => skyDome(geometry, material), [geometry, material]);

  return <primitive object={mesh} />;
}

// ---------------------------------------------------------------- terrain

function Terrain({ L }: { L: LandscapeSettings }) {
  const { hills, flatRadius, seed, grassBase, grassTip } = L;
  const geometry = useMemo(() => {
    const g = new PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, 240, 240);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, terrainHeight(pos.getX(i), pos.getZ(i), { hills, flatRadius, seed }));
    g.computeVertexNormals();
    // Ground colour: the grass colours in soft patches (far fields read as grass).
    const col = new Float32Array(pos.count * 3);
    const base = new Color(grassBase), tip = new Color(grassTip), c = new Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const n = fbm(x * 0.06, z * 0.06, seed + 9) * 0.5 + 0.5;
      const stripe = Math.sin((x + z) * 0.35 + fbm(x * 0.02, z * 0.02, seed) * 4) * 0.06;
      c.copy(base).lerp(tip, Math.min(1, Math.max(0, 0.2 + n * 0.35 + stripe)));
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute("color", new Float32BufferAttribute(col, 3));
    return g;
  }, [hills, flatRadius, seed, grassBase, grassTip]);

  const material = useMemo(() => new MeshLambertMaterial({ vertexColors: true }), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);

  return <mesh geometry={geometry} material={material} receiveShadow userData={{ landscape: true }} />;
}

// ---------------------------------------------------------------- grass

/** One blade, 1 m tall: tapered, slightly curved, normals up (soft, even shading like painted grass). */
function bladeGeometry() {
  const levels = [0, 0.35, 0.7];
  const half = [0.5, 0.4, 0.24];
  const w = 0.06;
  const p: number[] = [], h: number[] = [], n: number[] = [];
  levels.forEach((y, i) => {
    const z = 0.12 * y * y;
    p.push(-half[i] * w, y, z, half[i] * w, y, z);
    h.push(y, y);
  });
  p.push(0, 1, 0.12);
  h.push(1);
  for (let i = 0; i < 7; i++) n.push(0, 1, 0);
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(p, 3));
  g.setAttribute("normal", new Float32BufferAttribute(n, 3));
  g.setAttribute("aH", new Float32BufferAttribute(h, 1));
  g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6]);
  return g;
}

const grassUniforms = {
  uGTime: { value: 0 },
  uGStrength: { value: 0.5 },
  uGDir: { value: [0.7, 0.7] as [number, number] },
  uGBase: { value: new Color() },
  uGTip: { value: new Color() },
};

function grassMaterial() {
  const m = new MeshLambertMaterial({ side: DoubleSide });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, grassUniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uGTime; uniform float uGStrength; uniform vec2 uGDir;
attribute float aH; varying float vGH;`,
      )
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGH = aH;")
      .replace(
        "#include <project_vertex>",
        `vec4 gw = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
float bladeLen = length(instanceMatrix[1].xyz);
float ph = dot(gw.xz, uGDir) * 0.35;
float gust = 0.6 + 0.4 * sin(uGTime * 0.31 + ph * 0.5);
float sway = sin(uGTime * 6.2832 * 1.1 - ph) * 0.5 + 0.5;
float flutter = sin(uGTime * 7.0 + gw.x * 2.1 + gw.z * 1.7) * 0.25;
float bend = aH * aH * bladeLen;
gw.xz += uGDir * (0.12 + uGStrength * gust * (sway + flutter)) * bend * 0.55;
gw.y -= bend * 0.06 * uGStrength;
vec4 mvPosition = viewMatrix * gw;
gl_Position = projectionMatrix * mvPosition;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uGBase; uniform vec3 uGTip; varying float vGH;")
      .replace(
        "vec4 diffuseColor = vec4( diffuse, opacity );",
        "vec4 diffuseColor = vec4( mix(uGBase, uGTip, smoothstep(0.0, 1.0, vGH)), opacity );",
      )
      // Both sides of a blade face up (a double-sided material would flip the
      // back side's normal down and paint it black).
      .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize( vNormal );");
  };
  m.customProgramCacheKey = () => "landscape-grass";
  return m;
}

/** Deterministic random numbers. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TILE = 10;
/** Upper limit on blades, so a big radius can't stall the GPU. */
const MAX_BLADES = 140_000;

function Grass({ L }: { L: LandscapeSettings }) {
  const geometry = useMemo(() => bladeGeometry(), []);
  const material = useMemo(() => grassMaterial(), []);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  const { grassDensity, grassHeight, grassRadius, hills, flatRadius, seed } = L;
  const tiles = useMemo(() => {
    const R = Math.max(TILE, grassRadius);
    const n = Math.ceil(R / TILE);
    const falloff = (d: number) => (d < R * 0.35 ? 1 : 1 - ((d - R * 0.35) / (R * 0.65)) * 0.85);
    const plan: { cx: number; cz: number; count: number }[] = [];
    for (let i = -n; i < n; i++)
      for (let j = -n; j < n; j++) {
        const cx = (i + 0.5) * TILE, cz = (j + 0.5) * TILE;
        const d = Math.max(0, Math.hypot(cx, cz) - TILE * 0.7);
        if (d > R) continue;
        plan.push({ cx, cz, count: Math.round(grassDensity * TILE * TILE * Math.max(0, falloff(d))) });
      }
    const total = plan.reduce((s, t) => s + t.count, 0);
    const k = total > MAX_BLADES ? MAX_BLADES / total : 1;

    const shape = { hills, flatRadius, seed };
    const m = new Matrix4(), q = new Quaternion(), e = new Vector3(), s = new Vector3(), p = new Vector3(), up = new Vector3(0, 1, 0);
    const tilt = new Quaternion(), c = new Color();
    return plan.flatMap(({ cx, cz, count }, ti) => {
      const want = Math.round(count * k);
      if (!want) return [];
      const mesh = new InstancedMesh(geometry, material, want);
      const rand = rng(seed * 7919 + ti * 104729);
      let placed = 0;
      for (let b = 0; b < want; b++) {
        const x = cx + (rand() - 0.5) * TILE, z = cz + (rand() - 0.5) * TILE;
        if (Math.hypot(x, z) > R) continue;
        p.set(x, terrainHeight(x, z, shape), z);
        q.setFromAxisAngle(up, rand() * Math.PI * 2);
        e.set(rand() - 0.5, 0, rand() - 0.5).normalize();
        tilt.setFromAxisAngle(e, (rand() - 0.5) * 0.4);
        q.premultiply(tilt);
        // Clumps: taller, lighter patches and shorter, darker ones.
        const clump = fbm(x * 0.15, z * 0.15, seed + 3) * 0.5 + 0.5;
        const hgt = grassHeight * (0.55 + rand() * 0.55 + clump * 0.45);
        const wid = 0.8 + rand() * 0.6;
        s.set(wid, hgt, wid);
        m.compose(p, q, s);
        mesh.setMatrixAt(placed, m);
        const shade = 0.78 + clump * 0.25 + (rand() - 0.5) * 0.12;
        mesh.setColorAt(placed, c.setRGB(shade, shade * (0.98 + rand() * 0.04), shade));
        placed++;
      }
      mesh.count = placed;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.receiveShadow = true;
      mesh.raycast = noRaycast;
      mesh.userData.landscape = true;
      return [mesh];
    });
  }, [geometry, material, grassDensity, grassHeight, grassRadius, hills, flatRadius, seed]);
  useEffect(() => () => tiles.forEach((t) => t.dispose()), [tiles]);

  useEffect(() => {
    grassUniforms.uGBase.value.set(L.grassBase);
    grassUniforms.uGTip.value.set(L.grassTip);
  }, [L.grassBase, L.grassTip]);

  // Wind from the Weather settings; time is the timeline time, so video renders match the viewport.
  useFrame(() => {
    const ed = useEditorStore.getState();
    const w = useSceneStore.getState().world.weather;
    grassUniforms.uGTime.value = ed.currentFrame / ed.fps;
    grassUniforms.uGStrength.value = w?.wind ?? 0.5;
    const a = ((w?.windDirection ?? 45) * Math.PI) / 180;
    grassUniforms.uGDir.value = [Math.sin(a), Math.cos(a)];
  });

  return (
    <group>
      {tiles.map((t) => (
        <primitive key={t.uuid} object={t} />
      ))}
    </group>
  );
}
