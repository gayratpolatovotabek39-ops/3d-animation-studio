import {
  BufferAttribute,
  Matrix3,
  Matrix4,
  Vector3,
  type BufferGeometry,
  type Material,
  type Mesh,
  type Object3D,
  type SkinnedMesh,
} from "three";
import { poseAt } from "@/lib/animation";
import type { ClothSettings, SceneObject, Vec3, WeatherSettings } from "@/types/scene";

/**
 * Cloth (Kiyim fizikasi): clothes, capes and skirts of a character sway in
 * the wind and swing behind it when it moves or walks.
 *
 * - Each chosen part gets a "freedom" per vertex: the top (where the cloth is
 *   sewn on: shoulders, waist) is pinned, the hem moves the most.
 * - A damped spring follows the wind and the character's movement, simulated
 *   frame by frame from the start of the timeline, so the cloth lags behind,
 *   overshoots and settles like fabric, and renders identically every time.
 * - A vertex shader moves the vertices after skinning, plus a small ripple
 *   that travels along the fabric.
 * - "Subdivide" splits every triangle into four first, so the fabric bends
 *   smoothly instead of in big flat facets.
 */

export const DEFAULT_CLOTH: ClothSettings = { parts: [], strength: 1, stiffness: 0.4, pin: 0.15, subdivide: true };

/** Mesh parts of a model the user can choose from (name → triangle count). */
export function clothParts(root: Object3D): { name: string; tris: number }[] {
  const out = new Map<string, number>();
  root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh || !m.name || o.userData.editorOnly) return;
    const g = m.geometry;
    const tris = (g.index ? g.index.count : g.attributes.position.count) / 3;
    out.set(m.name, (out.get(m.name) ?? 0) + tris);
  });
  return [...out].map(([name, tris]) => ({ name, tris }));
}

// ---------- subdivision ----------

const subdivided = new WeakMap<BufferGeometry, BufferGeometry>();

/** Split each triangle into four (shared edge midpoints, so it stays smooth). Skin weights are merged. */
export function subdivide(geo: BufferGeometry): BufferGeometry {
  const cached = subdivided.get(geo);
  if (cached) return cached;
  const count = geo.attributes.position.count;
  const index = geo.index ? Array.from(geo.index.array) : Array.from({ length: count }, (_, i) => i);
  const names = Object.keys(geo.attributes);
  const data: Record<string, number[]> = {};
  for (const n of names) data[n] = Array.from(geo.attributes[n].array as ArrayLike<number>);
  const size = (n: string) => geo.attributes[n].itemSize;
  let next = count;
  const mids = new Map<number, number>();

  const mid = (a: number, b: number) => {
    const k = a < b ? a * 4294967 + b : b * 4294967 + a;
    let m = mids.get(k);
    if (m !== undefined) return m;
    m = next++;
    mids.set(k, m);
    const si = data.skinIndex, sw = data.skinWeight;
    for (const n of names) {
      const s = size(n);
      if (n === "skinIndex" || n === "skinWeight") continue;
      for (let c = 0; c < s; c++) data[n].push((data[n][a * s + c] + data[n][b * s + c]) / 2);
    }
    if (si && sw) {
      // Both ends' bone influences, halved, strongest four kept.
      const inf = new Map<number, number>();
      for (const v of [a, b])
        for (let c = 0; c < 4; c++) {
          const w = sw[v * 4 + c] / 2;
          if (w > 0) inf.set(si[v * 4 + c], (inf.get(si[v * 4 + c]) ?? 0) + w);
        }
      const top = [...inf].sort((x, y) => y[1] - x[1]).slice(0, 4);
      const total = top.reduce((t, x) => t + x[1], 0) || 1;
      for (let c = 0; c < 4; c++) {
        si.push(top[c]?.[0] ?? 0);
        sw.push((top[c]?.[1] ?? 0) / total);
      }
    }
    return m;
  };

  const out: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t], index[t + 1], index[t + 2]];
    const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
    out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }

  const res = geo.clone();
  for (const n of names) {
    const src = geo.attributes[n];
    const Arr = (src.array as Float32Array).constructor as new (len: number) => Float32Array;
    const arr = new Arr(data[n].length);
    arr.set(data[n]);
    res.setAttribute(n, new BufferAttribute(arr, src.itemSize, src.normalized));
  }
  res.setIndex(next > 65535 ? new BufferAttribute(new Uint32Array(out), 1) : new BufferAttribute(new Uint16Array(out), 1));
  res.morphAttributes = {};
  res.groups = geo.groups.map((g) => ({ ...g, start: g.start * 4, count: g.count * 4 }));
  res.computeBoundingBox();
  res.computeBoundingSphere();
  subdivided.set(geo, res);
  return res;
}

