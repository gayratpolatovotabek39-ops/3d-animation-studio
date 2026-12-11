/**
 * Weight Validator: checks every SkinnedMesh of a model and reports what is
 * wrong with its skin weights, bone indices, attribute layouts and skeleton.
 *
 * Read-only. It reads attribute arrays and skeleton matrices and nothing else:
 * no attribute, array, matrix, flag (needsUpdate) or world matrix is written,
 * and no bone is ever chosen for a vertex. See WEIGHTS.md for the formats.
 */
import type { BufferGeometry, Object3D, SkinnedMesh } from "three";
import { INFLUENCES, DEFAULT_TOLERANCES } from "./types";
import type { MeshKey, MeshSummary, Severity, SkinLayout, Tolerances, ValidationReport, WeightIssue, WeightIssueKind } from "./types";
import { PROBLEM } from "./colors";
import { CHUNK, type Steps, drain, tick } from "./progress";
import { type AnyTyped, arrayKind, indexLayoutProblem, maxIndexFor, readWeightsAt, unsignedMax, weightLayoutProblem } from "./numeric";

export interface ValidateOptions {
  tolerances?: Partial<Tolerances>;
  /** Most issues kept in the detailed list (counts stay complete). Default 5000. */
  maxIssues?: number;
}

/** Above this |sum - 1| a bad sum is an error; below it (but above sumEps) a warning. */
const BAD_SUM_ERROR = 0.1;

const FIX: Record<WeightIssueKind, string> = {
  nan: "Remove Invalid: drop the NaN influence, then normalize the rest.",
  infinite: "Remove Invalid: drop the infinite influence, then normalize the rest.",
  negative: "Remove Invalid: drop the negative influence, then normalize the rest.",
  "zero-sum": "No bone moves this vertex. Repair from its neighbours' weights, or paint it.",
  "bad-sum": "Normalize: scale the influences so they add up to 1.",
  "bad-bone-index": "Remove Invalid: drop the influence of the bone that does not exist, then normalize.",
  "duplicate-bone": "Merge the two influences of the same bone into one slot.",
  "too-many-influences": "Limit: keep the strongest influences and normalize them.",
  "missing-skinIndex": "The mesh has no bone indices: it cannot be skinned. Re-skin it (auto-rig) or re-export it.",
  "missing-skinWeight": "The mesh has no skin weights: it cannot be skinned. Re-skin it (auto-rig) or re-export it.",
  "bad-format": "Re-export the model with Float32 or normalized Uint8/Uint16 weights and unnormalized integer indices.",
  "count-mismatch": "The attribute does not match the vertex count. Re-export the model.",
  malformed: "The attribute cannot be read. Re-export the model.",
  "bad-skeleton": "The skeleton is broken. Re-bind the mesh or re-export the model.",
  "no-skinned-mesh": "Nothing to check: the model has no skinned mesh.",
};

// ---------- mesh identity ----------

const segment = (o: Object3D) => o.name || `<${o.type}>`;

/**
 * Path of `o` below `root` (root excluded), e.g. "Armature/Body#1". A sibling
 * index is added where siblings share the same name.
 */
export function pathOf(o: Object3D, root: Object3D): string {
  const parts: string[] = [];
  let cur: Object3D | null = o;
  while (cur && cur !== root) {
    let s = segment(cur);
    const sibs = cur.parent?.children ?? [];
    const same = sibs.filter((c) => segment(c) === s);
    if (same.length > 1) s += `#${same.indexOf(cur)}`;
    parts.unshift(s);
    cur = cur.parent;
  }
  return parts.join("/") || segment(o);
}

/** Every SkinnedMesh under `root` (root included), in traversal order, with its key. */
export function collectSkinnedMeshes(root: Object3D): { mesh: SkinnedMesh; key: MeshKey }[] {
  const out: { mesh: SkinnedMesh; key: MeshKey }[] = [];
  root.traverse((o) => {
    const m = o as SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    const pos = m.geometry?.getAttribute?.("position");
    out.push({ mesh: m, key: { name: m.name, path: pathOf(m, root), order: out.length, vertexCount: pos ? pos.count : 0 } });
  });
  return out;
}

// ---------- reading attributes (regular or interleaved) ----------

export interface AttrLike {
  array?: unknown;
  itemSize: number;
  normalized: boolean;
  count: number;
  isInterleavedBufferAttribute?: boolean;
  offset?: number;
  data?: { array: unknown; stride: number };
}

export interface View {
  array: AnyTyped;
  layout: SkinLayout;
  stride: number;
  offset: number;
  count: number;
}

