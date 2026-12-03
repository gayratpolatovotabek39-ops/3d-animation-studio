import {
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  IcosahedronGeometry,
  SphereGeometry,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/**
 * Procedural low-poly environment assets (trees, rocks, grass…).
 * Each one is a single merged geometry with vertex colors, so it is one draw
 * call, needs no downloads, and still works with the normal material system
 * (the material color tints the vertex colors; white = original colors).
 * Origins sit on the ground (y = 0).
 */
export type EnvAssetType = "pine" | "oak" | "bush" | "rock" | "grass" | "flowers";

export const ENV_ASSET_TYPES: EnvAssetType[] = ["pine", "oak", "bush", "rock", "grass", "flowers"];

export const ENV_ASSET_LABELS: Record<EnvAssetType, string> = {
  pine: "Pine Tree",
  oak: "Oak Tree",
  bush: "Bush",
  rock: "Rock",
  grass: "Grass",
  flowers: "Flowers",
};

export function isEnvAsset(type: string): type is EnvAssetType {
  return (ENV_ASSET_TYPES as string[]).includes(type);
}

// ---------- helpers ----------

/** Small deterministic PRNG so assets look the same every load. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth function of position: shared vertices move identically, so no cracks. */
function lumpy(g: BufferGeometry, amount: number, freq: number, phase = 0) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n =
      Math.sin(x * freq * 1.3 + phase) * Math.cos(z * freq * 1.1 + phase * 0.7) * 0.6 +
      Math.sin(y * freq * 1.7 + phase * 1.9) * 0.4;
    const k = 1 + n * amount;
    p.setXYZ(i, x * k, y * k, z * k);
  }
  return g;
}

/**
 * Prepare a part for merging: non-indexed (flat low-poly shading), placed,
 * and painted with a vertical color gradient.
 */
function part(g: BufferGeometry, pos: [number, number, number], bottom: string, top = bottom) {
  const geo = g.index ? g.toNonIndexed() : g;
  geo.translate(...pos);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox!;
  const a = new Color(bottom), b = new Color(top), c = new Color();
  const p = geo.attributes.position;
  const colors = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const t = max.y > min.y ? (p.getY(i) - min.y) / (max.y - min.y) : 0;
    c.copy(a).lerp(b, t).toArray(colors, i * 3);
  }
  geo.setAttribute("color", new Float32BufferAttribute(colors, 3));
  return geo;
}

function merge(parts: BufferGeometry[]) {
  const g = mergeGeometries(parts);
  if (!g) throw new Error("Could not merge environment asset geometry");
  g.computeBoundingSphere();
  return g;
}

// ---------- builders ----------

function buildPine() {
  const parts = [part(new CylinderGeometry(0.1, 0.16, 1, 7), [0, 0.5, 0], "#4a2f1d", "#5c3a22")];
  const tiers: [number, number, number][] = [
    [1.1, 1.5, 1.45],
    [0.85, 1.25, 2.15],
    [0.6, 1.05, 2.8],
  ];
  tiers.forEach(([r, h, y], i) =>
    parts.push(part(lumpy(new ConeGeometry(r, h, 9, 2), 0.08, 3, i), [0, y, 0], "#1f4d2b", "#3f7f45")),
  );
  return merge(parts);
}

function buildOak() {
  const parts = [part(new CylinderGeometry(0.16, 0.26, 1.7, 8), [0, 0.85, 0], "#4a3020", "#6b4a2e")];
  const blobs: [number, number, number, number][] = [
    [0.95, 0, 2.3, 0],
    [0.7, 0.65, 2.0, 0.25],
    [0.72, -0.6, 2.05, -0.3],
    [0.65, 0.1, 2.85, -0.15],
    [0.6, -0.15, 2.1, 0.65],
  ];
  blobs.forEach(([r, x, y, z], i) =>
    parts.push(part(lumpy(new IcosahedronGeometry(r, 1), 0.12, 2.5, i * 1.7), [x, y, z], "#2f5f26", "#6a9a3a")),
  );
  return merge(parts);
}

