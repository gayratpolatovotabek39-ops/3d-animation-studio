# Skin weight number formats

Rules used by the Weight Validator / Weight Repair code in this folder.
Checked against three.js **r187** (`numeric.test.ts`).

## What three.js and WebGL read

- `skinIndex` and `skinWeight` are both `attribute vec4` in the skinning
  shader (`WebGLProgram.js`): one vec4 per vertex, `itemSize` must be **4**.
- `skinWeight` may be stored as
  - `Float32Array`, `normalized: false` — read as is;
  - `Uint16Array` or `Uint8Array`, `normalized: true` — WebGL (and
    `BufferAttribute.getComponent`) read `q / 65535` or `q / 255`.
  Integer weights that are **not** normalized are read as raw integers
  (1, 2, 3…) and are reported as an invalid layout. A normalized Float32 is
  also invalid.
- `skinIndex` may be `Uint8`, `Uint16`, `Uint32` or `Float32`, and must **not**
  be normalized (a normalized index would be read as 0..1, not a bone number).
  An index must be a whole number below the skeleton's bone count and below
  what the type can store (255 / 65535 / …).

## Calculation

- Weights are read into **Float64** (`readWeights`): `q / max` for normalized
  integers, the value itself for floats.
- All repair math is done in Float64.
- `normalize4` scales four weights to sum 1. It refuses (returns false and
  changes nothing) when a value is NaN, ±Infinity or negative, or the sum is
  not above `zeroEps`. Those vertices need a repair decision (Stage 3), never
  an automatic guess.

## Writing back (`writeWeights`)

The attribute keeps its **element type, `normalized` flag, `itemSize` and its
array object**. Nothing is ever converted to another type.

- **Uint8 / Uint16 (normalized): largest remainder.**
  Each weight × max is split into an integer part and a remainder. The
  integers are summed; the missing units (always fewer than 4) go one each to
  the slots with the largest remainders (ties: larger weight, then lower
  slot). Result: the four integers add up to **exactly 255 / 65535**, every
  slot is within one step (1/255, 1/65535) of the true weight, and a zero
  weight stays zero.
  three.js's own `SkinnedMesh.normalizeSkinWeights()` rounds each slot on its
  own: four equal weights become 4 × 16384 = 65536 (tested).
- **Float32: largest slot takes the remainder.**
  The three smaller weights are stored (rounded to Float32), and the largest
  slot is set to `1 − (sum of the stored others)`. The Float32 sum is then 1
  within half an ulp: `|sum − 1| ≤ 2⁻²⁵ ≈ 2.98e-8` (`FLOAT32_SUM_TOL`),
  measured over 2,000,000 random vertices. Without this step the error reaches
  5.2e-8. A GPU summing the four values in Float32 adds its own rounding of
  up to 1 ulp (1.19e-7) whatever the weights are.
- A layout that can't hold weights (above) throws: the code never writes into
  it, and never changes its type to make it fit.

## Tolerances

| Name | Value | Meaning |
|---|---|---|
| `FLOAT32_SUM_TOL` | 2⁻²⁵ | Largest Float32 sum error after `writeWeights` |
| `Tolerances.sumEps` | 1e-3 (default) | Validator: \|sum − 1\| above this is "bad-sum" |
| `Tolerances.zeroEps` | 1e-6 (default) | Validator: a sum at or below this is "zero-sum" |
| `Tolerances.minInfluence` | 1e-6 (default) | An influence at or below this counts as none |

Float32 → Uint16 → Float32 changes each slot by less than 1/65535 (tested);
skinning the same mesh with Float32 and Uint16 weights moves vertices by less
than 1e-4 of the model's size (tested).

## Validator (`validate.ts`)

Read-only: it reads arrays and matrices and writes nothing (no values, no
`needsUpdate`, no world matrices), and never picks a bone for a vertex.
Regular and interleaved attributes are read; extra glTF sets appear as
`joints_1` / `weights_1` (GLTFLoader lower-cases them) and three.js ignores them.

