/**
 * Mirror Weights: copy one side's weights to the other side of a symmetry
 * plane, with each bone swapped for its mirror bone (LeftArm ↔ RightArm).
 *
 * Nothing is guessed:
 * - Bone pairs come from an explicit map and/or naming conventions. A side
 *   bone with no partner is "missing", a bone with more than one possible
 *   partner (or a pairing that isn't mutual, or a repeated name) is
 *   "ambiguous"; vertices that use such a bone are left unchanged and reported.
 * - Each target vertex needs exactly one mirror point within `tol`: no vertex
 *   there, or several different points, or coincident vertices that disagree,
 *   leaves it unchanged and reported.
 * - Vertices on the plane (within tol) are left as they are.
 * Pure: returns a RepairResult for commitRepairs (backup / rollback there).
 */
import type { BufferGeometry } from "three";
import { DEFAULT_TOLERANCES, INFLUENCES } from "./types";
import type { SkinData, Tolerances } from "./types";
import { CHUNK, type Steps, drain, tick } from "./progress";
import { type RepairResult, type Unrepaired, decodeSkinSteps, finishRepairSteps, isValidVertex, normalizeAt, selectionMask, setSlots } from "./repair";

// ---------- bone names ----------

export interface BoneMapIssue {
  bone: string;
  reason: string;
  candidates: string[];
}

export interface BoneMap {
  /** Mirror bone index per bone index; null = no usable partner (see missing / ambiguous). Center bones map to themselves. */
  map: (number | null)[];
  /** Left / right pairs found (each once). */
  pairs: [string, string][];
  missing: BoneMapIssue[];
  ambiguous: BoneMapIssue[];
}

const swapCase = (s: string) => (s === "L" ? "R" : s === "R" ? "L" : s === "l" ? "r" : "l");

/** Naming conventions. Each returns the swapped name, or null when the name doesn't use it. */
const RULES: ((name: string) => string | null)[] = [
  // Left / Right as a word part: mixamorigLeftArm, left_hand, LEFT_FOOT
  (n) => {
    if (!/Left|Right|left|right|LEFT|RIGHT/.test(n)) return null;
    const t: Record<string, string> = { Left: "Right", Right: "Left", left: "right", right: "left", LEFT: "RIGHT", RIGHT: "LEFT" };
    return n.replace(/Left|Right|left|right|LEFT|RIGHT/g, (m) => t[m]);
  },
  // A single L / R between separators: hand.L, arm_l, L_Hand, Leg-R, "thigh L"
  (n) => {
    const re = /(^|[._\-\s:|])([LlRr])(?=$|[._\-\s:|])/g;
    if (!re.test(n)) return null;
    return n.replace(re, (_, sep: string, c: string) => sep + swapCase(c));
  },
  // A capital L / R at the end after a lowercase letter or digit: upperArmL, hand2R
  (n) => (/[a-z0-9][LR]$/.test(n) ? n.slice(0, -1) + swapCase(n.slice(-1)) : null),
];

/**
 * Pair each bone with its mirror bone. `explicit` pairs (either direction)
 * win over conventions; a name mapped to itself marks a center bone.
 */
export function mirrorBoneMap(names: string[], explicit: Record<string, string> = {}): BoneMap {
  const count = new Map<string, number>();
  names.forEach((nm) => count.set(nm, (count.get(nm) ?? 0) + 1));
  const indexOf = new Map<string, number>();
  names.forEach((nm, i) => {
    if (!indexOf.has(nm)) indexOf.set(nm, i);
  });

  const missing: BoneMapIssue[] = [];
  const ambiguous: BoneMapIssue[] = [];
  const partner = new Map<string, string | null>();

  // Explicit pairs, both ways. A bone given two different partners is ambiguous.
  const forced = new Map<string, Set<string>>();
  const force = (a: string, b: string) => {
    if (!forced.has(a)) forced.set(a, new Set());
    forced.get(a)!.add(b);
  };
  for (const [a, b] of Object.entries(explicit)) {
    force(a, b);
    force(b, a);
  }
  for (const [a, set] of forced) {
    if (!indexOf.has(a)) {
      missing.push({ bone: a, reason: "named in the bone map but not in the skeleton", candidates: [...set] });
      continue;
    }
    const opts = [...set];
    if (opts.length > 1) ambiguous.push({ bone: a, reason: "the bone map gives it more than one partner", candidates: opts.sort() });
    else if (!indexOf.has(opts[0])) missing.push({ bone: a, reason: `its mapped partner "${opts[0]}" is not in the skeleton`, candidates: opts });
    else partner.set(a, opts[0]);
    if (!partner.has(a)) partner.set(a, null);
  }

  // Conventions for the rest.
  for (const nm of indexOf.keys()) {
    if (partner.has(nm)) continue;
    const swaps = RULES.map((r) => r(nm)).filter((x): x is string => x !== null && x !== nm);
    if (!swaps.length) {
      partner.set(nm, nm); // no side in its name: a center bone
      continue;
    }
    const found = [...new Set(swaps.filter((s) => indexOf.has(s)))].sort();
    if (found.length === 1) partner.set(nm, found[0]);
    else {
      partner.set(nm, null);
      if (found.length) ambiguous.push({ bone: nm, reason: "several bones fit its mirror name", candidates: found });
      else missing.push({ bone: nm, reason: "no bone with its mirror name", candidates: [...new Set(swaps)].sort() });
    }
  }

  // Repeated names can't be told apart; pairs must be mutual.
  for (const [nm, c] of count)
    if (c > 1) {
      partner.set(nm, null);
      ambiguous.push({ bone: nm, reason: `the skeleton has ${c} bones with this name`, candidates: [] });
    }
  for (const [a, b] of partner) {
    if (b === null || b === a) continue;
    const back = partner.get(b);
    if (back !== a) {
      partner.set(a, null);
      if (!ambiguous.some((x) => x.bone === a)) ambiguous.push({ bone: a, reason: `"${b}" pairs with ${back ? `"${back}"` : "no bone"}, not back with it`, candidates: [b] });
    }
  }

  const map = names.map((nm) => {
    const p = partner.get(nm);
    return p == null || (count.get(nm) ?? 0) > 1 ? null : indexOf.get(p)!;
  });
  const pairs: [string, string][] = [];
  for (const [a, b] of partner) if (b && b !== a && a < b && partner.get(b) === a) pairs.push([a, b]);
  const byBone = (x: BoneMapIssue, y: BoneMapIssue) => (x.bone < y.bone ? -1 : x.bone > y.bone ? 1 : 0);
  return { map, pairs: pairs.sort(), missing: missing.sort(byBone), ambiguous: ambiguous.sort(byBone) };
}

