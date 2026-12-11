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

## Background jobs (`progress.ts`, `jobs.ts`, `weights.worker.ts`, `runner.ts`)

```
main thread                                   worker (or in-thread fallback)
WeightJobRunner.run ── lock geometry ──┐
  extractSkin / positions (copies) ────┼─ run (transfer) ─▶ attachWeightWorker
  onProgress ◀───────────────────────── progress ◀─── drive(generator): yields every
  signal.abort() ─────────────────────── cancel ──▶     8 ms, checks cancel each tick
  checkJobResult (full)  ◀───────────── done (transfer) / cancelled / error
runRepairJob → WeightHistory.apply  (one job = one step, atomic)
```

- **Algorithms as steps.** Repair, Smooth, Mirror, topology and the final
  encode are generators (the pattern of `autoRigSteps`) yielding a `Tick`
  every 8,192 vertices (2,048 in the twin search). `drain` runs one to the end
  (the plain functions, unchanged results); `drive` runs one asynchronously,
  giving the event loop a turn every `sliceMs` (8 ms) through a MessageChannel
  — so a `cancel` message is received mid-mesh — and stops at the next tick
  once cancelled.
- **Data.** The skin, rest positions, triangle indices and selection are fresh
  copies, transferred (zero-copy) to the worker and back; the attributes' own
  buffers are never transferred (checked before posting). `before` travels
  with the job and comes back, so the main thread keeps no extra copy.
- **Progress**: operation label, phase, mesh path / index / count, vertices
  done / total of the phase, overall percent (meshes weighted by vertex
  count; never goes backwards; ends at 100). Throttled to one message per
  50 ms.
- **Cancel**: `signal.abort()` → `cancel`; the worker answers `cancelled` at its
  next slice. No answer within `cancelTimeoutMs` (500 ms) → the worker is
  terminated and replaced on the next job. A result that arrives while
  cancelling, or a cancel between the result and applying it, counts as
  cancelled. Cancelled → no write, no step.
- **Checks on every result** (`checkJobResult`): right mesh, same array types,
  lengths, layouts and bone count, sorted in-range `changed` list, every
  changed vertex fully valid, every unlisted vertex identical to `before`.
  Then `history.apply` re-checks identity, the fingerprint and that the mesh
  still holds `before` (an undo or a paint during the job → refused).
- **Failures** (worker error event, unreadable message, failed post, error from
  the job, malformed result, `jobTimeoutMs` with no answer) → `{ status:
  "error" }`, no write, no step; a broken worker is replaced.
- **Concurrency**: one job per geometry at a time (`isBusy`); another job on it
  is refused at once; different meshes may run at the same time.