| Kind | Severity | When |
|---|---|---|
| `nan`, `infinite`, `negative` | error | a weight is NaN, ±Infinity or below 0 (no sum check on that vertex) |
| `zero-sum` | error | the four weights add up to ≤ `zeroEps` |
| `bad-sum` | warning / error | \|sum − 1\| > `sumEps`; error when > 0.1 |
| `bad-bone-index` | error / warning | index not finite, not whole, < 0 or ≥ bone count; error when its slot has weight, warning when it is empty |
| `duplicate-bone` | warning | the same bone in two weighted slots |
| `too-many-influences` | warning | weight in `weights_1…`, or more weighted slots than `maxInfluences` |
| `missing-skinIndex`, `missing-skinWeight` | error | attribute absent (vertices not checked) |
| `bad-format` | error | layout rules above broken, itemSize ≠ 4, or more bones than the index type can address |
| `count-mismatch` | error | attribute count ≠ position count (vertices past the shortest one are marked as errors) |
| `malformed` | error | not a typed array, length not a multiple of itemSize, no position |
| `bad-skeleton` | error / info | no skeleton, missing bone, bind matrix count / NaN / not invertible; repeated bone names are info |
| `no-skinned-mesh` | info | the model has none |

A vertex is **valid** when it has no error and no warning. `badVertices`
marks each vertex 0 (fine), 1 (warning) or 2 (error) for the overlay.

## Repairs (`repair.ts`, `topology.ts`)

Flow: `extractSkin` (copy = backup) → `repairSkin` (pure, on Float64 copies)
→ `commitRepairs` (all meshes or none) → `restoreSkin` (back to a backup).

