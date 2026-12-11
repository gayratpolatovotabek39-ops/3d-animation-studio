/**
 * Large synthetic skinned meshes for the stress run (npm run stress).
 * Not used by the app.
 *
 * A left/right symmetric sheet (x from −1 to 1) split into two halves that
 * share the x = 0 column as seam twins (same position, own vertex, like a UV
 * seam), skinned to a spine and mirrored ".L"/".R" limb bones, 4 influences
 * per vertex. A fixed share of vertices get typical defects.
 */
import { Bone, BufferAttribute, BufferGeometry, Group, Matrix4, MeshStandardMaterial, Skeleton, SkinnedMesh } from "three";

export interface StressMeshOptions {
  /** About this many vertices. */
  vertices: number;
  /** Mirrored limb bone pairs (bones = 1 + 2 × pairs). Default 12. */
  pairs?: number;
  /** Share of vertices with defects, 0–1. Default 0.01. */
  defects?: number;
  /** Weight storage. Default Float32 (as most GLB / FBX files). */
  weights?: "float32" | "uint16" | "uint8";
  name?: string;
}

/** Simple LCG so every run builds the same mesh. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

export function stressMesh(o: StressMeshOptions) {
  const pairs = o.pairs ?? 12;
  const boneCount = 1 + pairs * 2;
  const side = Math.max(2, Math.round(Math.sqrt(o.vertices / 2))); // two halves of side × side
  const cols = side, rows = side;
  const half = cols * rows;
  const n = half * 2;
  const pos = new Float32Array(n * 3);
  // Left half: x from −1 to 0, right half: x from 0 to 1 (both include x = 0 → seam twins).
  for (let h = 0; h < 2; h++)
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const v = h * half + r * cols + c;
        const t = c / (cols - 1);
        pos[v * 3] = h === 0 ? -1 + t : t;
        pos[v * 3 + 1] = (r / (rows - 1)) * 2;
        pos[v * 3 + 2] = 0.1 * Math.sin(r * 0.05) * Math.cos(Math.abs(pos[v * 3]) * 70); // a function of |x|: truly mirror-symmetric
      }
  const tris = new Uint32Array((cols - 1) * (rows - 1) * 6 * 2);
  let t = 0;
  for (let h = 0; h < 2; h++)
    for (let r = 0; r + 1 < rows; r++)
      for (let c = 0; c + 1 < cols; c++) {
        const a = h * half + r * cols + c, b = a + 1, d = a + cols, e = d + 1;
        tris[t++] = a; tris[t++] = b; tris[t++] = e;
        tris[t++] = a; tris[t++] = e; tris[t++] = d;
      }

  // Bone centres: spine at x = 0, pair i at (±(0.15 + 0.85 i / pairs), y_i).
  const bx = new Float64Array(boneCount), by = new Float64Array(boneCount);
  by[0] = 1;
  for (let i = 0; i < pairs; i++) {
    const x = 0.15 + (0.85 * (i + 1)) / pairs;
    const y = 0.2 + 1.6 * ((i * 7) % pairs) / pairs;
    bx[1 + i * 2] = x; by[1 + i * 2] = y; // .L (positive x)
    bx[2 + i * 2] = -x; by[2 + i * 2] = y; // .R
  }
  const W = new Float32Array(n * 4);
  const I = new Uint16Array(n * 4);
  const d = new Float64Array(boneCount);
  const best = [0, 0, 0, 0];
  for (let v = 0; v < n; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1];
    for (let b = 0; b < boneCount; b++) d[b] = (x - bx[b]) ** 2 + (y - by[b]) ** 2;
    for (let k = 0; k < 4; k++) {
      let m = -1;
      for (let b = 0; b < boneCount; b++) {
        if (m >= 0 && d[b] >= d[m]) continue;
        let used = false;
        for (let j = 0; j < k; j++) if (best[j] === b) used = true;
        if (!used) m = b;
      }
      best[k] = m;
    }
    let s = 0;
    for (let k = 0; k < 4; k++) s += 1 / (d[best[k]] + 1e-3);
    for (let k = 0; k < 4; k++) {
      I[v * 4 + k] = best[k];
      W[v * 4 + k] = 1 / (d[best[k]] + 1e-3) / s;
    }
  }
  // Defects (a fixed share): unnormalized, zero, NaN, bone index out of range, a lopsided left side.
  const rand = rng(12345);
  const bad = Math.floor(n * (o.defects ?? 0.01));
  for (let i = 0; i < bad; i++) {
    const v = Math.floor(rand() * n), o4 = v * 4;
    switch (i % 5) {
      case 0: for (let k = 0; k < 4; k++) W[o4 + k] *= 1.3; break;
      case 1: W.fill(0, o4, o4 + 4); break;
      case 2: W[o4 + 1] = NaN; break;
      case 3: I[o4 + 2] = boneCount + 3; break;
      case 4: W[o4] += 0.2; break;
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute("position", new BufferAttribute(pos, 3));
  geo.setIndex(new BufferAttribute(tris, 1));
  const kind = o.weights ?? "float32";
  if (kind === "float32") geo.setAttribute("skinWeight", new BufferAttribute(W, 4));
  else {
    const max = kind === "uint16" ? 65535 : 255;
    const Q = kind === "uint16" ? new Uint16Array(n * 4) : new Uint8Array(n * 4);
    for (let i = 0; i < W.length; i++) Q[i] = Number.isFinite(W[i]) ? Math.max(0, Math.min(max, Math.round(W[i] * max))) : 0;
    geo.setAttribute("skinWeight", new BufferAttribute(Q, 4, true));
  }
  geo.setAttribute("skinIndex", new BufferAttribute(I, 4));

  const bones: Bone[] = [];
  for (let b = 0; b < boneCount; b++) {
    const bone = new Bone();
    bone.name = b === 0 ? "Spine" : `Limb${Math.floor((b - 1) / 2)}.${b % 2 ? "L" : "R"}`;
    bone.position.set(bx[b], by[b], 0);
    bones.push(bone);
  }
  const mesh = new SkinnedMesh(geo, new MeshStandardMaterial({ name: "original" }));
  mesh.name = o.name ?? "Body";
  for (const b of bones) mesh.add(b);
  mesh.bind(new Skeleton(bones), new Matrix4());
  const armature = new Group();
  armature.name = "Armature";
  armature.add(mesh);
  const root = new Group();
  root.name = "Model";
  root.add(armature);
  return { root, mesh, vertices: n, boneCount };
}
