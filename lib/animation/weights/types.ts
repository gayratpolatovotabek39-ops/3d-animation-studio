/**
 * Weight Validator / Weight Repair — shared types.
 *
 * Plain data only (no three.js objects), so everything here can be posted to a
 * worker, stored in the project file, or kept in a Zustand store.
 * See WEIGHTS.md for the number formats and rounding rules.
 */

/** Influences per vertex. three.js skinning reads exactly one vec4 per vertex. */
export const INFLUENCES = 4;

// ---------- attribute layout ----------

/** Element type of a skin attribute's typed array. */
export type SkinArrayKind = "f32" | "f64" | "u8" | "u16" | "u32" | "i8" | "i16" | "i32";

/** How a skinIndex / skinWeight attribute is stored. A repair writes back in this same layout. */
export interface SkinLayout {
  kind: SkinArrayKind;
  /** BufferAttribute.normalized: integers are read as 0..1 (q / max) by three.js and WebGL. */
  normalized: boolean;
  itemSize: number;
}

// ---------- validation ----------

export type Severity = "error" | "warning" | "info";

export type WeightIssueKind =
  | "nan"
  | "infinite"
  | "negative"
  | "zero-sum"
  | "bad-sum"
  | "bad-bone-index"
  | "duplicate-bone"
  | "too-many-influences"
  | "missing-skinIndex"
  | "missing-skinWeight"
  | "bad-format"
  | "count-mismatch"
  | "malformed"
  | "bad-skeleton"
  | "no-skinned-mesh";

/**
 * Identity of one skinned mesh inside a model. Hashes are filled in by the
 * override stage (7); validation only needs path / order / vertexCount.
 */
export interface MeshKey {
  /** The mesh's own name (may be empty or repeated). */
  name: string;
  /** Names from the model root down to the mesh, with a sibling index where names repeat (e.g. "Armature/Body#0"). */
  path: string;
  /** Position in a depth-first traversal of the model's skinned meshes. */
  order: number;
  vertexCount: number;
}

export interface WeightIssue {
  /** null for a problem of the whole model (e.g. it has no skinned mesh). */
  mesh: MeshKey | null;
  /** Vertex index, or null for a whole-mesh problem (missing attribute, bad format…). */
  vertex: number | null;
  /** Bone index (into the mesh skeleton), when the problem is one influence. */
  bone: number | null;
  /** Slot 0..3 of the vec4, when the problem is one influence. */
  slot: number | null;
  kind: WeightIssueKind;
  severity: Severity;
  /** The value that was found (a number, or a short description). */
  value: number | string;
  /** Recommended correction, for the user. */
  fix: string;
}

/** Floating-point tolerances (all configurable). */
export interface Tolerances {
  /** |sum - 1| above this is "bad-sum". */
  sumEps: number;
  /** Sum at or below this is "zero-sum". */
  zeroEps: number;
  /** An influence at or below this counts as no influence. */
  minInfluence: number;
  /** More influences than this on one vertex is "too-many-influences" (three.js uses at most 4). */
  maxInfluences: number;
}

export const DEFAULT_TOLERANCES: Tolerances = {
  sumEps: 1e-3,
  zeroEps: 1e-6,
  minInfluence: 1e-6,
  maxInfluences: 4,
};

export interface MeshSummary {
  mesh: MeshKey;
  vertices: number;
  /** Vertices with no error and no warning. */
  validVertices: number;
  /** false when the attributes are missing or unreadable, so no vertex could be checked. */
  checked: boolean;
  boneCount: number;
  weightLayout: SkinLayout | null;
  indexLayout: SkinLayout | null;
}

export interface ValidationReport {
  meshes: MeshSummary[];
  tolerances: Tolerances;
  totalVertices: number;
  validVertices: number;
  /** Issues by severity (complete, even when the list is capped). */
  errorCount: number;
  warningCount: number;
  infoCount: number;
  byKind: Partial<Record<WeightIssueKind, number>>;
  /** Detailed list, capped (see `truncated`); counts in byKind are always complete. */
  issues: WeightIssue[];
  truncated: boolean;
  /** Per mesh (MeshKey.path), per vertex: 0 fine, 1 warning, 2 error. For the viewport overlay. */
  badVertices: Record<string, Uint8Array>;
  /** Per mesh (MeshKey.path), per vertex: problem bits (colors.ts PROBLEM) — what the problem view shows. */
  vertexFlags: Record<string, Uint8Array>;
}

// ---------- repair data ----------

/**
 * Skin data of one mesh, copied out of its attributes (never the attribute's
 * own buffer: it is safe to transfer to a worker).
 */
export interface SkinData {
  key: MeshKey;
  boneCount: number;
  index: Uint8Array | Uint16Array | Uint32Array | Float32Array;
  weight: Float32Array | Uint8Array | Uint16Array;
  indexLayout: SkinLayout;
  weightLayout: SkinLayout;
}

export type RepairOp =
  | { op: "normalize" }
  | { op: "limit"; max: number }
  | { op: "smooth"; strength: number; iterations: number; protectAbove: number }
  | { op: "mirror"; axis: "x" | "y" | "z"; from: "L" | "R"; boneMap: Record<string, string>; tol: number }
  | { op: "removeInvalid" };

export interface RepairRequest {
  ops: RepairOp[];
  meshes: MeshKey[] | "all";
  /** Only these vertices (per mesh path), where the op supports it. */
  vertices?: Record<string, Uint32Array>;
}

/** One history step: the arrays of the meshes it changed, as they were before it. */
export interface WeightSnapshot {
  label: string;
  time: number;
  data: SkinData[];
}

// ---------- persistent repairs (override.ts) ----------

/** Exact layout of a skin attribute, interleaving included. */
export interface AttrShape extends SkinLayout {
  /** null for a plain BufferAttribute; stride / offset (in elements) for an interleaved one. */
  interleaved: { stride: number; offset: number } | null;
}

/** Identity of a mesh an override belongs to, and what its data holds. */
export interface OverrideMeshId {
  path: string;
  name: string;
  order: number;
  vertexCount: number;
  /** 64-bit hashes (hex). Positions rounded to 1e-6 of the model's size. */
  positionHash: string;
  topologyHash: string;
  /** Bone names, parents, bind matrices (rounded 1e-5) and bindMatrix. */
  skeletonHash: string;
  /** The skin before the override (the weights it was made on top of). */
  baseSkinHash: string;
  index: AttrShape;
  weight: AttrShape;
  /** Bone names the stored slots refer to (by position in this list). */
  bones: string[];
  /** Vertices stored in the binary data. */
  deltaVertices: number;
}

/**
 * Saved weight repairs of a model asset (ModelAsset.weightOverride). The
 * arrays live in a separate binary file referenced by `src`, stored like a
 * model file (blob: / data: / idb:), never inside the original model.
 */
export interface WeightOverrideRef {
  version: 1;
  src: string;
  bytes: number;
  savedAt: string;
  /** Repairs that made it, for the user. */
  ops: string[];
  /** How the base weights were made (auto-rig version + joints + paint, or own skeleton + moved joints). */
  recipe: string;
  meshes: OverrideMeshId[];
}