Per vertex, a step either gives a **fully valid** result (finite, ≥ 0, real
bones, no bone twice, sum 1 in the attribute's own type) or the vertex stays
**byte-identical** and is listed in `unrepaired` with the reason. Only touched
vertices are re-encoded; every one is checked again after encoding, and an
invalid one aborts the whole repair (a bug guard).

| Step | Does | Leaves unchanged (reported) |
|---|---|---|
| `removeInvalid` | drops NaN / ±Infinity / negative weights and influences on bones that don't exist; merges a bone listed twice; empty slots become bone 0 / weight 0; normalizes | a vertex with no valid influence left |
| `normalize` | scales to sum 1 (exact integer sum for Uint8/16); skips vertices already exact (floats: within 1e-6) | invalid values or indices; zero weights |
| `limit` | keeps the N strongest (ties: lower bone), normalizes | invalid values or indices |
| `zeroFromNeighbours` | a vertex with all-zero weights (or left with none by `removeInvalid`) takes the weights of a **twin** (same position, valid), else a ring-weighted (1/ring) blend of **valid** vertices within `maxRings` edges (default 2), needing at least `minNeighbours` (default 2); top 4 bones, normalized | fewer reliable neighbours than that; no bone is ever guessed |

Evidence for zero repair is taken from the state before that pass, from fully
valid vertices only, so a vertex repaired in the pass never feeds another one
(order-independent and deterministic). A selection (`vertices`) limits what
changes; vertices outside it can still be evidence.

`commitRepairs` checks first that each mesh still has the same layout, count
and **the same values as the backup** (nothing painted it since); otherwise it
throws and writes nothing. It writes only changed vertices, into the original
arrays (regular or interleaved), then sets `needsUpdate`. If anything throws
while writing, every mesh already written is put back from its backup.

## Smooth (`smooth.ts`)

Laplacian smoothing: each iteration a vertex moves `strength` (0–1) toward the
plain average of its neighbours' weights, for `iterations` (1–100) rounds.

- **Neighbours** (`topology.ts`): edge neighbours of the vertex and of its
  **seam twins**, plus their seam twins. A seam twin is a coincident vertex
  that also shares an edge (what a UV / normal seam makes). Coincident
  vertices of parts that only touch are *not* seam twins, so smoothing never
  crosses disconnected geometry. Both copies of a seam vertex see the same
  neighbours, so seam pairs that agreed before still agree after.
- **Deterministic**: every iteration reads only the previous iteration's
  values (Jacobi); renumbering the vertices gives the same result (tested).
- The vertex's **own strongest bone stays** among its 4 influences; the 4
  strongest are kept and normalized (exact integer sums).
- Only fully valid vertices take part (as movers or neighbours); an invalid
  selected vertex is left unchanged and reported.

## Mirror (`mirror.ts`)

Copies weights from one side of a plane (`axis`, `center`, `direction`
`+to-` / `-to+`) to the other, swapping each bone for its mirror bone.

**Bone pairs** (`mirrorBoneMap`): an explicit map (either direction; a name
mapped to itself marks a center bone) wins; otherwise naming conventions:
`Left`/`Right` (any case: `mixamorigLeftArm`, `left_hand`, `LEFT_EYE`), a
single `L`/`R` between separators (`hand.L`, `thigh_l`, `L_Foot`, `Leg-R`),
or a capital `L`/`R` ending a name (`upperArmL`). A name with no side is a
center bone. Never guessed:

| Case | Result |
|---|---|
| side bone, no bone with the mirror name | `missing` |
| several existing bones fit (conventions disagree), a bone given two partners, a repeated bone name, or a pair that is not mutual | `ambiguous` |
| explicit map names a bone not in the skeleton | `missing` |

**Vertices**: each target-side vertex needs exactly one mirror point within
`tol` (default 1e-4 of the bounding-box diagonal). Left unchanged and reported
when: no vertex there; several different points there; coincident vertices
there with different weights; the source vertex is invalid; or it uses a bone
with no mirror. Vertices on the plane are not changed.

Both return a `RepairResult`: commit, stale check, rollback and restore are
the same as for the other repairs.

## History (`history.ts`)

`WeightHistory` — Undo / Redo / Restore Original for every repair (Normalize,
Limit, Remove Invalid, Zero-weight repair, Smooth, Mirror). Plain class in
module memory, never in Zustand (it holds mesh and array references).

`apply(label, [{ mesh, result }])` commits repair results (all meshes or
none) and records one step; `undo()`, `redo()`, `restoreOriginal()`.

**Memory**
- A step stores only the vertices it changed: their ids and their old and new
  skinIndex / skinWeight values in the attribute's own type
  (bytes = 4 + 2 × 4 × index size + 2 × 4 × weight size per vertex).
- Each mesh's full original skin is copied once, the first time a step
  touches it; it is never evicted and is what Restore Original writes.
- Limits: `maxSteps` (default 50) and `maxBytes` (default 256 MB, steps
  only), adjustable with `setLimits`; the oldest undo steps go first, then the
  furthest redo steps. A single step larger than `maxBytes` is applied but
  clears the history (`lastStepDropped`), since older steps could no longer be
  chained to it; Restore Original still works.

**Safety**
- Identity: the mesh must still have the geometry, skin attribute objects and
  arrays (or interleaved buffers) it had when first recorded, with the same
  layout and vertex count. Otherwise every operation refuses — also a forced
  restore.
- External changes: after each history write the skin is fingerprinted
  (64-bit FNV over the exact bytes). If it differs (painting, re-rigging…),
  apply / undo / redo / restore throw `HistoryConflict` (with the mesh paths)
  and write nothing. `acceptExternalChanges()` clears the steps and keeps the
  originals; `restoreOriginal({ force: true })` overwrites the outside changes
  (recorded as an undoable step).
- Undo / redo also check that the step's vertices hold exactly what the step
  left (catches the case a fingerprint can't, e.g. after a forced restore).
- Writes reach every mesh of a step or none (rolled back on any error), and
  the undo / redo lists only move after a successful write. `apply` builds
  the step before committing, so a failed commit records nothing.
- Restore Original is itself a step (undoable) and restores the original
  bytes exactly, NaN and invalid indices included.