/** A readable view of an attribute, or the reason it can't be read. */
export function viewOf(attr: AttrLike): View | string {
  const inter = !!attr.isInterleavedBufferAttribute;
  const array = inter ? attr.data?.array : attr.array;
  const kind = arrayKind(array);
  if (!kind) return "its data is not a typed array (or lives only on the GPU)";
  const a = array as AnyTyped;
  const itemSize = attr.itemSize;
  if (!Number.isInteger(itemSize) || itemSize < 1) return `itemSize ${itemSize}`;
  const stride = inter ? attr.data!.stride : itemSize;
  const offset = inter ? (attr.offset ?? 0) : 0;
  if (!inter && a.length % itemSize !== 0) return `array length ${a.length} is not a multiple of itemSize ${itemSize}`;
  if (inter && offset + itemSize > stride) return `interleaved offset ${offset} + itemSize ${itemSize} > stride ${stride}`;
  return { array: a, layout: { kind, normalized: !!attr.normalized, itemSize }, stride, offset, count: attr.count };
}

const isMatrixFinite = (e: ArrayLike<number>) => {
  for (let i = 0; i < e.length; i++) if (!Number.isFinite(e[i])) return false;
  return true;
};

// ---------- report building ----------

class Sink {
  issues: WeightIssue[] = [];
  byKind: Partial<Record<WeightIssueKind, number>> = {};
  counts = { error: 0, warning: 0, info: 0 };
  truncated = false;
  constructor(private max: number) {}
  add(i: WeightIssue) {
    this.byKind[i.kind] = (this.byKind[i.kind] ?? 0) + 1;
    this.counts[i.severity]++;
    if (this.issues.length < this.max) this.issues.push(i);
    else this.truncated = true;
  }
}

const SEV_RANK: Record<Severity, number> = { info: 0, warning: 1, error: 2 };

// ---------- the validator ----------

/** Validate every SkinnedMesh under `root`. Read-only. */
export function validateModel(root: Object3D, options: ValidateOptions = {}): ValidationReport {
  return validateMeshes(collectSkinnedMeshes(root), options);
}

/** Validate the given meshes (keys from {@link collectSkinnedMeshes}). Read-only. */
export function validateMeshes(list: { mesh: SkinnedMesh; key: MeshKey }[], options: ValidateOptions = {}): ValidationReport {
  return drain(validateMeshesSteps(list, options));
}

/** {@link validateMeshes} as steps (yields every CHUNK vertices; see progress.ts). */
export function* validateMeshesSteps(list: { mesh: SkinnedMesh; key: MeshKey }[], options: ValidateOptions = {}): Steps<ValidationReport> {
  const tol: Tolerances = { ...DEFAULT_TOLERANCES, ...options.tolerances };
  const sink = new Sink(options.maxIssues ?? 5000);
  const meshes: MeshSummary[] = [];
  const badVertices: Record<string, Uint8Array> = {};
  const vertexFlags: Record<string, Uint8Array> = {};
  if (!list.length)
    sink.add({ mesh: null, vertex: null, bone: null, slot: null, kind: "no-skinned-mesh", severity: "info", value: "0 skinned meshes", fix: FIX["no-skinned-mesh"] });
  for (let i = 0; i < list.length; i++) {
    const { mesh, key } = list[i];
    const r = yield* validateOne(mesh, key, tol, sink, i, list.length);
    meshes.push(r.summary);
    badVertices[key.path] = r.bad;
    vertexFlags[key.path] = r.flags;
  }
  return {
    meshes,
    tolerances: tol,
    totalVertices: meshes.reduce((a, m) => a + m.vertices, 0),
    validVertices: meshes.reduce((a, m) => a + m.validVertices, 0),
    errorCount: sink.counts.error,
    warningCount: sink.counts.warning,
    infoCount: sink.counts.info,
    byKind: sink.byKind,
    issues: sink.issues,
    truncated: sink.truncated,
    badVertices,
    vertexFlags,
  };
}

/** Problem bit of each issue kind (vertex flags, see colors.ts PROBLEM). */
const FLAG_OF: Partial<Record<WeightIssueKind, number>> = {
  nan: PROBLEM.invalid,
  infinite: PROBLEM.invalid,
  negative: PROBLEM.invalid,
  "bad-bone-index": PROBLEM.invalid,
  "zero-sum": PROBLEM.zero,
  "bad-sum": PROBLEM.nonNormalized,
  "too-many-influences": PROBLEM.tooMany,
  "duplicate-bone": PROBLEM.duplicate,
};