// ---------- vertices ----------

export interface MirrorOptions {
  axis?: "x" | "y" | "z";
  /** Copy from the + side to the − side ("+to-", default) or the other way. */
  direction?: "+to-" | "-to+";
  /** Plane position along the axis (geometry space). Default 0. */
  center?: number;
  /** Largest distance between a vertex's mirror point and its partner (model units). Default 1e-4 of the bounding-box diagonal. */
  tol?: number;
  /** Explicit bone pairs (either direction), e.g. { "Arm_Lft": "Arm_Rgt" }. */
  boneMap?: Record<string, string>;
  tolerances?: Partial<Tolerances>;
  /** Target vertices that may change. */
  vertices?: ArrayLike<number> | null;
}

/** Rest positions of a geometry as Float64 (n × 3). */
export function restPositions(geo: BufferGeometry): Float64Array {
  const p = geo.getAttribute("position");
  if (!p) throw new Error("no position attribute");
  const out = new Float64Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    out[i * 3] = p.getX(i);
    out[i * 3 + 1] = p.getY(i);
    out[i * 3 + 2] = p.getZ(i);
  }
  return out;
}

export function mirrorSkin(data: SkinData, positions: Float64Array, boneNames: string[], options: MirrorOptions = {}): RepairResult & { boneMap: BoneMap } {
  return drain(mirrorSkinSteps(data, positions, boneNames, options));
}