// ---------- the shader ----------

export interface ClothUniforms {
  uClothOffset: { value: Vector3 };
  uClothTime: { value: number };
  uClothFlutter: { value: number };
  uClothUnit: { value: number };
}

/** A copy of the material that moves vertices by their cloth freedom. */
function clothMaterial(mat: Material, u: ClothUniforms): Material {
  const m = mat.clone();
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute float clothW;
uniform vec3 uClothOffset; uniform float uClothTime; uniform float uClothFlutter; uniform float uClothUnit;`,
      )
      .replace(
        "#include <skinning_vertex>",
        `#include <skinning_vertex>
{
  // Phase travels down the fabric, so the hem ripples after the top.
  vec3 pm = position * uClothUnit;
  float ph = dot(pm, vec3(3.1, 2.3, 2.7)) * 2.0;
  vec3 ripple = vec3(sin(uClothTime * 6.0 + ph), sin(uClothTime * 5.1 + ph * 1.3) * 0.35, cos(uClothTime * 6.7 + ph * 0.8));
  transformed += (uClothOffset + ripple * uClothFlutter) * clothW;
}`,
      );
  };
  m.customProgramCacheKey = () => `cloth-${mat.uuid}`;
  return m;
}

/** Freedom per vertex: 0 at the top of the part (sewn on), 1 at the hem. */
function freedom(mesh: Mesh, geo: BufferGeometry, pin: number): Float32Array {
  const pos = geo.attributes.position;
  const v = new Vector3();
  mesh.updateWorldMatrix(true, false);
  const ys = new Float32Array(pos.count);
  let top = -Infinity, bottom = Infinity;
  for (let i = 0; i < pos.count; i++) {
    ys[i] = v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).y;
    top = Math.max(top, ys[i]);
    bottom = Math.min(bottom, ys[i]);
  }
  const span = Math.max(top - bottom, 1e-6);
  const out = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const d = (top - ys[i]) / span; // 0 top … 1 bottom
    const t = Math.min(1, Math.max(0, (d - pin) / Math.max(1 - pin, 1e-3)));
    out[i] = t * t * (3 - 2 * t);
  }
  return out;
}

interface Applied {
  mesh: Mesh;
  geometry: BufferGeometry;
  material: Material | Material[];
  uniforms: ClothUniforms;
}

/**
 * Turn the chosen parts of a model instance into cloth. Returns the per-part
 * uniforms (to drive every frame) and an undo function.
 */
export function applyCloth(root: Object3D, settings: ClothSettings) {
  const applied: Applied[] = [];
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || !settings.parts.includes(mesh.name)) return;
    const geometry = mesh.geometry;
    const material = mesh.material;
    let geo = settings.subdivide ? subdivide(geometry) : geometry;
    geo = geo.clone(); // own copy: the freedom depends on this instance's pin
    geo.setAttribute("clothW", new BufferAttribute(freedom(mesh, geo, settings.pin), 1));
    const uniforms: ClothUniforms = {
      uClothOffset: { value: new Vector3() },
      uClothTime: { value: 0 },
      uClothFlutter: { value: 0 },
      uClothUnit: { value: 1 },
    };
    mesh.geometry = geo;
    mesh.material = Array.isArray(material) ? material.map((m) => clothMaterial(m, uniforms)) : clothMaterial(material, uniforms);
    if ((mesh as SkinnedMesh).isSkinnedMesh) (mesh as SkinnedMesh).normalizeSkinWeights();
    applied.push({ mesh, geometry, material, uniforms });
  });
  return {
    parts: applied,
    undo: () => {
      for (const a of applied) {
        a.mesh.geometry.dispose();
        (Array.isArray(a.mesh.material) ? a.mesh.material : [a.mesh.material]).forEach((m) => m.dispose());
        a.mesh.geometry = a.geometry;
        a.mesh.material = a.material;
      }
    },
  };
}

// ---------- the motion ----------

const sims = new Map<string, { key: unknown[]; offsets: Vec3[] }>();

/**
 * World-space sway (metres) of the cloth at every frame: a damped spring
 * pulled by the wind (with gusts), dragged back by the character's movement
 * and swung by its steps while an animation plays.
 */
export function clothOffsets(obj: SceneObject & { strips?: { startFrame: number; length: number }[] }, settings: ClothSettings, weather: WeatherSettings, fps: number, frames: number): Vec3[] {
  const key = [obj.keyframes, obj.path, obj.strips, settings, weather, fps];
  const c = sims.get(obj.id);
  if (c && c.offsets.length > frames && c.key.every((k, i) => k === key[i])) return c.offsets;

  const a = (weather.windDirection * Math.PI) / 180;
  const wind = new Vector3(Math.sin(a), 0, Math.cos(a)).multiplyScalar(weather.wind);
  const k = 25 + 160 * settings.stiffness;
  const damp = 2 * Math.sqrt(k) * 0.3; // underdamped: a little overshoot, like fabric
  const dt = 1 / fps;
  const x = new Vector3(), v = new Vector3(), target = new Vector3(), vel = new Vector3(), acc = new Vector3();
  const prev = new Vector3(), cur = new Vector3(), fwd = new Vector3();
  const offsets: Vec3[] = [];
  const posAt = (f: number, out: Vector3) => {
    const p = poseAt(obj, f);
    const q = p?.position ?? obj.position;
    return out.set(q[0], q[1], q[2]);
  };
  posAt(0, prev);
  for (let f = 0; f <= frames; f++) {
    const t = f / fps;
    posAt(f, cur);
    vel.subVectors(cur, prev).divideScalar(dt);
    prev.copy(cur);
    const gust = 0.65 + 0.35 * Math.sin(t * 1.3) * Math.sin(t * 0.47 + 1);
    // Wind pushes, movement drags the cloth back (air resistance).
    target.copy(wind).multiplyScalar(0.22 * gust).addScaledVector(vel, -0.07);
    // Steps: while a clip plays, the hem swings forward and back with the gait.
    const walking = obj.strips?.some((s) => f >= s.startFrame && f <= s.startFrame + s.length);
    if (walking) {
      const yaw = poseAt(obj, f)?.rotation[1] ?? obj.rotation[1];
      fwd.set(Math.sin(yaw), 0, Math.cos(yaw));
      target.addScaledVector(fwd, Math.sin(t * Math.PI * 2 * 1.7) * 0.06);
      target.y += Math.abs(Math.sin(t * Math.PI * 2 * 1.7)) * 0.02;
    }
    target.multiplyScalar(settings.strength);
    // Spring step (semi-implicit Euler).
    acc.subVectors(target, x).multiplyScalar(k).addScaledVector(v, -damp);
    v.addScaledVector(acc, dt);
    x.addScaledVector(v, dt);
    const max = 0.6 * settings.strength;
    if (x.length() > max) x.setLength(max);
    offsets.push([x.x, x.y, x.z]);
  }
  sims.set(obj.id, { key, offsets });
  return offsets;
}

const m3 = new Matrix3();
const inv = new Matrix4();
const local = new Vector3();

/** Push this frame's sway into the parts' shaders (converted to each part's own space). */
export function driveCloth(parts: { mesh: Mesh; uniforms: ClothUniforms }[], offset: Vec3, time: number, wind: number, strength: number) {
  for (const { mesh, uniforms } of parts) {
    mesh.updateWorldMatrix(true, false);
    inv.copy(mesh.matrixWorld).invert();
    m3.setFromMatrix4(inv);
    local.set(offset[0], offset[1], offset[2]).applyMatrix3(m3);
    uniforms.uClothOffset.value.copy(local);
    // Metres per local unit (FBX parts are often in centimetres).
    const unit = new Vector3(1, 0, 0).applyMatrix3(m3).length();
    uniforms.uClothUnit.value = unit > 0 ? 1 / unit : 1;
    uniforms.uClothFlutter.value = (0.012 + wind * 0.025) * strength * unit;
    uniforms.uClothTime.value = time;
  }
}
