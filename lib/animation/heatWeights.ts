import type { Vector3 } from "three";

/**
 * Skin weights the way Blender's "With Automatic Weights" does it (bone heat,
 * after Baran & Popović's Pinocchio):
 *
 * 1. Every vertex is tied to the nearest bone it can "see": the straight line
 *    from the vertex to the bone must not pass through another part of the
 *    surface. So the side of the chest next to a hanging arm stays with the
 *    chest, and the inner thighs don't pull each other.
 * 2. That tie spreads along the surface like heat, (L + H) w = H p, so the
 *    weights blend smoothly around each joint, over about the thickness of
 *    the limb (resolution independent: the Laplacian is in length units).
 *
 * Works on the welded mesh graph from autoRig (UV seams joined). Returns the
 * weights of every bone for every welded vertex, and each vertex's own bone.
 */
export interface HeatInput {
  /** Welded vertex positions (stride 3). */
  pos: Float32Array;
  count: number;
  /** Neighbours along the triangle edges, CSR form (as in autoRig's weldGraph). */
  adj: Int32Array;
  adjStart: Int32Array;
  /** Triangles in welded vertex ids (stride 3). */
  tris: Int32Array;
  /** Bone segments: start → end. */
  segs: { a: Vector3; b: Vector3 }[];
  /** Model height (sizes the voxel grid and the minimum distance). */
  height: number;
  /** Heat strength: bigger = sharper bends at the joints. Blender-like ≈ 4. */
  heat?: number;
}