function* validateOne(mesh: SkinnedMesh, key: MeshKey, tol: Tolerances, sink: Sink, meshIndex: number, meshCount: number): Steps<{ summary: MeshSummary; bad: Uint8Array; flags: Uint8Array }> {
  const geo = mesh.geometry as BufferGeometry | undefined;
  const pos = geo?.getAttribute?.("position") as AttrLike | undefined;
  const n = pos ? pos.count : 0;
  const bad = new Uint8Array(n);
  const flags = new Uint8Array(n);
  const summary: MeshSummary = { mesh: key, vertices: n, validVertices: 0, checked: false, boneCount: 0, weightLayout: null, indexLayout: null };

  const meshIssue = (kind: WeightIssueKind, severity: Severity, value: number | string, fix = FIX[kind]) =>
    sink.add({ mesh: key, vertex: null, bone: null, slot: null, kind, severity, value, fix });

  if (!geo || !pos) {
    meshIssue("malformed", "error", "no position attribute");
    return { summary, bad, flags };
  }

  // Skeleton.
  const sk = mesh.skeleton;
  let boneCount = 0;
  if (!sk || !Array.isArray(sk.bones)) meshIssue("bad-skeleton", "error", "no skeleton bound");
  else {
    boneCount = sk.bones.length;
    if (!boneCount) meshIssue("bad-skeleton", "error", "the skeleton has no bones");
    const missing = sk.bones.findIndex((b) => !b);
    if (missing >= 0) meshIssue("bad-skeleton", "error", `bone ${missing} is missing`);
    if (!Array.isArray(sk.boneInverses) || sk.boneInverses.length !== boneCount)
      meshIssue("bad-skeleton", "error", `${sk.boneInverses?.length ?? 0} bind matrices for ${boneCount} bones`);
    else {
      const badInv = sk.boneInverses.findIndex((m) => !m || !isMatrixFinite(m.elements));
      if (badInv >= 0) meshIssue("bad-skeleton", "error", `bind matrix of bone ${badInv} is not finite`);
    }
    const names = new Map<string, number>();
    sk.bones.forEach((b) => b?.name && names.set(b.name, (names.get(b.name) ?? 0) + 1));
    const dup = [...names].filter(([, c]) => c > 1).map(([nm]) => nm);
    if (dup.length) meshIssue("bad-skeleton", "info", `repeated bone names: ${dup.slice(0, 5).join(", ")}${dup.length > 5 ? "…" : ""}`, "Bone name mapping (mirror) cannot tell these bones apart.");
  }
  if (!isMatrixFinite(mesh.bindMatrix.elements)) meshIssue("bad-skeleton", "error", "bind matrix is not finite");
  else if (Math.abs(mesh.bindMatrix.determinant()) < 1e-12) meshIssue("bad-skeleton", "error", "bind matrix cannot be inverted");
  summary.boneCount = boneCount;

  // Attributes.
  const si = geo.getAttribute("skinIndex") as AttrLike | undefined;
  const sw = geo.getAttribute("skinWeight") as AttrLike | undefined;
  if (!si) meshIssue("missing-skinIndex", "error", "no skinIndex attribute");
  if (!sw) meshIssue("missing-skinWeight", "error", "no skinWeight attribute");
  if (!si || !sw) return { summary, bad, flags };

  const iv = viewOf(si);
  const wv = viewOf(sw);
  if (typeof iv === "string") meshIssue("malformed", "error", `skinIndex: ${iv}`);
  if (typeof wv === "string") meshIssue("malformed", "error", `skinWeight: ${wv}`);
  if (typeof iv === "string" || typeof wv === "string") return { summary, bad, flags };
  summary.indexLayout = iv.layout;
  summary.weightLayout = wv.layout;

  const ip = indexLayoutProblem(iv.layout);
  const wp = weightLayoutProblem(wv.layout);
  if (ip) meshIssue("bad-format", "error", `skinIndex: ${ip}`);
  if (wp) meshIssue("bad-format", "error", `skinWeight: ${wp}`);
  // Without 4 components per vertex the slots can't be told apart.
  if (iv.layout.itemSize !== INFLUENCES || wv.layout.itemSize !== INFLUENCES) return { summary, bad, flags };
  if (!ip && boneCount > maxIndexFor(iv.layout.kind) + 1)
    meshIssue("bad-format", "error", `${boneCount} bones, but ${iv.layout.kind} indices stop at ${maxIndexFor(iv.layout.kind)}`);
  if (iv.count !== n) meshIssue("count-mismatch", "error", `skinIndex has ${iv.count} vertices, position has ${n}`);
  if (wv.count !== n) meshIssue("count-mismatch", "error", `skinWeight has ${wv.count} vertices, position has ${n}`);

  // Extra influence sets (glTF JOINTS_1 / WEIGHTS_1 → "joints_1" / "weights_1"): three.js ignores them.
  const extra: View[] = [];
  for (const name of Object.keys(geo.attributes)) {
    if (!/^(weights_[1-9]\d*|skinWeight[1-9]\d*)$/i.test(name)) continue;
    const v = viewOf(geo.attributes[name] as AttrLike);
    if (typeof v === "string") meshIssue("malformed", "warning", `${name}: ${v}`);
    else extra.push(v);
  }

  summary.checked = true;
  const count = Math.min(n, iv.count, wv.count);
  const ia = iv.array;
  const w = new Float64Array(INFLUENCES);
  const ew = new Float64Array(64);

  for (let v = 0; v < count; v++) {
    if (v % CHUNK === 0) yield tick(`validate ${key.path}`, meshIndex, meshCount, v, count);
    let rank = -1;
    const issue = (kind: WeightIssueKind, severity: Severity, value: number | string, bone: number | null, slot: number | null) => {
      sink.add({ mesh: key, vertex: v, bone, slot, kind, severity, value, fix: FIX[kind] });
      if (SEV_RANK[severity] > rank) rank = SEV_RANK[severity];
      // Weighted problems only: an empty slot's bad index is a warning but changes nothing on screen.
      if (severity !== "info" && !(kind === "bad-bone-index" && severity === "warning")) flags[v] |= FLAG_OF[kind] ?? 0;
    };
    readWeightsAt(wv.array, wv.layout, v * wv.stride + wv.offset, w);
    const io = v * iv.stride + iv.offset;
    let finite = true;
    let used = 0;

    for (let k = 0; k < INFLUENCES; k++) {
      const x = w[k];
      const b = ia[io + k];
      const weighted = Number.isFinite(x) && x > tol.minInfluence;
      if (Number.isNaN(x)) {
        issue("nan", "error", "NaN", Number.isFinite(b) ? b : null, k);
        finite = false;
      } else if (!Number.isFinite(x)) {
        issue("infinite", "error", x, Number.isFinite(b) ? b : null, k);
        finite = false;
      } else if (x < 0) {
        issue("negative", "error", x, Number.isFinite(b) ? b : null, k);
        finite = false;
      }
      // Bone index of this slot. A slot with no weight is harmless to the GPU, but still invalid data.
      if (!Number.isFinite(b)) issue("bad-bone-index", weighted ? "error" : "warning", String(b), null, k);
      else if (!Number.isInteger(b)) issue("bad-bone-index", weighted ? "error" : "warning", b, b, k);
      else if (b < 0 || b >= boneCount) issue("bad-bone-index", weighted ? "error" : "warning", b, b, k);
      if (weighted) {
        used++;
        // The same bone in an earlier weighted slot (only for a real bone number).
        if (Number.isInteger(b))
          for (let j = 0; j < k; j++)
            if (ia[io + j] === b && Number.isFinite(w[j]) && w[j] > tol.minInfluence) {
              issue("duplicate-bone", "warning", b, b, k);
              break;
            }
      }
    }

    // Influences past the 4 that three.js reads.
    let extraUsed = 0;
    for (const e of extra) {
      if (v >= e.count) continue;
      const m = Math.min(e.layout.itemSize, ew.length);
      for (let k = 0; k < m; k++) {
        const q = e.array[v * e.stride + e.offset + k];
        const max = e.layout.normalized ? unsignedMax(e.layout.kind) : 0;
        const x = max > 0 ? q / max : q;
        if (Number.isFinite(x) && x > tol.minInfluence) extraUsed++;
      }
    }
    if (extraUsed) issue("too-many-influences", "warning", `${used + extraUsed} influences (${extraUsed} beyond the 4 three.js reads)`, null, null);
    else if (used > tol.maxInfluences) issue("too-many-influences", "warning", `${used} influences (limit ${tol.maxInfluences})`, null, null);

    // Sum (only meaningful when every value is a real, non-negative number).
    if (finite) {
      const s = w[0] + w[1] + w[2] + w[3];
      if (s <= tol.zeroEps) issue("zero-sum", "error", s, null, null);
      else {
        const d = Math.abs(s - 1);
        if (d > tol.sumEps) issue("bad-sum", d > BAD_SUM_ERROR ? "error" : "warning", s, null, null);
      }
    }

    if (rank >= SEV_RANK.warning) bad[v] = rank;
    else summary.validVertices++;
  }
  // Vertices past the shortest attribute were not checked.
  for (let v = count; v < n; v++) {
    bad[v] = 2;
    flags[v] |= PROBLEM.invalid;
  }
  return { summary, bad, flags };
}