- **Fallback**: no `Worker` (or it can't be created) → the same job code runs
  on the main thread behind a MessageChannel, still in 8 ms slices.

Main-thread work per job, still on the main thread with a real worker: copying
the skin (one block copy) and positions, checking the result, and the
history's commit and fingerprints — O(n), about 70 ms for 160,000 vertices.

## Saved repairs (`override.ts`, `ModelAsset.weightOverride`)

**What is stored.** Only vertices whose skin differs from the *base skin*
(auto-rig + paint, or the imported file's weights, after moved joints — before
held items, finger bones and bone chains, which are rebuilt from their own
settings on every load). JSON part `WeightOverrideRef` on the asset: version,
recipe, ops, and per mesh its identity (path, name, order, vertex count,
position / topology / skeleton / base-skin hashes, exact `skinIndex` and
`skinWeight` layouts incl. interleaved stride / offset, bone names used,
stored vertex count). Binary part (`src`): header `WOVR`, version, then per
mesh vertex ids (u32), 4 slots per vertex as positions in the bone-name list
(u16), 4 weights per vertex in the attribute's own type. The original model
file is never touched.

**Where.** `src` is a `blob:` URL like a model source and travels the same way
(`lib/modelFiles.ts`): embedded as base64 in a saved project file, stored once
in IndexedDB by autosave (`idb:`), turned back into a `blob:` URL on load. A
missing override file on autosave load only skips the repairs.

**Recipe.** `auto-rig:v<AUTO_RIG_VERSION>:<joints>:<paint>` or
`own:<moved joints>`. A different recipe → not applied (stale "recipe"), never
"apply anyway". Bump `AUTO_RIG_VERSION` in autoRig.ts when weight generation
changes.

**Loading** (`applyWeightOverride`, in modelLoader after the base skin and in
the bone studio's `ensureRig` at the same point), in 8 ms slices:
1. version and recipe; 2. binary checked against the JSON (sizes, kinds,
sorted in-range vertex ids, bone slots in range, no extra bytes);
3. each mesh matched by path, else by a *unique* mesh with identical geometry
(several → refused); vertex count, positions, topology, skeleton (names,
parents, bind matrices, bindMatrix) and exact layouts must match;
4. base skin: if it differs (same recipe, e.g. a browser computing the
auto-rig slightly differently) → not applied, status `stale: "base",
canApplyAnyway: true`; only `acceptCurrentBase(ref, status)` — an explicit
user action — records the new base so it applies;
5. bones mapped by name (must exist once, fit the index type); replacement
arrays prepared for every mesh and every stored vertex checked valid;
6. one `commitRepairs` for all meshes (all or none).
Any failure → status `skipped` with the reason, the model exactly as without
the override, the override kept on the asset.

**Shared geometry.** The loader applies it once, to the cached model; scene
copies (`SkeletonUtils.clone`) share that geometry. Applying a second time is
refused by the base-skin check (the base is then the repaired skin).

**Saved vs. unsaved.** WeightHistory is the session's undo / redo, never
saved. Saving the bone studio builds the override from the current skin
against the base copy (`buildOverride`); nothing changed → no override.
`history.seedOriginal(mesh, base)` makes Restore Original go back to the base
skin when the mesh was loaded with an override.

## Visualization (`visualize.ts`, `colors.ts`)

`WeightVisualizer(meshes)` → `show()`, `setOptions({ mode, bone, range,
showProblems, seamThreshold })`, `restore()`, `invalidate()`, `setMeshes()`,
`dispose()`.

| Mode | Shows |
|---|---|
| `boneWeight` | weight of the selected bone, Blender gradient (blue 0 → cyan → green → yellow → red 1) |
| `distribution` | how many bones move the vertex (1 blue, 2 green, 3 yellow, 4 red), darker when spread out |
| `dominant` | the strongest bone's colour (golden-angle hues), darker when it has less weight |
| `heatmap` | selected bone: below `range[0]` blue, inside green → yellow, above `range[1]` red |
| `problems` | grey, with invalid (magenta-red), zero (black), not normalized (orange), too many influences (violet), duplicate bone (white) |
| `seams` | orange where the weight distribution differs from a neighbour's by ≥ `seamThreshold` (half L1 distance; edges and seam twins, not across disconnected parts) |

`showProblems` draws the problem colours over any mode.

- **GPU**: one `MeshLambertMaterial` per mesh patched with `onBeforeCompile`
  (as wind / cloth do); the colour is worked out in the vertex shader from the
  mesh's own `skinIndex` / `skinWeight` after skinning, so it follows
  animation. Every mode, bone, range and threshold is a uniform: one shader
  program for all modes (checked in Chrome / WebGL2, SwiftShader: no shader
  errors, one program, expected colours).
- **Per-vertex data** the GPU cannot work out (validator problem flags, seam
  strength) goes into an RGBA8 `DataTexture` (2048 wide, read by
  `texelFetch(gl_VertexID)`) — no attribute is added to the geometry, nothing
  copied. 4 MB for 1 M vertices. Computed once per mode in 8 ms slices.
- Vertices whose weights sum to 0 / NaN / Infinity would be skinned to the
  origin; the visualizer draws them at their rest position so their problem
  colour shows where they are (display only).
- Colours are sRGB display colours (converted to linear in the shader), the
  same numbers as `weightColor` / `problemColor` / `boneHue` in TypeScript;
  `rigStudio.ts` now imports `weightColor` from here.
- Read-only: skin arrays, geometry, skeleton and WeightHistory are never
  written. `restore()` puts the exact original material (or material array)
  back; `dispose()` also frees the materials and textures it created.
  After a repair / undo, `invalidate()` recomputes the per-vertex data.

## Stage 9 — Weight Repair tab (Rig Studio → "Tuzatish")

- `session.ts` — `WeightRepairSession`: a plain class (no three.js objects in Zustand) that owns one
  `WeightHistory`, the base skins and the job runner for the meshes in the studio's repair holder.
  - `create()` copies the base skins **before** applying a saved `weightOverride`, then seeds the
    history with them, so *Restore Original* returns to the true base, not the saved repair.
  - `run(kind)` → `runRepairJob` (Stage 6) → validated result → exactly one `WeightHistory.apply` step.
    Cancelled or failed jobs apply nothing.
  - Shared geometry: only the first mesh of a geometry can be selected/repaired; the others are locked.
  - `buildSave()` → sparse override against the bases (Stage 7); `undefined` when nothing differs.
  - Persistence state: none / saved / unsaved / stale-recipe / stale-base / invalid.
  - Visualisation goes through Stage 8 `WeightVisualizer` (read-only; the original materials are restored).
- `components/rig/WeightRepairPanel.tsx` — the UI (operations, params, job progress + cancel, history,
  visualisation, persistence status, "apply anyway" for stale-base).
- Rig Studio: new mode `"repair"` with its own holder; it is built from the base stage (auto-rig + paint,
  or own skeleton + bone moves; no chains, fingers or held items). Changing joints rebuilds it and drops
  unsaved repairs. Saving repairs also saves the rig settings they were made on, so the recipe matches.
- Properties → Bones shows whether the saved repair is applied in the scene.

## Stage 10 — large meshes, main-thread blocking, reliability

Measured with `npm run stress` (synthetic symmetric meshes, 100 k – 2 M vertices, defects included;
`STRESS_SIZES=…` picks sizes, `STRESS_OUT=file.json` writes the numbers). Profiling showed the long
pauses were not in the seam view alone but in the main-thread work around every job. Changes (no
algorithm or result changed; every existing test still passes):

- **History write** (`history.ts`): `applySteps()` / `restoreOriginalSteps()` build the undo record in
  slices (pure), then check, write and record at once at the end. The fingerprints of the job's start
  copy and of the result are computed in the slices; the write only compares the mesh with the start copy
  and writes it (same guarantees and the same errors as before: changed outside the history → conflict;
  the history moved on since the job started → "changed since the repair was prepared"). `apply()` and
  `restoreOriginal()` are the same, drained. The fingerprint hashes aligned 32-bit words (values only, no
  copy of a plain attribute); it lives in memory only.
- **Fast whole-array helpers** (`numeric.ts`: `wordsOf`, `markDifferences`, `firstDifference`,
  `copyVertices`, `sameVertices`): compare and copy whole vertices as 32-bit words, falling back to
  value-by-value; Object.is semantics kept (NaN equals NaN whatever its bits, +0 ≠ −0).
- **Result check** (`runner.ts`): `checkJobResultSteps()` runs in slices; a cancel during it still wins.
- **Worker answer**: at most `UNREPAIRED_SENT` (1000) unrepaired entries are sent, with the full count
  and the distinct reasons (one object per vertex was a long pause to read back on large meshes).
- **Smaller slices** where one slice was long: decoding (`decodeSkinSteps`), smooth (no per-iteration
  64 MB copy; preallocated arrays), mirror (27 grid lookups per vertex → smaller slices), zero repair
  (start copy + validity pass), seams (no whole-mesh decode before the first yield — the old ~100 ms
  pause), override pack / load.
- `geometryArrays` and identity hashing use native typed-array conversion (`Float64Array.from`
  iterated). Identity hashes are unchanged (same values), so saved repairs still apply.

Found and fixed in the browser tests:

- Saving right after Undo / Redo was refused ("a repair is running") while the refresh after it ran: the
  session is now busy only while the history writes; the refresh only reads, like saving.
- A hidden visualizer recomputed its data (e.g. seams) after every repair: it now recomputes only while
  shown (and when shown again).
- "Nol og'irlik" (zero weight repair) never reached vertices with no valid influence (NaN, bad indices):
  Remove Invalid marks them "needs neighbour repair", but zero repair alone only sees all-zero vertices.
  The panel now runs Remove Invalid + zero repair in one job (one step), as the Stage 3 pipeline intends.
- While the saved repairs were being built (≈1–3 s at 1–2 M vertices) a repair or undo could finish and
  then be recorded as saved although the saved data did not contain it: the session is now `saving`
  meanwhile (repairs, undo, redo, restore wait; the panel and the studio's save button are disabled).
- The visualizer gave no feedback while computing (seams on a large mesh take seconds): `viz.preparing`,
  shown in the panel; show / hide and the mode buttons wait meanwhile.
- Opening the repair tab on a large own-skeleton model froze for about a second at 1 M vertices: three.js
  skinned every vertex on the CPU for a bounding sphere on the first frame (frustum culling and depth
  sorting). The repair tab's meshes are not culled (as the auto-rig already does for its skinned meshes)
  and get the rest-pose sphere, used only for the sort order (1 M: longest task 1254 → 467 ms).

`reliability.test.ts`: random sequences against a reference, cancel at 1 / 25 / 50 / 75 / 99 % of
every operation, cancel while the result is recorded, outside change / undo while recording, worker
crash mid-job, garbage messages + timeout, save during / right after a job, missing / corrupt / stale
saved data, switching models mid-job, several meshes + shared geometry, helper semantics, unaligned arrays.

## Stage 11 — final integration and release preparation

**Seams in the worker.** `seams.ts` holds `seamStrengthSteps` (pure, no three.js; re-exported from
`visualize.ts`). The worker serves a read-only `"seams"` job (`ToWorker` / `"seamsDone"`):
topology + seam strength for each mesh, sliced, cancellable. `WeightJobRunner.runSeams()` sends copies
(never live buffers), checks the answer (one `Uint8Array` of the vertex count per mesh) and locks
nothing. The session hands its runner to the visualizer (`seamRunner`); without one, or if the worker
fails, the visualizer computes on the main thread in slices as before (`lastSeamError` says why).
A generation counter drops an answer computed for weights or meshes that changed meanwhile
(`invalidate()`, `setMeshes()`, `dispose()` also abort the running job).
`cancelPrepare()` / `session.cancelViz()` stop the computation and put the previous view back; the
panel shows progress (%) and a cancel button while a view is prepared, and view failures as an error.

**Faster algorithms, same results.**
- `topology.ts` twins: an open hash of typed arrays (bucket heads + next chains) instead of a
  `Map<number, number[]>` and per-vertex arrays; the twin lists are sorted afterwards, so they are
  identical.
- `seams.ts`: each undirected pair (edge or seam twin) is measured once as `dist(low, high)` and both
  ends take the maximum: half the work, and both ends of a pair always get the identical value.
- `mirror.ts`: the source grid is the same kind of typed-array hash instead of a `Map` with string keys
  (one string and one array per vertex, 27 string lookups per target vertex). The 27 cells searched and
  the candidates found are the same; results unchanged (all tests, same changed / unrepaired counts).

| Node, one thread (`drain`) | before | after |
|---|---|---|
| seams 1 M (topology + strength) | 4.4 s | 2.1 s |
| seams 2 M | 9.7 s | 5.3 s |
| mirror 2 M (symmetric mesh) | 21.6 s | 5.9 s |

**Stress mesh.** `stress/mesh.ts` was not mirror-symmetric (its z offset used the column index, which
differs between the halves), so Mirror failed on ~99 % of target vertices and the stress run timed the
failure path. z is now a function of |x|; Mirror changes the defective side and reports only vertices
whose source is invalid.

**Imported skins with bad bone indices** (`lib/models/skinSafety.ts`). three.js's
`SkinnedMesh.applyBoneTransform` reads `skeleton.bones[i].matrixWorld` unchecked; every CPU skinning
path uses it (Box3 on import, bounding sphere / frustum culling, raycasting), so one index past the
skeleton made the import throw. `installSafeSkinning()` (called by the model loader) replaces it with
the same computation that skips influences whose bone or inverse is missing or whose weight is not
finite — identical for valid skins (tested against the formula). The skin data is not changed: the
loader warns (`findInvalidBoneIndices`) and Remove Invalid in Weight Repair fixes them.

**Bones without names.** GLTFLoader and FBXLoader name them `""` (often several). Everything keyed by
bone name collided (Rig Studio lists and selection, painting, bone moves, mirror pairs, the bone picker).
`nameUnnamedBones()` (in `parseBuffer`) names them `Bone_0`, `Bone_1`… in scene order, never taking an
existing name (stable per file, so saved data keyed by name keeps matching), keeps
`userData.originalName`, and renames this file's GLTF tracks that addressed them by uuid.

**Compatibility run** (`lib/models/compat.stress.ts`, `MODELS_DIR=… npm run stress -- compat`): every
GLB / glTF / FBX imported as the app does, sized, and on skinned models a full session (six repairs,
undo / redo all, six views, save + reload byte-identical, animation after repair, Restore Original
byte-identical, materials / textures / geometry / clips unchanged). Uncompressed GLBs also as variants
made from their own bytes (all joints unnamed; weighted influences past the skeleton); static
characters also auto-rigged. Node has no image decoder, so embedded images are dropped for that run.

## Stage 12 fixes

- **FBX with unnamed bones** (`lib/models/fbxNames.ts`): FBXLoader names a track after its model, so a
  track of an unnamed bone was `.quaternion` and drove the whole scene (the character spun and flew
  away; Samba with blanked names: bones up to 152 cm off). `parseBuffer` now names every unnamed FBX
  Model in the file before FBXLoader reads it: `Bone_<id>` (LimbNode) / `Node_<id>`, from the model's
  own 64-bit id (stable per file, unique). Binary FBX 7.x (32- and 64-bit record offsets) is rebuilt
  with every offset recomputed; ASCII FBX is edited as text; a file without unnamed models is passed
  through untouched (no copy). If the renamed file fails to parse, the original is loaded.
- **Out-of-range bone indices vs finger / chain bones** (`fingers.ts`, `boneChains.ts`): new bones are
  appended at `first = bones.length`, so a broken influence at that index silently became a weight on
  the new bone (Soldier + tail chain: 112 vertices followed the tail). Influences on bones outside the
  skeleton as it was before are now left out when the skin is rebuilt (viewport model only; Weight
  Repair works on the base model and still reports and fixes them).
- The Stage 12 report's "GPU leak per Repair-tab session" was a test error: the test added a new copy
  of the model to the scene each cycle (clicking the library item). Measured correctly, five Repair-tab
  sessions leave the main viewport's GPU memory exactly unchanged (geometries 32, textures 14,
  buffers 101).