function buildBush() {
  const blobs: [number, number, number, number][] = [
    [0.5, 0, 0.42, 0],
    [0.4, 0.42, 0.34, 0.12],
    [0.38, -0.38, 0.33, -0.1],
    [0.34, 0.05, 0.36, 0.42],
  ];
  return merge(
    blobs.map(([r, x, y, z], i) =>
      part(lumpy(new IcosahedronGeometry(r, 1), 0.14, 3.5, i * 2.3), [x, y, z], "#2a5224", "#5d8f38"),
    ),
  );
}

function buildRock() {
  const g = lumpy(new IcosahedronGeometry(0.6, 1), 0.22, 2.2, 0.8);
  g.scale(1.25, 0.75, 1);
  // Flatten the underside so it sits on the ground.
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) < -0.18) p.setY(i, -0.18);
  return merge([part(g, [0, 0.18, 0], "#5d5a55", "#8f8b84")]);
}

/** A patch of grass blades (each blade is one bent triangle pair). */
function grassBlades(count: number, radius: number, height: number, seed: number) {
  const rand = rng(seed);
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], col: number[] = [];
  const base = new Color("#2d5a1e"), tip = new Color("#8fc456"), c = new Color();
  for (let i = 0; i < count; i++) {
    const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * radius;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const h = height * (0.6 + rand() * 0.6), w = 0.035 + rand() * 0.02;
    const yaw = rand() * Math.PI, bend = (rand() - 0.5) * 0.35;
    const cx = Math.cos(yaw), cz = Math.sin(yaw); // blade width direction
    const bx = -cz * bend, bz = cx * bend; // tip leans sideways
    const v = [
      [x - cx * w, 0, z - cz * w],
      [x + cx * w, 0, z + cz * w],
      [x + cx * w * 0.5 + bx * 0.5, h * 0.55, z + cz * w * 0.5 + bz * 0.5],
      [x - cx * w * 0.5 + bx * 0.5, h * 0.55, z - cz * w * 0.5 + bz * 0.5],
      [x + bx, h, z + bz],
    ];
    const tris = [0, 1, 2, 0, 2, 3, 3, 2, 4];
    for (const k of tris) {
      pos.push(...v[k]);
      nrm.push(0, 1, 0); // up-facing normals: blades light evenly like a lawn
      uv.push(k % 2, v[k][1] / h);
      c.copy(base).lerp(tip, v[k][1] / h).toArray(col, col.length);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new Float32BufferAttribute(nrm, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new Float32BufferAttribute(col, 3));
  return g;
}

function buildGrass() {
  return merge([grassBlades(90, 0.7, 0.45, 7)]);
}

function buildFlowers() {
  const rand = rng(21);
  const parts = [grassBlades(45, 0.6, 0.35, 11)];
  const petals = ["#ffd23f", "#ff6b9a", "#ffffff", "#b38cff", "#ff8a3d"];
  for (let i = 0; i < 9; i++) {
    const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * 0.5, h = 0.35 + rand() * 0.2;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    parts.push(part(new CylinderGeometry(0.012, 0.012, h, 4), [x, h / 2, z], "#3c6e2a"));
    const color = petals[i % petals.length];
    parts.push(part(new SphereGeometry(0.06, 6, 4), [x, h, z], color, color));
  }
  return merge(parts);
}

const BUILDERS: Record<EnvAssetType, () => BufferGeometry> = {
  pine: buildPine,
  oak: buildOak,
  bush: buildBush,
  rock: buildRock,
  grass: buildGrass,
  flowers: buildFlowers,
};

// Built once and shared by every instance of that asset.
const cache = new Map<EnvAssetType, BufferGeometry>();

export function getEnvGeometry(type: EnvAssetType): BufferGeometry {
  let g = cache.get(type);
  if (!g) {
    g = BUILDERS[type]();
    cache.set(type, g);
  }
  return g;
}