/** {@link mirrorSkin} as steps: yields progress every CHUNK vertices (see progress.ts). */
export function* mirrorSkinSteps(data: SkinData, positions: Float64Array, boneNames: string[], options: MirrorOptions = {}): Steps<RepairResult & { boneMap: BoneMap }> {
  const tol: Tolerances = { ...DEFAULT_TOLERANCES, ...options.tolerances };
  const n = data.weight.length / INFLUENCES;
  if (positions.length !== n * 3) throw new Error(`${data.key.path}: ${positions.length / 3} positions for ${n} vertices`);
  if (boneNames.length !== data.boneCount) throw new Error(`${data.key.path}: ${boneNames.length} bone names for ${data.boneCount} bones`);
  const ax = { x: 0, y: 1, z: 2 }[options.axis ?? "x"];
  const sign = (options.direction ?? "+to-") === "+to-" ? 1 : -1; // source side
  const c = options.center ?? 0;

  let mtol = options.tol;
  if (mtol === undefined) {
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (let v = 0; v < n; v++) {
      if (v % (CHUNK * 8) === 0) yield tick("mirror: index", 0, 3, v, n);
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], positions[v * 3 + k]);
        hi[k] = Math.max(hi[k], positions[v * 3 + k]);
      }
    }
    mtol = Math.max(1e-9, 1e-4 * Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]));
  }
  const tol2 = mtol * mtol;

  const boneMap = mirrorBoneMap(boneNames, options.boneMap);
  const { I, W } = yield* decodeSkinSteps(data, "mirror: read");
  yield tick("mirror: read", 0, 3, 0, n);
  const I0 = I.slice();
  yield tick("mirror: read", 0, 3, 0, n);
  const W0 = W.slice();
  const selected = selectionMask(n, options.vertices);
  const touched = new Uint8Array(n);
  const failed = new Map<number, Unrepaired>();
  const fail = (v: number, reason: string) => failed.set(v, { vertex: v, step: "mirror", reason });

  // Source-side (and on-plane) vertices in a grid of cell size tol: an open hash of typed arrays
  // (bucket heads + next-vertex chains), no string keys or per-cell arrays (large meshes: no GC churn).
  // A bucket may also hold other cells' vertices; the distance check filters them.
  const cell = (x: number) => Math.floor(x / mtol!);
  const cellKey = (cx: number, cy: number, cz: number) => Math.imul(cx | 0, 73856093) ^ Math.imul(cy | 0, 19349663) ^ Math.imul(cz | 0, 83492791);
  let buckets = 16;
  while (buckets < n * 2) buckets *= 2;
  const mask = buckets - 1;
  const head = new Int32Array(buckets).fill(-1);
  const next = new Int32Array(Math.max(n, 1)).fill(-1);
  const side = (v: number) => {
    const d = (positions[v * 3 + ax] - c) * sign;
    return d > mtol! ? 1 : d < -mtol! ? -1 : 0;
  };
  for (let v = n - 1; v >= 0; v--) {
    if (v % CHUNK === 0) yield tick("mirror: index", 0, 3, n - v, n);
    if (side(v) < 0) continue;
    const b = cellKey(cell(positions[v * 3]), cell(positions[v * 3 + 1]), cell(positions[v * 3 + 2])) & mask;
    next[v] = head[b];
    head[b] = v;
  }
  const nameOf = (b: number) => boneNames[b] ?? `#${b}`;
  const found: number[] = [];
  const visited = new Int32Array(27);
  const m = [0, 0, 0];

  for (let v = 0; v < n; v++) {
    if (v % (CHUNK / 4) === 0) yield tick("mirror", 1, 3, v, n);
    if (!selected[v] || side(v) >= 0) continue; // only target-side vertices change
    m[0] = positions[v * 3];
    m[1] = positions[v * 3 + 1];
    m[2] = positions[v * 3 + 2];
    m[ax] = 2 * c - m[ax];
    const cx = cell(m[0]), cy = cell(m[1]), cz = cell(m[2]);
    found.length = 0;
    let nv = 0;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++) {
          const b = cellKey(cx + dx, cy + dy, cz + dz) & mask;
          let dup = false;
          for (let k = 0; k < nv; k++) if (visited[k] === b) dup = true;
          if (dup) continue; // two cells in one bucket: walk it once
          visited[nv++] = b;
          for (let u = head[b]; u >= 0; u = next[u]) {
            const ex = positions[u * 3] - m[0], ey = positions[u * 3 + 1] - m[1], ez = positions[u * 3 + 2] - m[2];
            if (ex * ex + ey * ey + ez * ez <= tol2) found.push(u);
          }
        }
    found.sort((a, b) => a - b);
    if (!found.length) {
      fail(v, `no vertex at its mirror point (within ${mtol})`);
      continue;
    }
    // All candidates must be one point (coincident within a small part of tol) …
    const p0 = found[0];
    const same = (u: number) => Math.hypot(positions[u * 3] - positions[p0 * 3], positions[u * 3 + 1] - positions[p0 * 3 + 1], positions[u * 3 + 2] - positions[p0 * 3 + 2]) <= mtol * 1e-3;
    if (!found.every(same)) {
      fail(v, `ambiguous: ${found.length} different vertices near its mirror point`);
      continue;
    }
    // … with valid weights that agree (seam twins).
    if (!found.every((u) => isValidVertex(I0, W0, u * INFLUENCES, data.boneCount, tol))) {
      fail(v, "its mirror vertex has invalid weights");
      continue;
    }
    const sig = (u: number) => {
      const out: [number, number][] = [];
      for (let k = 0; k < INFLUENCES; k++) if (W0[u * INFLUENCES + k] > tol.minInfluence) out.push([I0[u * INFLUENCES + k], W0[u * INFLUENCES + k]]);
      return out.sort((a, b) => a[0] - b[0]);
    };
    const s0 = sig(p0);
    const agree = found.every((u) => {
      const s = sig(u);
      return s.length === s0.length && s.every(([b, x], i) => b === s0[i][0] && Math.abs(x - s0[i][1]) <= 1e-6);
    });
    if (!agree) {
      fail(v, "ambiguous: coincident vertices at its mirror point have different weights");
      continue;
    }
    // Swap every bone for its mirror bone.
    const pairs: [number, number][] = [];
    let bad: string | null = null;
    for (const [b, x] of s0) {
      const mb = boneMap.map[b];
      if (mb == null) {
        const why = boneMap.ambiguous.some((a) => a.bone === nameOf(b)) ? "ambiguous" : "missing";
        bad = `bone "${nameOf(b)}" has no mirror bone (${why})`;
        break;
      }
      pairs.push([mb, x]);
    }
    if (bad) {
      fail(v, bad);
      continue;
    }
    const o = v * INFLUENCES;
    setSlots(I, W, o, pairs);
    if (!normalizeAt(W, o, tol.zeroEps)) {
      fail(v, "mirrored weights too small to normalize");
      continue;
    }
    touched[v] = 1;
  }

  const result = yield* finishRepairSteps(data, I, W, touched, failed, {}, tol, 2, 3);
  result.stepCounts.mirror = result.changed.length;
  return { ...result, boneMap };
}