export function heatWeights(input: HeatInput): { W: Float32Array<ArrayBuffer>; dom: Int32Array<ArrayBuffer> } {
  const { pos: U, count: N, adj, adjStart, tris, segs, height: H } = input;
  const heat = input.heat ?? 4;
  const S = segs.length;

  // Bounds of the mesh.
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let v = 0; v < N; v++) {
    const x = U[v * 3], y = U[v * 3 + 1], z = U[v * 3 + 2];
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (z < z0) z0 = z;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
    if (z > z1) z1 = z;
  }

  // Average edge length (the Laplacian's length scale).
  let elen = 0, ne = 0;
  for (let v = 0; v < N; v++)
    for (let e = adjStart[v]; e < adjStart[v + 1]; e++) {
      const u = adj[e];
      elen += Math.hypot(U[v * 3] - U[u * 3], U[v * 3 + 1] - U[u * 3 + 1], U[v * 3 + 2] - U[u * 3 + 2]);
      ne++;
    }
  const eAvg = ne ? elen / ne : H * 0.01;
  const ie2 = 1 / Math.max(eAvg * eAvg, 1e-12);

  // 1. Surface voxels, for the "can the vertex see the bone" test.
  let cell = H / 110;
  const sx = x1 - x0, sy = y1 - y0, sz = z1 - z0;
  let nx = 0, ny = 0, nz = 0;
  const dims = () => {
    nx = Math.ceil(sx / cell) + 5;
    ny = Math.ceil(sy / cell) + 5;
    nz = Math.ceil(sz / cell) + 5;
  };
  dims();
  while (nx * ny * nz > 6e6) {
    cell *= 1.25;
    dims();
  }
  const ox = x0 - cell * 2, oy = y0 - cell * 2, oz = z0 - cell * 2;
  const vox = new Uint8Array(nx * ny * nz);
  const vi = (x: number, y: number, z: number) => {
    const a = Math.floor((x - ox) / cell), b = Math.floor((y - oy) / cell), c = Math.floor((z - oz) / cell);
    return a < 0 || b < 0 || c < 0 || a >= nx || b >= ny || c >= nz ? -1 : a + nx * (b + ny * c);
  };
  for (let i = 0; i + 2 < tris.length; i += 3) {
    const A = tris[i] * 3, B = tris[i + 1] * 3, C = tris[i + 2] * 3;
    const L = Math.max(
      Math.hypot(U[A] - U[B], U[A + 1] - U[B + 1], U[A + 2] - U[B + 2]),
      Math.hypot(U[A] - U[C], U[A + 1] - U[C + 1], U[A + 2] - U[C + 2]),
      Math.hypot(U[B] - U[C], U[B + 1] - U[C + 1], U[B + 2] - U[C + 2]),
    );
    const n = Math.min(48, Math.max(1, Math.ceil(L / (cell * 0.6))));
    for (let s = 0; s <= n; s++)
      for (let t = 0; t <= n - s; t++) {
        const u1 = s / n, u2 = t / n;
        const k = vi(
          U[A] + (U[B] - U[A]) * u1 + (U[C] - U[A]) * u2,
          U[A + 1] + (U[B + 1] - U[A + 1]) * u1 + (U[C + 1] - U[A + 1]) * u2,
          U[A + 2] + (U[B + 2] - U[A + 2]) * u1 + (U[C + 2] - U[A + 2]) * u2,
        );
        if (k >= 0) vox[k] = 1;
      }
  }
  const visible = (px: number, py: number, pz: number, cx: number, cy: number, cz: number) => {
    const dx = cx - px, dy = cy - py, dz = cz - pz, L = Math.hypot(dx, dy, dz);
    if (L < cell * 2.6) return true;
    const st = cell * 0.5;
    for (let s = cell * 2.2; s < L - cell * 0.6; s += st) {
      const k = vi(px + (dx * s) / L, py + (dy * s) / L, pz + (dz * s) / L);
      if (k >= 0 && vox[k]) return false;
    }
    return true;
  };

  // 2. Each vertex: the nearest bone it can see.
  const sg = new Float64Array(S * 7);
  segs.forEach((s, i) => {
    const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y, dz = s.b.z - s.a.z, l2 = dx * dx + dy * dy + dz * dz;
    sg.set([s.a.x, s.a.y, s.a.z, dx, dy, dz, l2 > 1e-12 ? 1 / l2 : 0], i * 7);
  });
  const dom = new Int32Array(N);
  const Hh = new Float32Array(N);
  const dist = new Float64Array(S), cpx = new Float64Array(S), cpy = new Float64Array(S), cpz = new Float64Array(S);
  const order = Array.from({ length: S }, (_, i) => i);
  const dmin = H * 4e-3;
  for (let v = 0; v < N; v++) {
    const px = U[v * 3], py = U[v * 3 + 1], pz = U[v * 3 + 2];
    for (let s = 0; s < S; s++) {
      const o = s * 7, dx = px - sg[o], dy = py - sg[o + 1], dz = pz - sg[o + 2];
      let t = (dx * sg[o + 3] + dy * sg[o + 4] + dz * sg[o + 5]) * sg[o + 6];
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      cpx[s] = sg[o] + sg[o + 3] * t;
      cpy[s] = sg[o + 1] + sg[o + 4] * t;
      cpz[s] = sg[o + 2] + sg[o + 5] * t;
      dist[s] = Math.hypot(px - cpx[s], py - cpy[s], pz - cpz[s]);
    }
    order.sort((a, b) => dist[a] - dist[b]);
    let best = order[0];
    for (let k = 0; k < Math.min(4, S); k++) {
      const s = order[k];
      // A much farther bone is never the answer (fingers bunched together hide the
      // hand bone from each other; the shin beside them must not win).
      if (dist[s] > dist[order[0]] * 2 + H * 0.004) break;
      if (visible(px, py, pz, cpx[s], cpy[s], cpz[s])) {
        best = s;
        break;
      }
    }
    dom[v] = best;
    const d = Math.max(dmin, dist[best]);
    Hh[v] = heat / (d * d);
  }

  // 3. Heat: (L + H) w = H p, Gauss-Seidel, each bone only near its own part.
  const K = Math.max(15, Math.min(60, Math.round(1.2e7 / Math.max(1, N))));
  const W = new Float32Array(N * S);
  const w = new Float32Array(N), stamp = new Int32Array(N), hop = new Int32Array(N);
  let band = new Int32Array(Math.min(N, 1 << 16) || 1);
  let mark = 0;
  for (let b = 0; b < S; b++) {
    mark++;
    let nb = 0;
    const push = (v: number) => {
      if (nb >= band.length) {
        const bigger = new Int32Array(Math.min(N, band.length * 2));
        bigger.set(band);
        band = bigger;
      }
      band[nb++] = v;
    };
    for (let v = 0; v < N; v++)
      if (dom[v] === b) {
        stamp[v] = mark;
        hop[v] = 0;
        w[v] = 1;
        push(v);
      }
    if (!nb) continue;
    for (let i = 0; i < nb; i++) {
      const v = band[i];
      if (hop[v] >= K) continue;
      for (let e = adjStart[v]; e < adjStart[v + 1]; e++) {
        const u = adj[e];
        if (stamp[u] !== mark) {
          stamp[u] = mark;
          hop[u] = hop[v] + 1;
          w[u] = 0;
          push(u);
        }
      }
    }
    for (let it = 0; it < K; it++)
      for (let i = 0; i < nb; i++) {
        const v = band[i];
        let s = 0;
        for (let e = adjStart[v]; e < adjStart[v + 1]; e++) {
          const u = adj[e];
          if (stamp[u] === mark) s += w[u];
        }
        const hv = Hh[v];
        w[v] = (s * ie2 + (dom[v] === b ? hv : 0)) / ((adjStart[v + 1] - adjStart[v]) * ie2 + hv);
      }
    for (let i = 0; i < nb; i++) {
      const v = band[i];
      if (w[v] >= 0.005) W[v * S + b] = w[v];
      w[v] = 0;
    }
  }
  for (let v = 0; v < N; v++) {
    let t = 0;
    for (let s = 0; s < S; s++) t += W[v * S + s];
    if (t < 1e-6) W[v * S + dom[v]] = 1;
    else for (let s = 0; s < S; s++) W[v * S + s] /= t;
  }
  return { W, dom };
}
